import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { startChrome, until } from '../helpers/chrome.ts'
import { hydrated, openSite, project, text } from '../helpers/site.ts'

const serverProxy = path.join(project, 'proxy.server.ts')

let server: ChildProcess
let origin: string
let log = ''
let chrome: Awaited<ReturnType<typeof startChrome>>

before(async () => {
  fs.writeFileSync(
    serverProxy,
    `import { redirect, rewrite, type ServerProxyContext } from 'synjs'

export default function proxy({ url, cookies, responseHeaders }: ServerProxyContext) {
  responseHeaders.set('x-proxy', 'ran')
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
  fs.rmSync(serverProxy, { force: true })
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
  page.run(`history.pushState(null, '', '${path}'); dispatchEvent(new PopStateEvent('popstate'))`)

test('navigating in the browser asks the server proxy too', async () => {
  const page = await chrome.open(`${origin}/server`)
  await see(page, hydrated, true)
  await visit(page, '/private')
  await see(page, 'location.pathname', '/server')
  await see(page, `document.cookie.includes('seen=1')`, true)
  await page.run(`document.cookie = 'user=ann; path=/'`)
  await visit(page, '/private')
  await until(async () => !(await page.run(`document.querySelector('h1')?.textContent.startsWith('Server:')`)), 5000)
  assert.equal(await page.run('location.pathname'), '/private')
  await page.run(`document.cookie = 'user=; max-age=0; path=/'`)
  assert.deepEqual(page.errors, [])
})

test('a server proxy that fails shows no page, and its rewrite holds in a browser-only page', async () => {
  assert.equal((await get('/products/9')).status, 500)
  const failing = await chrome.open(`${origin}/products/9`)
  await see(failing, text('h1'), 'Failed: The server could not check /products/9')
  assert.doesNotMatch(String(await failing.run(text('#root'))), /PRODUCT_PAGE/)
  const door = await chrome.open(`${origin}/door`)
  await see(door, text('h1'), 'Local: nobody')
  await see(door, 'location.pathname', '/door')
})

test('a rewritten page hydrates as the server rendered it, and links redirect in the browser', async () => {
  const page = await chrome.open(`${origin}/alias`)
  await see(page, hydrated, true)
  await see(page, text('h1'), 'PRODUCT_PAGE 5')
  await see(page, 'location.pathname', '/alias')
  await page.run(`history.pushState(null, '', '/moved'); dispatchEvent(new PopStateEvent('popstate'))`)
  await see(page, 'location.pathname', '/server')
  await see(page, text('h1'), 'Server: server data')
  assert.deepEqual(page.errors, [])
})

test('a static build refuses to drop proxy.server.ts, and runs proxy.ts in the browser', async () => {
  await assert.rejects(buildSite(project, { static: true }), /proxy\.server\.ts.*ignoreServerProxy/s)
  await assert.rejects(buildSite(project, { app: 'android' }), /proxy\.server\.ts/)
  fs.rmSync(serverProxy)
  const site = await openSite(await buildSite(project, { static: true }))
  try {
    const alias = await site.visit('/alias')
    await alias.see(text('h1'), 'PRODUCT_PAGE 5')
    // Prerendered, so the page is there before the proxy has been asked.
    const away = await site.visit('/measure', { init: "localStorage.setItem('away', '1')" })
    await away.see('location.pathname', '/server')
    await away.see(text('h1'), 'Server: server data')
    assert.deepEqual([...alias.errors, ...away.errors], [])
  } finally {
    await site.close()
  }
})
