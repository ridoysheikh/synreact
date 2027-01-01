import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { cached, invalidate } from '../src/runtime/cache.ts'

afterEach(() => invalidate())

// `get` that counts its calls, and `later` to pass time.
function counter() {
  let calls = 0
  return { get: async () => ++calls, calls: () => calls }
}
const settled = () => new Promise((resolve) => setImmediate(resolve))

test('gets once, also for those who ask while it is getting', async () => {
  const { get, calls } = counter()
  assert.deepEqual(await Promise.all([cached('a', 60, get), cached('a', 60, get)]), [1, 1])
  assert.equal(await cached('a', 60, get), 1)
  assert.equal(calls(), 1)
  assert.equal(await cached('b', 60, get), 2)
})

test('gives the old value at once, and the new one the next time', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] })
  const { get, calls } = counter()
  await cached('a', 60, get)
  t.mock.timers.tick(60_000)
  assert.deepEqual([await cached('a', 60, get), await cached('a', 60, get)], [1, 1])
  await settled()
  assert.equal(await cached('a', 60, get), 2)
  assert.equal(calls(), 2)
})

test('does not keep a first get that fails', async () => {
  await assert.rejects(cached('a', 60, () => Promise.reject(new Error('down'))), /down/)
  assert.equal(await cached('a', 60, () => 'up'), 'up')
})

test('keeps the old value when renewing fails, and does not ask again at once', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] })
  const errors = t.mock.method(console, 'error', () => {})
  await cached('a', 60, () => 'old')
  t.mock.timers.tick(60_000)
  let calls = 0
  const down = () => (calls++, Promise.reject(new Error('down')))
  assert.equal(await cached('a', 60, down), 'old')
  await settled()
  assert.equal(await cached('a', 60, down), 'old')
  assert.equal(calls, 1)
  assert.equal(errors.mock.callCount(), 1)
})

test('invalidate drops one value or all, also one that is on its way', async () => {
  const { get } = counter()
  await cached('a', 60, get)
  await cached('b', 60, get)
  invalidate('a')
  assert.deepEqual([await cached('a', 60, get), await cached('b', 60, get)], [3, 2])
  invalidate()
  assert.equal(await cached('b', 60, get), 4)
  let answer = (_: string) => {}
  const slow = cached('c', 60, () => new Promise<string>((resolve) => (answer = resolve)))
  await settled()
  invalidate('c')
  answer('before the change')
  await slow
  assert.equal(await cached('c', 60, () => 'after'), 'after')
})

test('holds 200 values, and drops the one longest unasked for', async () => {
  for (let i = 0; i < 200; i++) await cached(`k${i}`, 60, () => i)
  await cached('k0', 60, () => -1)
  await cached('one more', 60, () => 0)
  assert.equal(await cached('k0', 60, () => -1), 0)
  assert.equal(await cached('k1', 60, () => -1), -1)
})
