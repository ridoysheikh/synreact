import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildState, retryDelay, watchBuilds } from '../src/runtime/devtools/socket.ts'

const frame = (value: object) => JSON.stringify(value)

test('a finished build gives its errors, and none once it is fixed', () => {
  const error = { message: './app/page.tsx:4:8\nUnexpected token' }
  assert.deepEqual(buildState(frame({ action: 'built', errors: [error] })), ['./app/page.tsx:4:8\nUnexpected token'])
  assert.deepEqual(buildState(frame({ action: 'sync', errors: [error] })), ['./app/page.tsx:4:8\nUnexpected token'])
  assert.deepEqual(buildState(frame({ action: 'built', errors: [] })), [])
})

test('a build that has begun says so', () => {
  assert.equal(buildState(frame({ action: 'building' })), 'building')
})

test('other messages leave what is shown as it is', () => {
  assert.equal(buildState(frame({ action: 'turbopack-connected', data: {} })), undefined)
  assert.equal(buildState('not json'), undefined)
})


test('a lost socket is retried after longer and longer, up to a limit', () => {
  assert.deepEqual([0, 1, 2, 3].map(retryDelay), [2000, 4000, 8000, 16000])
  assert.equal(retryDelay(4), 30000)
  assert.equal(retryDelay(40), 30000)
})

test('a page is loaded again when dev was restarted, and not when only the socket was lost', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sockets: { onmessage?(event: { data: string }): void; onclose?(): void }[] = []
  let reloads = 0
  const page = globalThis as { WebSocket: unknown; location?: unknown }
  const original = page.WebSocket
  page.WebSocket = class {
    constructor() {
      sockets.push(this)
    }
  }
  page.location = { protocol: 'http:', host: 'localhost', reload: () => reloads++ }
  t.after(() => {
    page.WebSocket = original
    delete page.location
  })
  const connect = (sessionId: number) =>
    sockets.at(-1)!.onmessage!({ data: frame({ action: 'turbopack-connected', data: { sessionId } }) })
  const lose = () => {
    sockets.at(-1)!.onclose!()
    t.mock.timers.tick(30000)
  }

  watchBuilds({ building() {}, built() {}, lost() {} })
  connect(1)
  lose()
  connect(1)
  assert.deepEqual([sockets.length, reloads], [2, 0])
  lose()
  connect(2)
  assert.deepEqual([sockets.length, reloads], [3, 1])
})
