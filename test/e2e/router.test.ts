import assert from 'node:assert/strict'
import fs from 'node:fs'
import { after, before, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { sleep, until } from '../helpers/chrome.ts'
import { click, openSite, project, text, type Site } from '../helpers/site.ts'

let out: string
let site: Site
before(async () => {
  out = await buildSite(project, { static: true })
  site = await openSite(out)
})
after(() => site?.close())
const visit = (url: string) => site.visit(url)

test('the output has no source maps or bundler stats', () => {
  const files = fs.readdirSync(out, { recursive: true }).map(String)
  assert.ok(files.includes('index.html'))
  assert.deepEqual(files.filter((f) => f.endsWith('.map') || f.endsWith('stats.json')), [])
})

test('an id unknown at build time opens directly', async () => {
  const page = await visit('/products/999?tab=info')
  await page.see(text('h1'), 'PRODUCT_PAGE 999')
  await page.see(text('#path'), '/products/999')
  await page.see(text('#tab'), 'info')
  assert.deepEqual(page.errors, [])
})

test('a link changes the page without reloading, and the layout keeps its state', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run('window.marker = 1')
  await page.run(click('#count'))
  await page.run(click('a[href="/products/7"]'))
  await page.see(text('h1'), 'PRODUCT_PAGE 7')
  await page.see('location.pathname', '/products/7')
  await page.see(text('#count'), 'Layout count 1')
  await page.see('window.marker', 1)
  assert.deepEqual(page.errors, [])
})

test('leaves modified clicks and other origins to the browser', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynReact home')
  // Runs after React's handler, records its choice, then stops the browser.
  await page.run('addEventListener("click", (e) => { window.taken = e.defaultPrevented; e.preventDefault() })')
  const press = (selector: string, keys: string) =>
    `document.querySelector('${selector}').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ${keys} })), window.taken`
  assert.equal(await page.run(press('a[href="/products/7"]', 'ctrlKey: true')), false)
  assert.equal(await page.run(press('a[href="https://example.com/"]', '')), false)
  assert.equal(await page.run(press('a[href="/products/7"]', '')), true)
})

test('the router runs no script that an address asks for', async () => {
  const page = await visit(`/leave?to=${encodeURIComponent(' JavaScript:window.pwned=1')}`)
  await page.run(click('#go'))
  await sleep(200)
  assert.equal(await page.run('window.pwned ?? null'), null)
  assert.match(page.errors.join(), /javascript:/)
})

test('what cached() got is there on the way back, until it is dropped', async () => {
  const page = await visit('/kept')
  await page.see(text('h1'), 'Got 1')
  await page.run(click('a[href="/"]'))
  await page.see(text('h1'), 'SynReact home')
  await page.run('history.back()')
  await page.see(text('h1'), 'Got 1')
  await page.run(click('#drop'))
  await page.see(text('h1'), 'Got 2')
  assert.deepEqual(page.errors, [])
})

test('back restores the scroll position, a new page starts at the top', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run('scrollTo(0, 900)')
  await page.run(click('#deep'))
  await page.see(text('h1'), 'PRODUCT_PAGE 8')
  await page.see('scrollY', 0)
  await page.run('history.back()')
  await page.see(text('h1'), 'SynReact home')
  await page.see('scrollY', 900)
  await page.run('history.forward()')
  await page.see(text('h1'), 'PRODUCT_PAGE 8')
  await page.see('scrollY', 0)
})

test('back restores the scroll position when the app keeps its own history state', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run('scrollTo(0, 900); history.replaceState({ mine: 1 }, "")')
  await page.run(click('#deep'))
  await page.see(text('h1'), 'PRODUCT_PAGE 8')
  await page.run('history.back()')
  await page.see(text('h1'), 'SynReact home')
  await page.see('scrollY', 900)
  await page.see('history.state.mine', 1)
  await page.run('history.replaceState("mine", "")')
  await page.see('history.state', 'mine')
})

test('useRouter pushes, replaces and goes back', async () => {
  const page = await visit('/products/1')
  await page.see(text('h1'), 'PRODUCT_PAGE 1')
  await page.run(click('#next'))
  await page.see(text('h1'), 'PRODUCT_PAGE 2')
  await page.run(click('#swap'))
  await page.see(text('h1'), 'PRODUCT_PAGE 100')
  await page.run(click('#back'))
  await page.see(text('h1'), 'PRODUCT_PAGE 1')
})

