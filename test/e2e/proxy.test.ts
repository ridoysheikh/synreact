import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { startChrome, until } from '../helpers/chrome.ts'
import { hydrated, project, text } from '../helpers/site.ts'

const proxyFile = path.join(project, 'proxy.ts')
const original = fs.readFileSync(proxyFile, 'utf8')

let server: ChildProcess
let origin: string
let log = ''
let chrome: Awaited<ReturnType<typeof startChrome>>

before(async () => {
  fs.writeFileSync(
    proxyFile,
    `import { redirect, rewrite, type ProxyContext } from 'synreact'

export default function proxy({ url, cookies, responseHeaders }: ProxyContext) {
  responseHeaders.set('x-proxy', 'ran')
  if (url.pathname === '/moved') redirect('/server')
  if (url.pathname === '/alias') rewrite('/products/5')
  responseHeaders.set('x-seen', url.protocol + '//' + url.host)
  if (url.pathname === '/door') rewrite('/local')
  if (url.pathname === '/products/9') throw new Error('the sign-in service is down')
  if (url.pathname === '/private' && !cookies.user) {
    responseHeaders.append('set-cookie', 'seen=1')
    redirect('/server')
  }
}
`,
  )
  const out = await buildSite(project, { server: true })
  server = spawn(process.execPath, ['index.js'], { cwd: out, env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1' } })
  for (const stream of [server.stdout!, server.stderr!]) stream.on('data', (d) => (log += d))
  await until(() => /http:\/\/\S+:\d+/.test(log) || server.exitCode !== null)
  assert.equal(server.exitCode, null, log)
  origin = `http://127.0.0.1:${log.match(/http:\/\/\S+:(\d+)/)![1]}`
  chrome = await startChrome()
})
after(async () => {
  fs.writeFileSync(proxyFile, original)
  await chrome?.close()
  server?.kill()
})

const get = (url: string) => fetch(origin + url, { redirect: 'manual' })
const see = async (page: { run(e: string): Promise<unknown> }, expression: string, wanted: unknown) => {
  await until(async () => (await page.run(expression)) === wanted, 5000)
  assert.equal(await page.run(expression), wanted)
}

test('redirects and rewrites on the first request, and sets headers and cookies', async () => {
  const moved = await get('/moved')
  assert.equal(moved.status, 307)
  assert.equal(moved.headers.get('location'), '/server')
  assert.equal(moved.headers.get('x-proxy'), 'ran')

  const alias = await get('/alias')
  assert.equal(alias.status, 200)
  assert.match(await alias.text(), /PRODUCT_PAGE (<!-- -->)?5/)

  const private_ = await get('/private')
  assert.equal(private_.headers.get('location'), '/server')
  assert.equal(private_.headers.get('set-cookie'), 'seen=1')
})

test('no spelling of a path slips past, and the proxy sees the host asked for', async () => {
  for (const spelled of ['/private/', '//private', '/%70rivate'])
    assert.equal((await get(spelled)).headers.get('location'), '/server', spelled)
  const seen = await fetch(`${origin}/server`, { headers: { 'x-forwarded-proto': 'https' } })
  assert.equal(seen.headers.get('x-seen'), origin.replace('http:', 'https:'))
})

const visit = (page: { run(e: string): Promise<unknown> }, path: string) =>
  page.run(`history.pushState.original.call(history, null, '', '${path}'); dispatchEvent(new PopStateEvent('popstate'))`)

test('moving between pages in the browser does not run the proxy', async () => {
  const page = await chrome.open(`${origin}/server`)
  await see(page, hydrated, true)
  await visit(page, '/moved')
  await see(page, 'location.pathname', '/moved')
  assert.equal(await page.run(`document.cookie.includes('seen=1')`), false)
  await visit(page, '/server')
  await see(page, text('h1'), 'Server: server data')
  assert.deepEqual(page.errors, [])
})

test('a proxy that fails, or rewrites to a browser page, gives an error and not a wrong page', async () => {
  assert.equal((await get('/products/9')).status, 500)
  assert.equal((await get('/door')).status, 500)
  assert.match(log, /rewrote \/door to \/local/)
})

test('a rewritten page hydrates as the server rendered it', async () => {
  const page = await chrome.open(`${origin}/alias`)
  await see(page, hydrated, true)
  await see(page, text('h1'), 'PRODUCT_PAGE 5')
  await see(page, 'location.pathname', '/alias')
  assert.deepEqual(page.errors, [])
})

test('an export refuses to drop proxy.ts unless told to', async () => {
  const config = path.join(project, 'synreact.config.ts')
  const kept = fs.readFileSync(config, 'utf8')
  fs.writeFileSync(config, "export default { apiBase: 'https://api.example.test' }\n")
  try {
    await assert.rejects(buildSite(project, { static: true }), /proxy\.ts.*ignoreProxy/s)
    await assert.rejects(buildSite(project, { app: 'android' }), /proxy\.ts/)
  } finally {
    fs.writeFileSync(config, kept)
  }
})
