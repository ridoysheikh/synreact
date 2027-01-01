import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import sharp from 'sharp'
import { diskCache, imageHandler } from '../src/images/resize.ts'
import { queue } from '../src/queue.ts'
import { startServer } from '../src/server.ts'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synreact-resize-'))
const root = path.join(dir, 'site')
const cacheDir = path.join(dir, 'cache')
const png = (width: number, colour = '#c33') =>
  sharp({ create: { width, height: width / 2, channels: 3, background: colour } }).png().toBuffer()

let server: Awaited<ReturnType<typeof startServer>>
let remote: http.Server
let remoteOrigin: string
const asked: string[] = []
// What the remote answers at `/changing`.
const changing = { status: 200, picture: Buffer.alloc(0) }

before(async () => {
  fs.mkdirSync(root)
  fs.writeFileSync(path.join(dir, 'secret.png'), await png(100))
  fs.writeFileSync(path.join(root, 'a photo.png'), await png(600))
  fs.writeFileSync(path.join(root, 'notes.txt'), 'private')
  fs.mkdirSync(path.join(root, '_synreact'))
  fs.writeFileSync(path.join(root, '_synreact/built.1a2b.png'), await png(300))
  const frame = (colour: string) => png(64, colour)
  const frames = [await frame('#f00'), await frame('#0f0'), await frame('#00f')]
  fs.writeFileSync(path.join(root, 'anim.webp'), await sharp(frames, { join: { animated: true } }).webp({ loop: 0, delay: [100, 100, 100] }).toBuffer())
  fs.writeFileSync(path.join(root, 'vector.png'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')

  const body = await png(400)
  remote = http.createServer((req, res) => {
    asked.push(req.url!)
    if (req.url === '/changing') return res.writeHead(changing.status).end(changing.picture)
    if (req.url === '/away') return res.writeHead(302, { location: 'http://localhost:1/x.png' }).end()
    if (req.url === '/moved') return res.writeHead(302, { location: '/ok.png' }).end()
    if (req.url === '/huge') return res.end(Buffer.alloc(21 * 1024 * 1024))
    res.end(body)
  })
  await new Promise<void>((done) => remote.listen(0, '127.0.0.1', done))
  remoteOrigin = `http://127.0.0.1:${(remote.address() as { port: number }).port}`
  server = await startServer({ dir: root, image: imageHandler({ roots: [root], hosts: ['127.0.0.1'], cacheDir }) })
})
after(() => {
  server.close()
  remote.close()
  fs.rmSync(dir, { recursive: true })
})

const get = (url: string, w: string | number = 256) =>
  fetch(`http://localhost:${server.port}/_synreact/image?url=${encodeURIComponent(url)}&w=${w}`)
const widthOf = async (response: Response) => (await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width

test('resizes a local image to WebP, never larger than it is', async () => {
  const small = await get('/a%20photo.png')
  assert.equal(small.status, 200)
  assert.equal(small.headers.get('content-type'), 'image/webp')
  assert.equal(await widthOf(small), 256)
  assert.equal(await widthOf(await get('/a photo.png', 'full')), 600)
  assert.equal(await widthOf(await get('/a photo.png', 1920)), 600)
})

test('keeps what it made, until the image changes', async () => {
  const made = () => fs.readdirSync(cacheDir).length
  await get('/a photo.png', 96)
  const count = made()
  await get('/a photo.png', 96)
  assert.equal(made(), count)
  fs.writeFileSync(path.join(root, 'a photo.png'), await png(80))
  assert.equal(await widthOf(await get('/a photo.png', 96)), 80)
})

test('makes one file once, however its address is written', async () => {
  const made = () => fs.readdirSync(cacheDir).length
  await get('/a photo.png', 640)
  const count = made()
  await get('/a photo.png?v=2', 640)
  await get('/x/../a%20photo.png', 640)
  assert.equal(made(), count)
})

test('refuses what it must not read or make', async () => {
  const status = async (url: string, w?: number | string) => (await get(url, w)).status
  assert.equal(await status('/a photo.png', 300), 400)
  assert.equal(await status(''), 400)
  assert.equal(await status('notes.png'), 400)
  assert.equal(await status('/notes.txt'), 400)
  assert.equal(await status('/../secret.png'), 404)
  assert.equal(await status('/%2e%2e%2fsecret.png'), 404)
  assert.equal(await status('/absent.png'), 404)
  // Only the formats it offers to resize reach the decoder.
  assert.equal(await status('/vector.png'), 415)
  assert.equal(await status('http://localhost:1/a.png'), 403)
  assert.equal(await status('file:///etc/passwd.png'), 400)
})

test('reads from an allowed host, checking each redirect and the size', async () => {
  assert.equal(await widthOf(await get(`${remoteOrigin}/ok.png`)), 256)
  asked.length = 0
  assert.equal((await get(`${remoteOrigin}/ok.png`)).status, 200)
  assert.deepEqual(asked, [], 'kept for a day')
  assert.equal((await get(`${remoteOrigin}/moved`)).status, 200)
  assert.equal((await get(`${remoteOrigin}/away`)).status, 403)
  assert.equal((await get(`${remoteOrigin}/huge`)).status, 413)
})

test('drops the oldest when the cache is full', async () => {
  const small = path.join(dir, 'small-cache')
  const handle = imageHandler({ roots: [root], hosts: [], cacheDir: small, cacheLimit: 300 })
  const other = await startServer({ dir: root, image: handle })
  fs.writeFileSync(path.join(root, 'b.png'), await png(2000, '#3c3'))
  for (const w of [96, 256, 384, 640, 828])
    await fetch(`http://localhost:${other.port}/_synreact/image?url=%2Fb.png&w=${w}`).then((r) => r.arrayBuffer())
  other.close()
  const bytes = fs.readdirSync(small).reduce((sum, f) => sum + fs.statSync(path.join(small, f)).size, 0)
  assert.ok(bytes <= 300, `${bytes} bytes kept`)
})

test('runs a few at once, lets some wait, and turns the rest away', async () => {
  const run = queue(2, 1)
  let running = 0
  let most = 0
  const work = async () => {
    most = Math.max(most, ++running)
    await new Promise((done) => setTimeout(done, 20))
    running--
  }
  const results = await Promise.allSettled([run(work), run(work), run(work), run(work)])
  assert.deepEqual(results.map((r) => r.status), ['fulfilled', 'fulfilled', 'fulfilled', 'rejected'])
  assert.equal(most, 2)
  await run(work)
})

test('lets a browser ask again, and a changed image is never taken from a copy', async () => {
  const first = await get('/a photo.png')
  const tag = first.headers.get('etag')!
  assert.ok(tag)
  assert.equal(first.headers.get('cache-control'), 'no-cache')
  const again = await fetch(`http://localhost:${server.port}/_synreact/image?url=%2Fa%20photo.png&w=256`, { headers: { 'if-none-match': tag } })
  assert.equal(again.status, 304)
  fs.writeFileSync(path.join(root, 'a photo.png'), await png(90))
  const changed = await fetch(`http://localhost:${server.port}/_synreact/image?url=%2Fa%20photo.png&w=256`, { headers: { 'if-none-match': tag } })
  assert.equal(changed.status, 200)
  assert.notEqual(changed.headers.get('etag'), tag)
  // A name under the public path changes with its content.
  assert.match((await get('/_synreact/built.1a2b.png')).headers.get('cache-control')!, /immutable/)
})

test('an image it cannot resize is left to the browser as it is', async () => {
  const small = await startServer({ dir: root, image: imageHandler({ roots: [root], hosts: [], cacheDir: path.join(dir, 'limit-cache'), maxPixels: 100 }) })
  const ask = (url: string) =>
    fetch(`http://localhost:${small.port}/_synreact/image?url=${encodeURIComponent(url)}&w=96`, { redirect: 'manual' })
  try {
    const big = await ask('/a photo.png')
    assert.equal(big.status, 307)
    assert.equal(big.headers.get('location'), '/a%20photo.png')
    // Several frames would become one.
    assert.equal((await ask('/anim.webp')).headers.get('location'), '/anim.webp')
    // And again, without being looked at again.
    assert.equal((await ask('/a photo.png')).status, 307)
  } finally {
    small.close()
  }
})

test('goes by the name of the file, not by what follows it in the address', async () => {
  assert.equal((await get('/notes.txt#.png')).status, 400)
})

test('keeps a count of the cache that stays right when a file is made again', () => {
  const small = path.join(dir, 'counted')
  const cache = diskCache(small, 300)
  for (let i = 0; i < 20; i++) cache.write('same.webp', Buffer.alloc(100))
  cache.write('other.webp', Buffer.alloc(100))
  assert.deepEqual(fs.readdirSync(small).sort(), ['other.webp', 'same.webp'])
  assert.deepEqual(fs.readdirSync(small).filter((f) => f.endsWith('.tmp')), [])
})

test('a remote picture past its day is sent as saved, and fetched again on the side', async (t) => {
  t.mock.method(console, 'warn', () => {})
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const url = `${remoteOrigin}/changing`
  const old = () => {
    const before = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    for (const name of fs.readdirSync(cacheDir)) fs.utimesSync(path.join(cacheDir, name), before, before)
  }
  const width = async () => {
    const response = await get(url, 'full')
    return response.status === 200 ? widthOf(response) : response.status
  }
  const fetches = () => asked.filter((one) => one === '/changing').length
  const settled = () => new Promise((done) => setTimeout(done, 300))

  changing.picture = await png(400)
  assert.equal(await width(), 400)
  changing.picture = await png(200)
  old()
  assert.equal(await width(), 400)
  await settled()
  assert.equal(await width(), 200)

  // While its source fails, the saved copy stays, and the source is left alone for a minute.
  changing.status = 500
  old()
  assert.equal(await width(), 200)
  await settled()
  const so = fetches()
  assert.equal(await width(), 200)
  await settled()
  assert.equal(fetches(), so)

  changing.status = 404
  t.mock.timers.tick(61_000)
  assert.equal(await width(), 200)
  await settled()
  assert.equal(await width(), 404)
})