test('focusing a link loads its page code without leaving', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynReact home')
  const before = page.requests.length
  await page.run(`document.querySelector('#deep').focus({ preventScroll: true })`)
  assert.ok(await until(() => page.requests.length > before, 5000))
  await page.see('location.pathname', '/')
})

test('Tailwind and CSS Modules style pages, each page loading its own', async () => {
  const style = (property: string) => `getComputedStyle(document.querySelector('h1')).${property}`
  const page = await visit('/')
  await page.see(style('fontSize'), '30px')
  const sheets = 'document.styleSheets.length'
  assert.equal(await page.run(sheets), 1)
  await page.run(click('a[href="/products/7"]'))
  await page.see(style('color'), 'rgb(200, 0, 100)')
  assert.equal(await page.run(sheets), 2)
})

test('a reload keeps the scroll position', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run('window.marker = 1; scrollTo(0, 900); location.reload()')
  await page.see('window.marker === undefined && scrollY', 900)
})

test('a URL with a hash opens at its anchor', async () => {
  const page = await visit('/#deep')
  await page.see(text('h1'), 'SynReact home')
  await page.see('scrollY > 1000', true)
})

test('meta sets the title and description, and navigating away resets them', async () => {
  const description = `document.querySelector('meta[name="description"]')?.content ?? null`
  const page = await visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run(click('a[href="/products/7"]'))
  await page.see('document.title', 'Product 7')
  await page.see(description, 'Product number 7')
  await page.run(click('#next'))
  await page.see('document.title', 'Product 8')
  assert.equal(await page.run(`document.querySelectorAll('meta[name="description"]').length`), 1)
  await page.run(click('a[href="/"]'))
  await page.see('document.title', '')
  await page.see(description, null)
})

test('a layout with a load is drawn with its data while a page loads, and around an error', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run(click('a[href="/shelf"]'))
  await page.see(text('#shelf-loading'), 'Loading shelf')
  await page.see(text('h1'), 'Shelf ROOT')
  await page.see(text('#shelf'), 'SHELF_LAYOUT')
  // Both pages are in the same layout: it keeps its data while the next page loads.
  await page.run(click('a[href="/shelf/next"]'))
  await page.see(text('#shelf'), 'SHELF_LAYOUT')
  await page.see(text('#shelf-loading'), 'Loading shelf')
  await page.see(text('h1'), 'Shelf NEXT')
  await page.run(click('a[href="/shelf/broken"]'))
  await page.see(text('h1'), 'Failed: SHELF_BROKEN')
  await page.see(text('#shelf'), 'SHELF_LAYOUT')
  assert.deepEqual(page.errors, [])
})

test('code that sets the address itself moves the hooks, without running the load', async () => {
  const page = await visit('/address')
  await page.see(text('#room'), 'Room none')
  await page.run(click('#replace'))
  await page.see(text('#room'), 'Room 2')
  await page.run(click('#push'))
  await page.see(text('#room'), 'Room 3')
  await page.see('location.search', '?room=3')
  assert.equal(await page.run('window.addressLoads'), 1)
  // Back goes to the entry before the push, which the router shows again.
  await page.run('history.back()')
  await page.see(text('#room'), 'Room 2')
  assert.deepEqual(page.errors, [])
})

test('an address set by code reaches the hooks, and renders nothing else', async () => {
  const page = await visit('/still')
  await page.see(text('#filter'), 'Filter none')
  await page.run('window.renders = {}')
  await page.run('history.replaceState(null, "", "?q=tea")')
  await page.see(text('#filter'), 'Filter tea')
  assert.equal(await page.run('JSON.stringify(window.renders)'), '{}')
  assert.deepEqual(page.errors, [])
})

test('a page keeps its state when code sets another path', async () => {
  const page = await visit('/still')
  await page.run(click('#clicks'))
  await page.see(text('#clicks'), 'Clicks 1')
  await page.run('history.pushState(null, "", "/still/open")')
  await page.see(text('#path'), '/still/open')
  await page.see(text('#clicks'), 'Clicks 1')
})
