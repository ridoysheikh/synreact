import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { sleep, startChrome, until } from '../helpers/chrome.ts'
import { click, hydrated, project, see, text } from '../helpers/site.ts'

let dir: string
let server: ChildProcess
let origin: string
let log = ''
let chrome: Awaited<ReturnType<typeof startChrome>>

before(async () => {
  const out = await buildSite(project, { server: true })
  // A folder with no node_modules: the build must carry all it needs.
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synreact-server-'))
  fs.cpSync(out, dir, { recursive: true })
  server = spawn(process.execPath, ['index.js'], {
    cwd: dir,
    env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1', SYNREACT_LOAD_TIMEOUT: '1000' },
  })
  for (const stream of [server.stdout!, server.stderr!]) stream.on('data', (d) => (log += d))
  await until(() => /http:\/\/\S+:\d+/.test(log) || server.exitCode !== null)
  assert.equal(server.exitCode, null, log)
  origin = `http://127.0.0.1:${log.match(/http:\/\/\S+:(\d+)/)![1]}`
  chrome = await startChrome()
})
after(async () => {
  await chrome?.close()
  server?.kill()
  if (dir) fs.rmSync(dir, { recursive: true, force: true })
})

async function get(url: string, init?: RequestInit) {
  const response = await fetch(origin + url, { redirect: 'manual', ...init })
  return { status: response.status, headers: response.headers, body: await response.text() }
}
const empty = '<div id="root"></div>'

test('renders the page, its title and its data', async () => {
  const product = await get('/products/7')
  assert.equal(product.status, 200)
  assert.match(product.body, /PRODUCT_PAGE (<!-- -->)?7/)
  assert.match(product.body, /<title data-synreact>Product 7<\/title>/)
  const page = await get('/server')
  assert.match(page.body, /Server: (<!-- -->)?server data/)
  assert.match(page.body, /id="synreact-data">\{"path":"\/server","search":"","data":"server data"\}<\/script>/)
})

test('a page that is not found has its meta left alone', async () => {
  const before = log.length
  assert.equal((await get('/missing')).status, 404)
  await sleep(100)
  assert.doesNotMatch(log.slice(before), /TypeError/)
})

test('the head is merged from layouts, the page and its components', async () => {
  const home = (await get('/seo')).body
  assert.match(home, /<title data-synreact>Seo Shop<\/title>/)
  assert.match(home, /name="description" content="From the layout"/)
  assert.match(home, /name="keywords" content="from,component"/)
  const child = (await get('/seo/child')).body
  assert.match(child, /<title data-synreact>Child \| Seo Shop<\/title>/)
  assert.match(child, /name="description" content="From the page"/)
  assert.match(child, /property="og:site_name" content="Seo Shop"/)
  const browser = await chrome.open(`${origin}/seo`)
  await see(browser, 'document.title', 'Seo Shop')
  assert.equal(await browser.run("document.querySelector('meta[name=keywords]')?.content"), 'from,component')
  assert.ok(await until(async () => !!(await browser.run("!!document.querySelector('#child')")), 5000))
  await browser.run("document.querySelector('#child').click()")
  await see(browser, 'document.title', 'Child | Seo Shop')
  assert.equal(await browser.run("document.querySelector('meta[name=description]')?.content"), 'From the page')
  assert.equal(await browser.run("document.querySelector('meta[name=keywords]')?.content ?? null"), null)
  assert.deepEqual(browser.errors, [])
  await browser.close()
})

test('the page says its language, on the server and as the visitor moves', async () => {
  const lang = async (url: string) => (await get(url)).body.match(/^<!doctype html><html lang="(.*?)">/)?.[1]
  // A rendered page, the shell, a page with its own, that page from the cache, and not-found.
  assert.deepEqual(await Promise.all(['/seo', '/local', '/seo/child', '/nope'].map(lang)), ['en-GB', 'en-GB', 'de', 'en-GB'])
  assert.equal(await lang('/seo/child'), 'de')
  const browser = await chrome.open(`${origin}/seo`)
  await until(async () => Boolean(await browser.run(hydrated)))
  await browser.run("document.querySelector('#child').click()")
  await see(browser, 'document.documentElement.lang', 'de')
  await browser.run('history.back()')
  await see(browser, 'document.documentElement.lang', 'en-GB')
  await browser.close()
})

