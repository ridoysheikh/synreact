import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { startDev } from '../../src/dev.ts'
import { sleep, startChrome, until } from '../helpers/chrome.ts'
import { click, hydrated, project, text } from '../helpers/site.ts'

const file = (name: string) => path.join(project, name)
const home = file('app/page.tsx')
const data = file('app/data/page.tsx')
const about = file('app/about/page.tsx')
const rendered = file('app/server/page.tsx')
const originals = [home, data, rendered].map((f) => [f, fs.readFileSync(f, 'utf8')] as const)
const edit = (f: string, from: string, to: string) => fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(from, to))

let dev: Awaited<ReturnType<typeof startDev>>
let chrome: Awaited<ReturnType<typeof startChrome>>
let origin: string

before(async () => {
  fs.rmSync(file('.synreact/dev'), { recursive: true, force: true })
  // As some shells have it. Dev must still render.
  process.env.NODE_ENV = 'production'
  dev = await startDev(project)
  origin = `http://localhost:${dev.port}`
  chrome = await startChrome()
})
after(async () => {
  originals.forEach(([f, source]) => fs.writeFileSync(f, source))
  fs.rmSync(path.dirname(about), { recursive: true, force: true })
  await chrome?.close()
  await dev?.close()
})

async function visit(url: string) {
  const page = await chrome.open(origin + url)
  // Server HTML shows before React takes over, and clicks before then do nothing.
  await until(async () => Boolean(await page.run(hydrated)), 20000)
  const see = async (expression: string, wanted: unknown) => {
    await until(async () => (await page.run(expression)) === wanted, 20000)
    assert.equal(await page.run(expression), wanted)
  }
  return { ...page, see }
}

const compiled = (marker: string) =>
  fs.readdirSync(file('.synreact/dev'), { recursive: true }).map(String)
    .filter((f) => f.endsWith('.js'))
    .some((f) => fs.readFileSync(file(`.synreact/dev/${f}`), 'utf8').includes(marker))

test('a page is compiled only when visited', async () => {
  assert.equal(compiled('PRODUCT_PAGE'), false)
  const page = await visit('/products/3')
  await page.see(text('h1'), 'PRODUCT_PAGE 3')
  assert.equal(compiled('PRODUCT_PAGE'), true)
  assert.deepEqual(page.errors, [])
})

test('a first visit by link compiles then, without a reload, and starts at the top', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run('window.marker = 1; document.body.style.minHeight = "3000px"; scrollTo(0, 500); document.querySelector(\'a[href="/slow"]\').focus({ preventScroll: true })')
  await sleep(1000)
  assert.equal(compiled('slowAborted'), false)
  await page.run(click('a[href="/slow"]'))
  await page.see(text('h1'), 'Slow: slow data')
  await page.see('window.marker', 1)
  await page.see('scrollY', 0)
  assert.deepEqual(page.errors, [])
})

test('serves public files and answers 404 with the app for unknown URLs', async () => {
  assert.equal(await (await fetch(`${origin}/files/readme.txt`)).text(), 'a real file\n')
  const missing = await fetch(`${origin}/nope`)
  assert.equal(missing.status, 404)
  assert.match(await missing.text(), /id="root"/)
})

test('editing a page updates it and keeps state', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run('window.marker = 1')
  await page.run(click('#count'))
  edit(home, 'SynReact home', 'SynReact edited')
  await page.see(text('h1'), 'SynReact edited')
  await page.see(text('#count'), 'Layout count 1')
  await page.see('window.marker', 1)
})

test('editing a page that has load keeps state too', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynReact edited')
  // Stubs the API only, as the page also asks the dev server to compile.
  await page.run('const real = fetch; window.fetch = async (input, init) => String(input).startsWith("/_synreact/") ? real(input, init) : new Response(JSON.stringify("x"))')
  await page.run(click('#count'))
  await page.run(click('a[href="/data"]'))
  await page.see(text('h1'), 'Data: x')
  await page.run('window.marker = 1')
  edit(data, 'Data: {data}', 'Items: {data}')
  await page.see(text('h1'), 'Items: x')
  await page.see(text('#count'), 'Layout count 1')
  await page.see('window.marker', 1)
})

