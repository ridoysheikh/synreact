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

test('a mistake in one page leaves the others rendering', async () => {
  edit(data, '<h1>', '<h1')
  await sleep(1500)
  assert.match(await html('/server'), /Changed: /)
  edit(data, '<h1', '<h1>')
})

test('a mistake in a page shows over it with its place, and goes when fixed', async () => {
  const overlay = `document.getElementById('synreact-overlay')?.textContent ?? ''`
  const page = await visit('/')
  await page.see(`${overlay}`, '')
  edit(home, 'export default', 'const broken = {\nexport default')
  await until(async () => /app\/page\.tsx:\d+:\d+/.test(String(await page.run(overlay))), 20000)
  assert.match(String(await page.run(overlay)), /Unexpected token/)
  // A page opened while the mistake is there shows it too.
  const later = await chrome.open(origin + '/data')
  await until(async () => /page\.tsx/.test(String(await later.run(overlay))), 20000)
  // Escape puts it away, although the mistake is still there.
  await later.run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
  assert.equal(await later.run(overlay), '')
  assert.match(String(await page.run(overlay)), /Unexpected token/)
  edit(home, 'const broken = {\nexport default', 'export default')
  await page.see(overlay, '')
  await until(async () => (await later.run(overlay)) === '', 20000)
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

const inside = (expression: string) => `(() => { const root = document.getElementById('synreact-devtools')?.shadowRoot; return ${expression} })()`

test('a round button shows the page, and counts uncaught errors', async () => {
  const page = await visit('/')
  await until(async () => Boolean(await page.run(inside('root?.querySelector(".dot")'))), 20000)
  await page.see(inside('root.querySelector(".bad").hidden'), true)
  await page.run(inside('root.querySelector(".dot").click()'))
  await page.see(inside('root.querySelector(".row").textContent'), 'Route/')
  await page.run(`setTimeout(() => { throw new Error('FROM_PAGE') })`)
  await until(async () => (await page.run(inside('root.querySelector(".bad").textContent'))) === '1', 20000)
  assert.match(String(await page.run(inside('root.querySelector(".err").textContent'))), /FROM_PAGE/)
})

test('the round button can be hidden, and stays hidden after a reload', async () => {
  const page = await visit('/')
  const hidden = inside('root?.querySelector(".dot")?.hidden')
  await page.see(hidden, false)
  await page.run(inside('root.querySelector(".dot").click()'))
  await page.run(inside('[...root.querySelectorAll(".bar button")].find((b) => b.textContent === "Hide").click()'))
  await page.see(hidden, true)
  await page.see(inside('root.querySelector(".panel").hidden'), true)
  await page.run('window.marker = 1; location.reload()')
  await page.see('window.marker === undefined && ' + hidden, true)
})

test('a notice shows while a slow build runs, also with the button hidden, and goes when it ends', async () => {
  const page = await visit('/')
  await page.run('sessionStorage.setItem("synreact:devtools-hidden", "1"); window.marker = 1; location.reload()')
  await page.see('window.marker === undefined && ' + inside('root?.querySelector(".note")?.hidden'), true)
  // Counted as it appears, since a build may end between two looks at the page.
  await page.run(inside(`(() => {
    window.notices = 0
    new MutationObserver((changes) => changes.forEach(({ target }) => target.hidden || window.notices++))
      .observe(root.querySelector('.note'), { attributes: true, attributeFilter: ['hidden'] })
  })()`))
  const heavy = file('app/heavy.ts')
  fs.writeFileSync(heavy, Array.from({ length: 40000 }, (_, i) => `export const value${i} = (a: number) => ({ a, b: [a + ${i}, 'x${i}'] })`).join('\n'))
  try {
    edit(home, 'SynReact home', 'Heavy home')
    edit(home, 'export default', "import * as heavy from './heavy'\n;(globalThis as any).heavy = Object.keys(heavy).length\nexport default")
    await page.see('window.heavy', 40000)
    await page.see('window.notices > 0', true)
    await page.see(inside('root.querySelector(".note").hidden'), true)
  } finally {
    originals.forEach(([f, source]) => fs.writeFileSync(f, source))
    fs.rmSync(heavy)
  }
  // The server is closed next, which must not come in the middle of this build.
  await page.see(text('h1'), 'SynReact home')
  await page.see(inside('root.querySelector(".note").hidden'), true)
  await sleep(500)
})
