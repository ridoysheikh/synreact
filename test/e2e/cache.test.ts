import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { after, before, test } from 'node:test'
import sharp from 'sharp'
import { buildSite } from '../../src/build.ts'
import { sleep, until } from '../helpers/chrome.ts'

// A project of its own, with short times that other tests must not have.
const repo = path.resolve(import.meta.dirname, '../..')
let project: string
let server: ChildProcess
let origin: string
let pictures: http.Server
let asked = 0

// A page that says how many times it was made.
const counted = (head = '') => `${head}
let made = 0
export const load = () => ++made
export default function Page({ data }: { data: number }) {
  return <h1>{'made ' + data}</h1>
}
`

before(async () => {
  const picture = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#000' } }).png().toBuffer()
  pictures = http.createServer((_, res) => (asked++, res.end(picture)))
  await new Promise<void>((done) => pictures.listen(0, '127.0.0.1', done))
  fs.mkdirSync(path.join(repo, '.synreact'), { recursive: true })
  project = fs.mkdtempSync(path.join(repo, '.synreact/cache-'))
  const files = {
    'synreact.config.ts': `export default {
  pages: { revalidate: 1, max: 2 },
  images: { remoteHosts: ['127.0.0.1'], revalidate: 1 },
}
`,
    'app/page.tsx': counted("export const render = 'static'"),
    'app/own/page.tsx': counted("export const render = 'static'\nexport const revalidate = 3600"),
    'app/third/page.tsx': counted("export const render = 'static'\nexport const revalidate = 3600"),
    'app/fresh/page.tsx': counted("'no cache'"),
  }
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.join(project, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(project, file), text)
  }
  const out = await buildSite(project, { server: true })
  server = spawn(process.execPath, ['index.js'], { cwd: out, env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1' } })
  let log = ''
  for (const stream of [server.stdout!, server.stderr!]) stream.on('data', (d) => (log += d))
  await until(() => /http:\/\/\S+:\d+/.test(log) || server.exitCode !== null)
  assert.equal(server.exitCode, null, log)
  origin = log.match(/http:\/\/\S+:\d+/)![0]
})
after(() => {
  server?.kill()
  pictures?.close()
  if (project) fs.rmSync(project, { recursive: true, force: true })
})

const made = async (url: string) => Number((await (await fetch(origin + url)).text()).match(/made (\d+)/)![1])

test("the config's time renews a page that names none", async () => {
  assert.deepEqual([await made('/'), await made('/')], [1, 1])
  await sleep(1100)
  assert.equal(await made('/'), 1)
  await sleep(300)
  assert.equal(await made('/'), 2)
})

test('a page keeps its own time, and no more pages are kept than the config says', async () => {
  const first = await made('/own')
  await sleep(1100)
  assert.deepEqual([await made('/own'), await made('/own')], [first, first])
  // Two more take both places.
  await made('/third')
  await made('/')
  assert.equal(await made('/own'), first + 1)
})

test("a 'no cache' page is made for each request, and no one is to keep it", async () => {
  assert.deepEqual([await made('/fresh'), await made('/fresh')], [1, 2])
  assert.equal((await fetch(`${origin}/fresh`)).headers.get('cache-control'), 'no-store')
  assert.equal((await fetch(origin)).headers.get('cache-control'), 'no-cache')
})

test("the config's time says when a remote picture is fetched again", async () => {
  const address = `http://127.0.0.1:${(pictures.address() as { port: number }).port}/a.png`
  const get = async () => assert.equal((await fetch(`${origin}/_synreact/image?url=${encodeURIComponent(address)}&w=96`)).status, 200)
  await get()
  await get()
  assert.equal(asked, 1)
  await sleep(1100)
  await get()
  assert.ok(await until(() => asked === 2))
})
