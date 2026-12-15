import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { startChrome, until } from '../helpers/chrome.ts'
import { serveAll } from '../helpers/serve.ts'

const project = path.resolve(import.meta.dirname, '../../test/fixture')
let out: string
let server: Awaited<ReturnType<typeof serveAll>>
let chrome: Awaited<ReturnType<typeof startChrome>>

before(async () => {
  out = await buildSite(project, { static: true })
  server = await serveAll(out)
  chrome = await startChrome()
})
after(async () => {
  await chrome?.close()
  server?.close()
})

const text = (selector: string) => `document.querySelector('${selector}')?.textContent`
const click = (selector: string) => `document.querySelector('${selector}').click()`

async function visit(url: string) {
  const page = await chrome.open(server.origin + url)
  const see = async (expression: string, wanted: unknown) => {
    await until(async () => (await page.run(expression)) === wanted, 5000)
    assert.equal(await page.run(expression), wanted)
  }
  return { ...page, see }
}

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
  await page.see(text('h1'), 'SynJS home')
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
  await page.see(text('h1'), 'SynJS home')
  // Runs after React's handler, records its choice, then stops the browser.
  await page.run('addEventListener("click", (e) => { window.taken = e.defaultPrevented; e.preventDefault() })')
  const press = (selector: string, keys: string) =>
    `document.querySelector('${selector}').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ${keys} })), window.taken`
  assert.equal(await page.run(press('a[href="/products/7"]', 'ctrlKey: true')), false)
  assert.equal(await page.run(press('a[href="https://example.com/"]', '')), false)
  assert.equal(await page.run(press('a[href="/products/7"]', '')), true)
})

test('back restores the scroll position, a new page starts at the top', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynJS home')
  await page.run('scrollTo(0, 900)')
  await page.run(click('#deep'))
  await page.see(text('h1'), 'PRODUCT_PAGE 8')
  await page.see('scrollY', 0)
  await page.run('history.back()')
  await page.see(text('h1'), 'SynJS home')
  await page.see('scrollY', 900)
  await page.run('history.forward()')
  await page.see(text('h1'), 'PRODUCT_PAGE 8')
  await page.see('scrollY', 0)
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
  await page.see(text('h1'), 'SynJS home')
  const before = page.requests.length
  await page.run(`document.querySelector('#deep').focus({ preventScroll: true })`)
  assert.ok(await until(() => page.requests.length > before, 5000))
  await page.see('location.pathname', '/')
})