test('a layout loads data for itself, and can send the visitor elsewhere', async () => {
  const page = await get('/guarded')
  assert.match(page.body, /LAYOUT_DATA.*Guarded page/)
  assert.match(page.body, /"layoutData":\[null,"LAYOUT_DATA"\]/)
  const denied = await get('/guarded?deny')
  assert.equal(denied.status, 307)
  assert.equal(denied.headers.get('location'), '/server')
  const browser = await chrome.open(`${origin}/server`)
  assert.ok(await until(async () => !!(await browser.run('!!document.querySelector("h1")')), 5000))
  assert.ok(await until(async () => !!(await browser.run(hydrated)), 5000))
  await browser.run("history.pushState.original.call(history, null, '', '/guarded'); dispatchEvent(new PopStateEvent('popstate'))")
  await see(browser, text('#guard'), 'LAYOUT_DATA: Guarded page')
  await browser.run("history.pushState.original.call(history, null, '', '/guarded?deny'); dispatchEvent(new PopStateEvent('popstate'))")
  await see(browser, 'location.pathname', '/server')
  assert.deepEqual(browser.errors, [])
  await browser.close()
})

test('cookies() reads the request and sets the response, on the server and in the browser', async () => {
  const page = await get('/cookie', { headers: { cookie: 'visits=2' } })
  assert.match(page.body, /Visits <!-- -->3/)
  assert.equal(page.headers.get('set-cookie'), 'visits=3; Path=/; Max-Age=3600')
  const browser = await chrome.open(`${origin}/cookie`)
  assert.ok(await until(async () => !!(await browser.run(hydrated)), 5000))
  assert.equal(await browser.run(text('h1')), 'Visits 1')
  const go = (path: string) => browser.run(`history.pushState.original.call(history, null, '', '${path}'); dispatchEvent(new PopStateEvent('popstate'))`)
  await go('/server')
  await see(browser, text('h1'), 'Server: server data')
  await go('/cookie')
  await see(browser, text('h1'), 'Visits 2')
  assert.deepEqual(browser.errors, [])
  await browser.close()
})

test('a page that reads a cookie is made for each visitor, and not kept', async () => {
  const seen = async (cookie: string) => (await get('/greeting', { headers: { cookie } })).body
  assert.match(await seen('name=Ann; bag=%5B%22a%20ring%22%5D'), /Hello (<!-- -->)?Ann.*a ring/)
  const other = await seen('name=Bob')
  assert.match(other, /Hello (<!-- -->)?Bob/)
  assert.doesNotMatch(other, /a ring/)
  assert.match(await seen(''), /Hello (<!-- -->)?stranger/)
})

test('headers come from layouts and pages, and the proxy comes last', async () => {
  const parent = await get('/seo')
  assert.equal(parent.headers.get('x-seo'), 'layout')
  assert.equal(parent.headers.get('x-both'), 'layout')
  const child = await get('/seo/child')
  assert.equal(child.headers.get('x-seo'), 'layout')
  assert.equal(child.headers.get('x-both'), 'page /seo/child')
  assert.equal((await get('/nothing-here')).headers.get('x-seo'), null)
})

test('security headers go with pages, files, images, redirects and errors', async () => {
  for (const url of ['/seo', '/local', '/old', '/nope', '/files/readme.txt', '/_synreact/none.js', '/_synreact/image']) {
    const { headers } = await get(url)
    assert.equal(headers.get('x-content-type-options'), 'nosniff', url)
    assert.equal(headers.get('referrer-policy'), 'strict-origin-when-cross-origin', url)
    assert.equal(headers.get('x-frame-options'), 'SAMEORIGIN', url)
  }
})

test('another site cannot frame a page, unless the page says who may', async () => {
  // localhost and 127.0.0.1 are different origins.
  const outside = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html')
    res.end(
      `<script>shown = false; onmessage = () => (shown = true)</script>` +
        `<iframe src="${origin}/seo/framed${req.url === '/open' ? '?open' : ''}" onload="done = true"></iframe>`,
    )
  })
  await new Promise<void>((resolve) => outside.listen(0, 'localhost', resolve))
  const at = `http://localhost:${(outside.address() as { port: number }).port}`
  try {
    const allowed = await chrome.open(`${at}/open`)
    await see(allowed, 'shown', true)
    const refused = await chrome.open(`${at}/`)
    await see(refused, 'done', true)
    // Longer than the allowed one took to say so.
    await sleep(1000)
    assert.equal(await refused.run('shown'), false)
    await allowed.close()
    await refused.close()
  } finally {
    outside.close()
  }
})

