import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { after, before, test } from 'node:test'
// @ts-expect-error `ws` comes without types.
import { WebSocketServer } from 'ws'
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

type Upgrade = NonNullable<Parameters<typeof startServer>[0]['dev']>['upgrade']

async function devServer(upgrade: Upgrade = (_, socket) => void socket.destroy()) {
  const files = tree({ 'client.js': 'built', '../secret.txt': 'secret' })
  const dev = await startServer({ dir: tree({}), dev: { files, upgrade, post: {} } })
  const ask = (file: string, headers = {}) => fetch(`http://localhost:${dev.port}/_synreact/${file}`, { headers, signal: AbortSignal.timeout(3000) })
  return { ask, port: dev.port, close: () => dev.close() }
}

test('in dev, the browser asks for a built file each time, and gets it again only once changed', async () => {
  const { ask, close } = await devServer()
  try {
    const first = await ask('client.js')
    assert.deepEqual([first.headers.get('cache-control'), first.headers.get('content-type'), await first.text()], ['no-cache', 'text/javascript', 'built'])
    assert.equal((await ask('client.js', { 'if-none-match': first.headers.get('etag')! })).status, 304)
  } finally {
    close()
  }
})

test('in dev, a built file that is not there is a 404, and nothing outside the build is read', async () => {
  const { ask, close } = await devServer()
  try {
    for (const file of ['gone.js', '..%2fsecret.txt']) assert.equal((await ask(file)).status, 404, file)
  } finally {
    close()
  }
})

test("in dev, another site's page cannot open the reload socket", async () => {
  const sockets = new WebSocketServer({ noServer: true })
  const { port, close } = await devServer((req, socket, head) => sockets.handleUpgrade(req, socket, head, () => {}))
  try {
    const answer = await new Promise((resolve) => {
      const request = http.get({ port, headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', origin: 'http://evil.test' } })
      request.on('upgrade', (response, socket) => (socket.destroy(), resolve(response.statusCode)))
      request.on('error', () => resolve('refused'))
    })
    assert.equal(answer, 'refused')
  } finally {
    close()
  }
})

test('in dev, the reload socket is handed to the bundler', async () => {
  const sockets = new WebSocketServer({ noServer: true })
  const { port, close } = await devServer((req, socket, head) => sockets.handleUpgrade(req, socket, head, (ws: WebSocket) => ws.send(req.url!)))
  const socket = new WebSocket(`ws://localhost:${port}/turbopack-hmr`)
  try {
    const sent = await new Promise((resolve, reject) => {
      socket.onmessage = (event) => resolve(event.data)
      socket.onerror = reject
    })
    assert.equal(sent, '/turbopack-hmr')
  } finally {
    socket.close()
    close()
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

test('every answer has the headers of the server, and a handler can replace them', async () => {
  const other = await startServer({
    dir: tree({ 'a.txt': 'a' }),
    headers: { 'x-frame-options': 'SAMEORIGIN' },
    page: (req, res) => {
      if (req.url === '/fails') throw new Error('boom')
      if (req.url === '/own') res.setHeader('X-Frame-Options', 'DENY')
      res.writeHead(200).end()
    },
  })
  const sent = async (url: string, method = 'GET') =>
    (await fetch(`http://localhost:${other.port}${url}`, { method })).headers.get('x-frame-options')
  try {
    for (const url of ['/a.txt', '/page', '/fails', '/_synreact/none.js']) assert.equal(await sent(url), 'SAMEORIGIN', url)
    assert.equal(await sent('/a.txt', 'POST'), 'SAMEORIGIN')
    assert.equal(await sent('/own'), 'DENY')
  } finally {
    other.close()
  }
})

test('a file is sent again only once it has changed', async () => {
  const dir = tree({ 'a.txt': 'one', '404.html': 'missing', '_synreact/a.js': 'built' })
  const other = await startServer({ dir, immutable: true })
  const ask = async (url: string, tag?: string) => {
    const response = await fetch(`http://localhost:${other.port}${url}`, { headers: tag ? { 'if-none-match': tag } : {} })
    const { headers } = response
    return { status: response.status, body: await response.text(), etag: headers.get('etag'), cache: headers.get('cache-control') }
  }
  try {
    const first = await ask('/a.txt')
    assert.deepEqual([first.status, first.body, first.cache], [200, 'one', 'no-cache'])
    assert.match(first.etag!, /^W\/"[^"]+"$/)
    for (const tag of [first.etag!, first.etag!.slice(2), `"x", ${first.etag}`, '*']) {
      const again = await ask('/a.txt', tag)
      assert.deepEqual([again.status, again.body, again.etag], [304, '', first.etag], tag)
    }
    fs.writeFileSync(`${dir}/a.txt`, 'a second text')
    const changed = await ask('/a.txt', first.etag!)
    assert.deepEqual([changed.status, changed.body], [200, 'a second text'])
    const built = await ask('/_synreact/a.js')
    assert.deepEqual([built.etag, built.cache], [null, 'public, max-age=31536000, immutable'])
    const missing = await ask('/none', '*')
    assert.deepEqual([missing.status, missing.etag], [404, null])
  } finally {
    other.close()
  }
})

test('part of a file is sent when asked for, as a video player does', async () => {
  const server = await startServer({ dir: tree({ 'clip.mp4': '0123456789', 'note.txt': 'text' }), compress: true })
  const ask = async (range: string, file = 'clip.mp4', more = {}) => {
    const response = await fetch(`http://localhost:${server.port}/${file}`, { headers: { range, ...more } })
    return [response.status, response.headers.get('content-range'), response.headers.get('content-length'), await response.text()]
  }
  try {
    assert.deepEqual(await ask('bytes=2-4'), [206, 'bytes 2-4/10', '3', '234'])
    assert.deepEqual(await ask('bytes=7-'), [206, 'bytes 7-9/10', '3', '789'])
    assert.deepEqual(await ask('bytes=-2'), [206, 'bytes 8-9/10', '2', '89'])
    assert.deepEqual(await ask('bytes=8-99'), [206, 'bytes 8-9/10', '2', '89'])
    assert.deepEqual(await ask('bytes=10-'), [416, 'bytes */10', '0', ''])
    // What it cannot answer in part, it answers whole.
    for (const range of ['bytes=4-2', 'bytes=0-1,3-4', 'chars=0-1'])
      assert.deepEqual(await ask(range), [200, null, '10', '0123456789'], range)
    assert.equal((await ask('bytes=0-1', 'clip.mp4', { 'if-range': 'W/"old"' }))[0], 200)
    assert.equal((await ask('bytes=0-1', 'note.txt'))[0], 200)
  } finally {
    server.close()
  }
})
