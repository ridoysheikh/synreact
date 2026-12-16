import assert from 'node:assert/strict'
import http from 'node:http'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { startServer } from '../src/server.ts'
import { tree } from './helpers/files.ts'

let server: Awaited<ReturnType<typeof startServer>>
before(async () => {
  const root = tree({
    'secret.txt': 'secret',
    'site/index.html': 'app',
    'site/_shell.html': 'shell',
    'site/files/done.html': 'prerendered',
    'site/404.html': 'missing',
    'site/files/readme.txt': 'a real file',
  })
  server = await startServer({ dir: path.join(root, 'site'), patterns: ['/', '/files/[name]'] })
})
after(() => server.close())

// `http.get` sends the path as written; `fetch` would tidy it first.
const get = (url: string) =>
  new Promise<[number, string]>((resolve) => {
    http.get({ host: 'localhost', port: server.port, path: url }, (res) => {
      let body = ''
      res.on('data', (d) => (body += d))
      res.on('end', () => resolve([res.statusCode!, body]))
    })
  })

test('answers a file, then a prerendered page, then the shell for a known route, then 404', async () => {
  assert.deepEqual(await get('/files/readme.txt'), [200, 'a real file'])
  assert.deepEqual(await get('/files/done/?x=1'), [200, 'prerendered'])
  assert.deepEqual(await get('/files/other?x=1'), [200, 'shell'])
  assert.deepEqual(await get('/'), [200, 'app'])
  assert.deepEqual(await get('/nope'), [404, 'missing'])
  assert.deepEqual(await get('/files/%'), [404, 'missing'])
})

test('never reads outside its folder', async () => {
  for (const url of ['/../secret.txt', '/..%2fsecret.txt', '/%2e%2e%2fsecret.txt', '/files/..%2f..%2fsecret.txt']) {
    const [, body] = await get(url)
    assert.notEqual(body, 'secret', url)
  }
})

test('a missing asset is a 404, even when a route would match it', async () => {
  const root = tree({ 'index.html': 'app', '404.html': 'missing' })
  const other = await startServer({ dir: root, patterns: ['/[[...slug]]'] })
  try {
    const response = await fetch(`http://localhost:${other.port}/_synreact/gone.js`)
    assert.deepEqual([response.status, await response.text()], [404, 'missing'])
  } finally {
    other.close()
  }
})

test('a page handler that fails answers 500, and the server stays up', async () => {
  const failing = await startServer({ dir: tree({}), page: async () => Promise.reject(new Error('boom')) })
  const get = () => fetch(`http://localhost:${failing.port}/x`, { signal: AbortSignal.timeout(3000) })
  try {
    assert.equal((await get()).status, 500)
    assert.equal((await get()).status, 500)
  } finally {
    failing.close()
  }
})