test('a page the browser renders starts with the loader, and a rendered page has none', async () => {
  assert.match((await get('/relative')).body, /<div id="root"><\/div><div id="synreact-loader"><p id="boot">Starting<\/p><\/div>/)
  assert.doesNotMatch((await get('/server')).body, /synreact-loader/)
  const browser = await chrome.open(`${origin}/relative`)
  await see(browser, text('h1'), 'Relative: a real file\n')
  assert.equal(await browser.run('document.getElementById("synreact-loader") === null'), true)
  assert.deepEqual(browser.errors, [])
  await browser.close()
})

test('zustand, Redux, Radix and TanStack Query render on the server and take over in the browser', async () => {
  const body = (await get('/libs')).body
  for (const wanted of ['Bears <!-- -->0', 'Count <!-- -->0', 'initial query', 'First tab'])
    assert.ok(body.includes(wanted), wanted)
  const browser = await chrome.open(`${origin}/libs`)
  assert.ok(await until(async () => !!(await browser.run(hydrated)), 5000))
  await browser.run(click('#libs-bear'))
  await browser.run(click('#libs-inc'))
  await browser.run(click('#libs-inc'))
  await see(browser, text('#libs-bears'), 'Bears 1')
  await see(browser, text('#libs-count'), 'Count 2')
  await see(browser, text('#libs-query'), 'from query')
  // Radix opens a tab on the mouse going down.
  await browser.run("document.querySelector('#t2').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))")
  await see(browser, 'document.body.textContent.includes("Second tab")', true)
  assert.deepEqual(browser.errors, [])
  await browser.close()
  // A second request starts afresh.
  assert.ok((await get('/libs')).body.includes('Count <!-- -->0'))
})

test('a store set on the server reaches the browser, and hooks start from what the server rendered', async () => {
  const body = (await get('/state')).body
  assert.match(body, /id="picks">from the server</)
  assert.match(body, /id="who">nobody</)
  assert.match(body, /id="wide">false</)
  assert.match(body, /"stores":\{"picks":\["from the server"\]\}/)
  const browser = await chrome.open(`${origin}/state`, { init: "localStorage.setItem('who', '\"ann\"')" })
  assert.ok(await until(async () => !!(await browser.run(hydrated)), 5000))
  await see(browser, text('#who'), 'ann')
  await see(browser, text('#wide'), 'true')
  await see(browser, text('#picks'), 'from the server')
  assert.deepEqual(browser.errors, [])
  await browser.close()
})

test('a static page is rendered once, and a query or a server page is not kept', async () => {
  const first = await get('/once')
  const second = await get('/once')
  assert.match(first.body, /Rendered (<!-- -->)?1/)
  assert.match(second.body, /Rendered (<!-- -->)?1/)
  assert.match((await get('/once?x=1')).body, /Rendered (<!-- -->)?2/)
  assert.match((await get('/products/7')).body, /PRODUCT_PAGE/)
})

test('a load the server cannot resolve is left to the browser, and the log says what to set', async () => {
  const page = await get('/relative')
  assert.equal(page.status, 200)
  assert.ok(page.body.includes(empty))
  assert.match(log, /files\/readme\.txt.*apiBase/)
  const browser = await chrome.open(`${origin}/relative`)
  await until(async () => (await browser.run(text('h1'))) === 'Relative: a real file\n', 5000)
  assert.equal(await browser.run(text('h1')), 'Relative: a real file\n')
})

test('answers 404 with not-found rendered', async () => {
  for (const url of ['/missing', '/hidden', '/nope', '/products/%']) {
    const page = await get(url)
    assert.equal(page.status, 404, url)
    assert.match(page.body, /<h1>Nothing here<\/h1>/, url)
  }
})

test('redirect() in load answers 307', async () => {
  const page = await get('/old')
  assert.deepEqual([page.status, page.headers.get('location')], [307, '/'])
})

