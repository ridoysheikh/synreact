import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { test, type TestContext } from 'node:test'
import { stripVTControlCharacters } from 'node:util'
import { logRequest } from '../src/devtools/requests.ts'

type Answer = (log: ReturnType<typeof logRequest>, res: http.ServerResponse) => void

// The line that a request leaves in the terminal.
async function lineOf(t: TestContext, answer: Answer, limit = 2000) {
  const printed = new Promise<string>((resolve) => t.mock.method(console, 'log', resolve))
  const server = http.createServer((req, res) => answer(logRequest(req, res), res)).listen(0)
  t.after(() => (server.close(), server.closeAllConnections()))
  await fetch(`http://localhost:${(server.address() as AddressInfo).port}/about`, { signal: AbortSignal.timeout(limit) }).then((r) => r.text()).catch(() => {})
  return stripVTControlCharacters(await printed)
}

test('a rendered page is logged with the time of each part', async (t) => {
  const line = await lineOf(t, (log, res) => (log.compiled(), res.end('page')))
  assert.match(line, /^ GET \/about 200 in \d+ms \(compile: \d+ms, render: \d+ms\)$/)
})

test('a page that was not built in time says that it was not rendered', async (t) => {
  const line = await lineOf(t, (log, res) => (log.unbuilt(), res.end('shell')))
  assert.match(line, /^ GET \/about 200 in \d+ms \(still compiling, left to the browser\)$/)
})

test('a request that the browser cancels is logged too', { timeout: 5000 }, async (t) => {
  const line = await lineOf(t, () => {}, 100)
  assert.match(line, /^ GET \/about cancelled after \d+ms$/)
})