test('adding and removing a page needs no restart', async () => {
  const page = await visit('/about')
  await page.see(text('h1'), 'Nothing here')
  await page.run('window.marker = 1')
  fs.mkdirSync(path.dirname(about), { recursive: true })
  fs.writeFileSync(about, `export default function About() {\n  return <h1>About page</h1>\n}\n`)
  await page.see(text('h1'), 'About page')
  await page.see('window.marker', 1)
  fs.rmSync(path.dirname(about), { recursive: true })
  await page.see(text('h1'), 'Nothing here')
  await sleep(500)
  assert.deepEqual(page.errors.filter((e) => /createRoot/.test(e)), [])
})

const html = async (url: string) => (await fetch(origin + url)).text()

test('renders a page on the server, and does not load it again in the browser', async () => {
  const body = await html('/server')
  assert.match(body, /Server: (<!-- -->)?server data/)
  assert.match(body, /<link rel="stylesheet"/)
  // Node loads React once. Built into the bundle, it was a megabyte again at every change.
  assert.doesNotMatch(fs.readFileSync(file('.synreact/dev/server/server.js'), 'utf8'), /react-dom-(client|server)/)
  const page = await visit('/server')
  await page.see(text('h1'), 'Server: server data')
  await page.see('window.loads ?? 0', 0)
  assert.deepEqual(page.errors, [])
})

test('an edit shows in the next response', async () => {
  edit(rendered, 'Server: {data}', 'Changed: {data}')
  await until(async () => (await html('/server')).includes('Changed: '), 10000)
  assert.match(await html('/server'), /Changed: (<!-- -->)?server data/)
})

test('the first response after an edit shows it', async () => {
  const socket = new WebSocket(`ws://localhost:${dev.port}/turbopack-hmr`)
  await new Promise((resolve) => socket.addEventListener('open', resolve))
  const building = new Promise((resolve) =>
    socket.addEventListener('message', ({ data }) => JSON.parse(String(data)).action === 'building' && resolve(undefined)),
  )
  edit(rendered, 'Changed: {data}', 'Changed: {data} (fresh)')
  // The build has begun, and has not written its files yet.
  await building
  const body = await html('/server')
  socket.close()
  assert.match(body, /\(fresh\)/)
})

test('a mistake in one page leaves the others rendering', async () => {
  edit(data, '<h1>', '<h1')
  await sleep(1500)
  assert.match(await html('/server'), /Changed: /)
  edit(data, '<h1', '<h1>')
})

test('runs the proxy, building the page a rewrite leads to', async () => {
  const proxy = file('proxy.ts')
  const original = fs.readFileSync(proxy, 'utf8')
  fs.writeFileSync(
    proxy,
    `import { redirect, rewrite } from 'synreact'

export default ({ url, responseHeaders }: any) => {
  responseHeaders.set('x-proxy', 'ran')
  if (url.pathname === '/gone') redirect('/server')
  if (url.pathname === '/peek') rewrite('/unsafe')
  if (url.pathname === '/hang') return new Promise(() => {})
}
`,
  )
  try {
    await until(async () => (await fetch(`${origin}/server`)).headers.get('x-proxy') === 'ran', 10000)
    // /unsafe has not been visited, and is found only through the proxy.
    const response = await fetch(`${origin}/peek`)
    assert.equal(response.headers.get('x-proxy'), 'ran')
    assert.match(await response.text(), /"rewrite":"\/unsafe"/)
    const gone = await fetch(`${origin}/gone`, { redirect: 'manual' })
    assert.equal(gone.headers.get('location'), '/server')
    process.env.SYNREACT_LOAD_TIMEOUT = '500'
    const hung = await fetch(`${origin}/hang`, { signal: AbortSignal.timeout(8000) })
    assert.equal(hung.status, 500)
  } finally {
    delete process.env.SYNREACT_LOAD_TIMEOUT
    fs.writeFileSync(proxy, original)
  }
})