test('a browser-only page gets the shell', async () => {
  const page = await get('/local')
  assert.deepEqual([page.status, page.body.includes(empty)], [200, true])
})

test('a failed load or render gets the shell with status 500, and no detail', async () => {
  const failed = await get('/server?fail')
  assert.deepEqual([failed.status, failed.body.includes(empty)], [500, true])
  assert.doesNotMatch(failed.body, /SECRET_DETAIL/)
  assert.match(log, /SECRET_DETAIL/)
  const measure = await get('/measure?wide')
  assert.deepEqual([measure.status, measure.body.includes(empty)], [500, true])
  assert.match(log, /render = 'browser'/)
})

test('a load that never answers is cut off', async () => {
  const start = Date.now()
  const page = await get('/server?hang')
  assert.equal(page.status, 500)
  assert.ok(Date.now() - start < 3000)
  assert.match(log, /HANG ABORTED/)
})

test('serves files with their types and caching, and only reads', async () => {
  assert.equal((await get('/files/readme.txt')).body, 'a real file\n')
  assert.equal((await get('/files/sitemap.xml')).headers.get('content-type'), 'application/xml')
  const home = await get('/')
  assert.equal(home.headers.get('cache-control'), 'no-cache')
  const script = await get(home.body.match(/<script src="([^"]+)"/)![1]!)
  assert.equal(script.headers.get('content-type'), 'text/javascript')
  assert.match(script.headers.get('cache-control')!, /immutable/)
  assert.equal((await get('/_synreact/gone.js')).status, 404)
  assert.equal((await get('/', { method: 'POST' })).status, 405)
  assert.equal((await get('/', { method: 'HEAD' })).status, 200)
})

async function visit(url: string, options?: { whole?: boolean }) {
  const page = await chrome.open(origin + url, options)
  const see = async (expression: string, wanted: unknown) => {
    await until(async () => (await page.run(expression)) === wanted, 5000)
    assert.equal(await page.run(expression), wanted)
  }
  return { ...page, see }
}

test('hydrates without loading again, and works', async () => {
  const page = await visit('/server')
  await page.see(hydrated, true)
  await page.run(click('#count'))
  await page.see(text('#count'), 'Layout count 1')
  await page.see(text('h1'), 'Server: server data')
  await page.see('window.loads ?? 0', 0)
  await page.run(click('a[href="/products/7"]'))
  await page.see(text('h1'), 'PRODUCT_PAGE 7')
  await page.see('document.title', 'Product 7')
  assert.deepEqual(page.errors, [])
})

test('not-found and browser-only pages work in the browser', async () => {
  const missing = await visit('/missing')
  await missing.see(hydrated, true)
  await missing.see(text('h1'), 'Nothing here')
  const local = await visit('/local')
  await local.see(text('h1'), 'Local: nobody')
  const measure = await visit('/measure?wide')
  await measure.see(text('h1'), 'Width ok')
  assert.deepEqual([...missing.errors, ...local.errors], [])
})

test('data that looks like a script stays data', async () => {
  const page = await visit('/unsafe')
  await page.see(hydrated, true)
  await page.see(text('#data'), '</script><script>window.pwned = 1</script><!--')
  await page.see('window.pwned ?? null', null)
  assert.deepEqual(page.errors, [])
})

test('links the styles of the page it renders, once', async () => {
  const links = async (url: string) => (await get(url)).body.match(/<link rel="stylesheet"/g)?.length ?? 0
  assert.equal(await links('/'), 1)
  assert.equal(await links('/products/7'), 2)
  const bare = await chrome.open(`${origin}/products/7`, { scripts: false })
  assert.equal(await bare.run(`getComputedStyle(document.querySelector('h1')).color`), 'rgb(200, 0, 100)')
  const page = await visit('/products/7')
  await page.see(hydrated, true)
  await page.see('[...document.styleSheets].map((s) => s.href).length', 2)
  await page.see(`document.querySelectorAll('link[rel="stylesheet"]').length`, 2)
})

