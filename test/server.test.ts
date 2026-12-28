import assert from 'node:assert/strict'
import fs from 'node:fs'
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

async function devServer(answer: http.RequestListener) {
  const bundler = http.createServer(answer)
  await new Promise<void>((resolve) => bundler.listen(0, 'localhost', resolve))
  const { port } = bundler.address() as { port: number }
  const dev = await startServer({ dir: tree({}), dev: { upstream: port, post: {} } })
  const ask = () => fetch(`http://localhost:${dev.port}/_synreact/client.js`, { signal: AbortSignal.timeout(3000) })
  return { ask, close: () => (dev.close(), bundler.close()) }
}

test('in dev, the browser asks for a built file each time', async () => {
  const { ask, close } = await devServer((_, res) => res.end('built'))
  try {
    const response = await ask()
    assert.equal(response.headers.get('cache-control'), 'no-cache')
    assert.equal(await response.text(), 'built')
  } finally {
    close()
  }
})

test('in dev, a built file that is cut short does not hang', async () => {
  const { ask, close } = await devServer((_, res) => {
    res.writeHead(200, { 'content-length': '1000' }).write('half')
    setTimeout(() => res.destroy(), 50)
  })
  try {
    await assert.rejects(ask().then((response) => response.text()), { name: 'TypeError' })
  } finally {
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

test('stays up when the browser leaves before the bundler answers', async () => {
  let answer = () => {}
  let arrived = () => {}
  const asked = new Promise<void>((resolve) => (arrived = resolve))
  const bundler = http.createServer((_, res) => {
    answer = () => res.end('script')
    arrived()
  })
  await new Promise<void>((resolve) => bundler.listen(0, 'localhost', resolve))
  const upstream = (bundler.address() as { port: number }).port
  const dev = await startServer({ dir: tree({ '404.html': 'missing' }), dev: { upstream, post: {} } })
  const request = http.get({ host: 'localhost', port: dev.port, path: '/_synreact/app.js' }).on('error', () => {})
  await asked
  request.destroy()
  await new Promise((resolve) => setTimeout(resolve, 100))
  answer()
  await new Promise((resolve) => setTimeout(resolve, 100))
  // A failure here is thrown outside any request, and ends the process.
  assert.equal((await fetch(`http://localhost:${dev.port}/`, { method: 'PUT' })).status, 405)
  dev.close()
  bundler.close()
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
