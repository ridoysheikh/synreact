import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildErrors, retryDelay } from '../src/runtime/overlay.ts'

const frame = (value: object) => JSON.stringify(value)

test('a finished build gives its errors, and none once it is fixed', () => {
  const error = { message: './app/page.tsx:4:8\nUnexpected token' }
  assert.deepEqual(buildErrors(frame({ action: 'built', errors: [error] })), ['./app/page.tsx:4:8\nUnexpected token'])
  assert.deepEqual(buildErrors(frame({ action: 'sync', errors: [error] })), ['./app/page.tsx:4:8\nUnexpected token'])
  assert.deepEqual(buildErrors(frame({ action: 'built', errors: [] })), [])
})

test('other messages leave what is shown as it is', () => {
  assert.equal(buildErrors(frame({ action: 'building' })), undefined)
  assert.equal(buildErrors(frame({ action: 'turbopack-connected', data: {} })), undefined)
  assert.equal(buildErrors('not json'), undefined)
})

test('colours the bundler left in a message are dropped', () => {
  const message = '\u001b[31mfailed\u001b[39m'
  assert.deepEqual(buildErrors(frame({ action: 'built', errors: [{ message }] })), ['failed'])
})

test('a lost socket is retried after longer and longer, up to a limit', () => {
  assert.deepEqual([0, 1, 2, 3].map(retryDelay), [2000, 4000, 8000, 16000])
  assert.equal(retryDelay(4), 30000)
  assert.equal(retryDelay(40), 30000)
})