for (const url of ['/products/7', '/local', '/stream']) test(`the scripts of ${url} are asked for with its HTML, once each`, async () => {
  const { body } = await get(url)
  const named = (pattern: RegExp) => [...body.matchAll(pattern)].map((match) => match[1]!)
  const preloads = named(/<link rel="preload" as="script" fetchpriority="low" href="([^"]+)">/g)
  const scripts = named(/<script src="([^"]+)"/g)
  assert.ok(preloads.length > 0)
  // Before the head ends they would hold back the styles.
  assert.ok(body.indexOf(preloads[0]!) > body.indexOf('</head>'))
  const page = await visit(url)
  await page.see(hydrated, true)
  const asked = page.requests.map((url) => new URL(url).pathname).filter((name) => name.endsWith('.js'))
  assert.deepEqual(asked.sort(), [...preloads, ...scripts].sort())
  assert.deepEqual(page.errors, [])
})

test('the head tags the server wrote stay as the page starts', async () => {
  const init = `window.removed = 0; new MutationObserver((list) => list.forEach((change) =>
    change.removedNodes.forEach((node) => node.dataset?.synreact !== undefined && window.removed++))).observe(document, { subtree: true, childList: true })`
  const page = await chrome.open(`${origin}/seo`, { init })
  await see(page, hydrated, true)
  await sleep(200)
  assert.equal(await page.run('window.removed'), 0)
  assert.equal(await page.run(`document.querySelectorAll('title').length`), 1)
  await page.run(click('#child'))
  await see(page, 'document.title', 'Child | Seo Shop')
  assert.equal(await page.run(`document.querySelectorAll('title').length`), 1)
  await page.close()
})

test('the browser can answer while a long page is taken over', async () => {
  const page = await chrome.open(`${origin}/long`, { init: 'window.ticks = 0; setInterval(() => window.ticks++, 0)' })
  await see(page, 'window.parts?.length >= 100', true)
  assert.ok((await page.run('window.parts.at(-1) - window.parts[0]')) > 0, 'rendered in one go')
  assert.deepEqual(page.errors, [])
  await page.close()
})

test('built scripts are sent compressed', async () => {
  const { body } = await get('/')
  const { headers } = await get(body.match(/<script src="([^"]+)"/)![1]!, { headers: { 'accept-encoding': 'br' } })
  assert.equal(headers.get('content-encoding'), 'br')
  assert.match(headers.get('cache-control')!, /immutable/)
})

const streaming = (query = '', options?: { whole?: boolean }) => visit(`/stream${query}`, options)

test('a stream page is sent before its load is done, and its data in the same answer', async () => {
  for (const encoding of ['identity', 'gzip']) {
    const response = await fetch(`${origin}/stream`, { headers: { 'accept-encoding': encoding } })
    assert.equal(response.headers.get('content-encoding'), encoding === 'gzip' ? 'gzip' : null)
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    const first = (await reader.read()).value!
    assert.match(first, /<title data-synreact>Streaming<\/title>.*Closed.*Loading stream.*<script src="[^"]+" async>/s)
    assert.doesNotMatch(first, /from the server/)
    let rest = ''
    for (let part = await reader.read(); !part.done; part = await reader.read()) rest += part.value
    assert.match(rest, /id="synreact-late">.*from the server \\u003c\/script>.*<\/html>$/s)
  }
})

test('the layout of a stream page works while it loads, and the browser does not load again', async () => {
  const page = await streaming('?basket', { whole: false })
  await page.see(hydrated, true)
  assert.equal(await page.run(text('h1')), 'Loading stream')
  await page.run(click('#open'))
  await page.see(text('#open'), 'Open')
  assert.equal(await page.run('document.title'), 'Streaming')
  await page.see(text('h1'), 'Stream from the server </script>')
  await page.see('document.title', 'Stream from the server')
  await page.see(text('#basket'), 'full')
  assert.equal(await page.run(text('#open')), 'Open')
  assert.equal(await page.run('window.streamLoads ?? 0'), 0)
  assert.equal(await page.run("document.querySelector('meta[name=description]').content"), 'Known at once')
  assert.deepEqual(page.errors, [])
})

test('a stream page can turn out missing, or send the visitor on', async () => {
  const gone = await streaming('?gone')
  await gone.see(text('h1'), 'Nothing here')
  const away = await streaming('?away')
  await away.see(text('h1'), 'Server: server data')
  await away.see('location.pathname', '/server')
  assert.deepEqual([...gone.errors, ...away.errors], [])
})

