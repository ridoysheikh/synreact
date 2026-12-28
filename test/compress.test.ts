import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { after, before, test } from 'node:test'
import zlib from 'node:zlib'
import { precompress, sendParts } from '../src/compress.ts'
import { startServer } from '../src/server.ts'
import { tree } from './helpers/files.ts'

const code = 'export const answer = 42\n'.repeat(200)
let root: string
let server: Awaited<ReturnType<typeof startServer>>
before(async () => {
  root = tree({
    '_synreact/app.js': code,
    '_synreact/small.js': 'x()',
    '_synreact/photo.png': code,
    'data.json': code,
    'data.json.gz': 'an old copy of the app',
  })
  await precompress(path.join(root, '_synreact'))
  server = await startServer({ dir: root, immutable: true, compress: true })
})
after(() => {
  server.close()
  fs.rmSync(root, { recursive: true })
})

// `http.get` leaves the body as it was sent.
const get = (url: string, accept?: string, port = server.port) =>
  new Promise<{ encoding?: string; vary?: string; type?: string; body: Buffer }>((resolve) => {
    http.get({ host: 'localhost', port, path: url, headers: accept ? { 'accept-encoding': accept } : {} }, (res) => {
      const parts: Buffer[] = []
      res.on('data', (part) => parts.push(part))
      res.on('end', () => {
        const { 'content-encoding': encoding, 'content-type': type, vary } = res.headers
        resolve({ encoding, vary, type, body: Buffer.concat(parts) })
      })
    })
  })

test('a built file is sent as the browser can take it, smallest first', async () => {
  const brotli = await get('/_synreact/app.js', 'gzip, deflate, br')
  assert.equal(brotli.encoding, 'br')
  assert.equal(brotli.type, 'text/javascript')
  assert.equal(brotli.vary, 'accept-encoding')
  assert.equal(zlib.brotliDecompressSync(brotli.body).toString(), code)
  const gzip = await get('/_synreact/app.js', 'gzip')
  assert.equal(gzip.encoding, 'gzip')
  assert.equal(zlib.gunzipSync(gzip.body).toString(), code)
})

test('a browser that refuses or does not ask gets the file as it is, and caches are told', async () => {
  for (const accept of [undefined, 'identity', 'gzip;q=0, br; q=0.0']) {
    const plain = await get('/_synreact/app.js', accept)
    assert.equal(plain.encoding, undefined, accept)
    assert.equal(plain.vary, 'accept-encoding')
    assert.equal(plain.body.toString(), code)
  }
})

test('small files and images are left alone', async () => {
  for (const url of ['/_synreact/small.js', '/_synreact/photo.png']) assert.equal((await get(url, 'gzip, br')).encoding, undefined, url)
  assert.deepEqual(fs.readdirSync(path.join(root, '_synreact')).sort(), ['app.js', 'app.js.br', 'app.js.gz', 'photo.png', 'small.js'])
})

test('a file of the app is compressed on the way, whatever lies beside it', async () => {
  const data = await get('/data.json', 'gzip, br')
  assert.equal(data.encoding, 'gzip')
  assert.equal(zlib.gunzipSync(data.body).toString(), code)
})

test('nothing is compressed unless asked for, as in dev', async () => {
  const dev = await startServer({ dir: root })
  try {
    assert.equal((await get('/data.json', 'gzip, br', dev.port)).encoding, undefined)
  } finally {
    dev.close()
  }
})

test('parts are sent as they come, and make one gzip stream', async () => {
  let go = () => {}
  const wait = new Promise<void>((resolve) => (go = resolve))
  async function* parts() {
    yield `first ${code}`
    await wait
    yield 'é last'
  }
  const page = await startServer({ dir: root, page: (req, res) => sendParts(req, res, parts()) })
  try {
    const { body, encoding } = await new Promise<{ body: Buffer; encoding?: string }>((resolve) => {
      http.get({ host: 'localhost', port: page.port, path: '/x', headers: { 'accept-encoding': 'gzip' } }, (res) => {
        const seen: Buffer[] = []
        res.on('data', (part) => {
          seen.push(part)
          // Only once the first part can be read does the server get to make the next.
          const early = zlib.gunzipSync(Buffer.concat(seen), { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString()
          if (early === `first ${code}`) go()
        })
        res.on('end', () => resolve({ body: Buffer.concat(seen), encoding: res.headers['content-encoding'] }))
      })
    })
    assert.equal(encoding, 'gzip')
    // Checks the length and the sum at its end.
    assert.equal(zlib.gunzipSync(body).toString(), `first ${code}é last`)
  } finally {
    page.close()
  }
})