test('runs the proxy once for a request, and keeps what it sets', async () => {
  const proxy = file('proxy.ts')
  const original = fs.readFileSync(proxy, 'utf8')
  fs.writeFileSync(
    proxy,
    `import { cookies, notFound, rewrite } from 'synreact'

const counter = globalThis as { proxyRuns?: number }

export default ({ url, responseHeaders }: any) => {
  counter.proxyRuns = (counter.proxyRuns ?? 0) + 1
  responseHeaders.set('x-runs', String(counter.proxyRuns))
  cookies().set('visits', String(counter.proxyRuns))
  if (url.pathname === '/hop') rewrite('/cookie')
  if (url.pathname === '/none') notFound()
}
`,
  )
  try {
    await until(async () => (await fetch(`${origin}/server`)).headers.has('x-runs'), 10000)
    const runs = async (url: string) => {
      const response = await fetch(origin + url)
      return { count: Number(response.headers.get('x-runs')), status: response.status, body: await response.text() }
    }
    const { count } = await runs('/server')
    assert.equal((await runs('/server')).count, count + 1)
    // Not visited before, so the page is built after the proxy has run.
    const hop = await runs('/hop')
    assert.equal(hop.count, count + 2)
    assert.match(hop.body, new RegExp(`Visits (<!-- -->)?${count + 3}<`))
    const none = await runs('/none')
    assert.deepEqual([none.count, none.status], [count + 3, 404])
  } finally {
    fs.writeFileSync(proxy, original)
  }
})

test('a page that cannot run on the server leaves the others rendering', async () => {
  fs.mkdirSync(path.dirname(about), { recursive: true })
  fs.writeFileSync(about, `const width = window.innerWidth\n\nexport default function About() {\n  return <h1>Wide {width > 0 && 'page'}</h1>\n}\n`)
  await sleep(500)
  const page = await visit('/about')
  await page.see(text('h1'), 'Wide page')
  // The bundle that now holds the broken page still loads, so edits keep showing.
  edit(rendered, 'Changed: ', 'Again: ')
  await until(async () => (await html('/server')).includes('Again: '), 10000)
  assert.match(await html('/server'), /Again: /)
  fs.rmSync(path.dirname(about), { recursive: true })
})

test('a page that is open takes the update as another page is built', async () => {
  const lazy = file('app/lazy/page.tsx')
  const eager = file('app/eager/page.tsx')
  fs.mkdirSync(path.dirname(lazy), { recursive: true })
  fs.mkdirSync(path.dirname(eager), { recursive: true })
  fs.writeFileSync(file('app/lazy/shared.ts'), `export const shared = 'Shared'\n`)
  fs.writeFileSync(lazy, `export default function Lazy() {\n  return <h1 onClick={() => import('./shared.ts')}>Lazy</h1>\n}\n`)
  fs.writeFileSync(eager, `import { shared } from '../lazy/shared.ts'\n\nexport default function Eager() {\n  return <h1>{shared}</h1>\n}\n`)
  try {
    await sleep(500)
    const page = await visit('/lazy')
    await page.see(text('h1'), 'Lazy')
    await page.run('window.marker = 1')
    // Built for another visitor. The open page has not run the import that holds what it shares.
    await html('/eager')
    await sleep(2000)
    await page.see('window.marker', 1)
    assert.deepEqual(page.errors, [])
  } finally {
    fs.rmSync(path.dirname(lazy), { recursive: true })
    fs.rmSync(path.dirname(eager), { recursive: true })
  }
})

test('a worker runs only as a worker, not in the page', async () => {
  const page = file('app/worker/page.tsx')
  fs.mkdirSync(path.dirname(page), { recursive: true })
  fs.writeFileSync(file('app/worker/echo.worker.ts'), `self.onmessage = (e: MessageEvent) => self.postMessage('Echo: ' + e.data)\n`)
  fs.writeFileSync(page, `import { useState } from 'react'

export default function Page() {
  const [said, setSaid] = useState('Silent')
  function ask() {
    const worker = new Worker(new URL('./echo.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e) => setSaid(e.data)
    worker.postMessage('hi')
  }
  return <h1 onClick={ask}>{said}</h1>
}
`)
  try {
    await sleep(500)
    const tab = await visit('/worker')
    await tab.see(text('h1'), 'Silent')
    await tab.see('window.onmessage === null', true)
    await tab.run(click('h1'))
    await tab.see(text('h1'), 'Echo: hi')
    assert.deepEqual(tab.errors, [])
  } finally {
    fs.rmSync(path.dirname(page), { recursive: true })
  }
})

test('a stream page shows its loading page first, then its data', async () => {
  const page = await visit('/stream')
  await page.see(text('h1'), 'Stream from the server </script>')
  assert.equal(await page.run('window.streamLoads ?? 0'), 0)
  assert.deepEqual(page.errors, [])
})