test('what the server cannot finish of a stream page, the browser loads', async () => {
  // A failure, a load over its time, and a cookie that is too late for the headers.
  for (const query of ['?fail', '?hang', '?cookie']) {
    const page = await streaming(query)
    await page.see(text('h1'), 'Stream from the browser')
    assert.equal(await page.run('window.streamLoads'), 1, query)
    assert.deepEqual(page.errors, [], query)
    if (query === '?cookie') assert.match(String(await page.run('document.cookie')), /late=yes/)
  }
  assert.doesNotMatch((await get('/stream?fail')).body, /SECRET_STREAM/)
  assert.match(log, /SECRET_STREAM/)
  assert.match(log, /Cannot set a cookie/)
})

test('a visitor who leaves a stream page while it loads is not brought back', async () => {
  const page = await streaming('', { whole: false })
  await page.see(hydrated, true)
  assert.equal(await page.run(text('h1')), 'Loading stream')
  await page.run(click('a[href="/products/7"]'))
  await page.see(text('h1'), 'PRODUCT_PAGE 7')
  await sleep(700)
  assert.equal(await page.run(text('h1')), 'PRODUCT_PAGE 7')
  assert.equal(await page.run('document.title'), 'Product 7')
  assert.deepEqual(page.errors, [])
  // Leaving the site stops the load.
  const before = log.split('STREAM ABORTED').length
  const controller = new AbortController()
  await fetch(`${origin}/stream`, { signal: controller.signal })
  controller.abort()
  assert.ok(await until(() => log.split('STREAM ABORTED').length > before, 400))
})

test('a stream page goes back to where the visitor had scrolled', async () => {
  const page = await streaming()
  await page.see(text('h1'), 'Stream from the server </script>')
  await page.run("document.body.style.minHeight = '3000px'; scrollTo(0, 700)")
  await page.run('location.reload()')
  await sleep(300)
  await page.run("document.addEventListener('DOMContentLoaded', () => (document.body.style.minHeight = '3000px'))")
  await page.see(text('h1'), 'Stream from the server </script>')
  await page.see('scrollY', 700)
})

test('told to stop, it finishes what it is answering and exits', async () => {
  const other = spawn(process.execPath, ['index.js'], { cwd: dir, env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1' } })
  let said = ''
  for (const stream of [other.stdout!, other.stderr!]) stream.on('data', (d) => (said += d))
  await until(() => /:\d+/.test(said))
  const exited = new Promise((resolve) => other.once('exit', (code, signal) => resolve(code ?? signal)))
  const answer = fetch(`http://127.0.0.1:${said.match(/:(\d+)/)![1]}/slow`).then((response) => response.text())
  await sleep(300)
  const began = performance.now()
  other.kill('SIGTERM')
  assert.match(await answer, /slow data/)
  assert.equal(await exited, 0, said)
  // Not held open by the connection the browser would have kept.
  assert.ok(performance.now() - began < 2000)
})

test("cached() is got once for all visitors, and cannot read one visitor's cookies", async () => {
  const seen = async (cookie: string) => (await get('/kept', { headers: { cookie } })).body.match(/Got (?:<!-- -->)?(\d+)/)?.[1]
  assert.deepEqual([await seen('a=1'), await seen('a=2')], ['1', '1'])
  const before = log.length
  assert.equal((await get('/mistake', { headers: { cookie: 'name=Ann' } })).status, 500)
  assert.ok(await until(() => log.slice(before).includes('cached() is shared by all')))
})

test('a kept page is renewed behind its visitor, stays when that fails, and goes when it is gone', async () => {
  const made = async () => {
    const page = await get('/renewed')
    return page.status === 200 ? page.body.match(/Made (?:<!-- -->)?(\d+)/)?.[1] : page.status
  }
  // The one who finds it old still gets it, and the next one gets the new one.
  const whenOld = async () => {
    await sleep(1100)
    const old = await made()
    await sleep(300)
    return [old, await made()]
  }
  assert.deepEqual([await made(), await made()], ['1', '1'])
  assert.deepEqual(await whenOld(), ['1', '2'])
  assert.deepEqual(await whenOld(), ['2', '2'])
  assert.match(log, /\/renewed: Error: RENEWAL_FAILS/)
  assert.deepEqual(await whenOld(), ['2', 404])
})
