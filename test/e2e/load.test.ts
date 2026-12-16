import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { sleep } from '../helpers/chrome.ts'
import { openSite, project, text, click, type Site } from '../helpers/site.ts'

let out: string
let site: Site
before(async () => {
  out = await buildSite(project, { static: true })
  site = await openSite(out)
})
after(() => site?.close())

test('shows loading inside the layouts until load resolves', async () => {
  const page = await site.visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run(click('#count'))
  await page.run(click('a[href="/slow"]'))
  await page.see(text('h1'), 'Loading slow')
  await page.see(text('#count'), 'Layout count 1')
  await page.see(text('h1'), 'Slow: slow data')
})

test('a newer navigation aborts a slow load and keeps its own page', async () => {
  const page = await site.visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run(click('a[href="/slow"]'))
  await page.see(text('h1'), 'Loading slow')
  await page.run(click('a[href="/products/7"]'))
  await page.see(text('h1'), 'PRODUCT_PAGE 7')
  await sleep(1200)
  await page.see(text('h1'), 'PRODUCT_PAGE 7')
  await page.see('window.slowAborted', true)
})

test('load gets a fetch that uses the configured API base', async () => {
  const page = await site.visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run('window.fetch = async (url) => new Response(JSON.stringify(String(url)))')
  await page.run(click('a[href="/data"]'))
  await page.see(text('h1'), 'Data: https://api.example.test/items')
})

test('a failed load shows error.tsx, and retry or navigation recovers', async () => {
  const page = await site.visit('/')
  await page.see(text('h1'), 'SynReact home')
  await page.run(click('a[href="/broken"]'))
  await page.see(text('h1'), 'Failed: boom')
  await page.run(click('#retry'))
  await page.see(text('h1'), 'Recovered')
  await page.run(click('a[href="/"]'))
  await page.see(text('h1'), 'SynReact home')
})

test('notFound() and unknown URLs show not-found.tsx inside the root layout', async () => {
  for (const url of ['/missing', '/hidden', '/nope', '/products/%']) {
    const page = await site.visit(url)
    await page.see(text('h1'), 'Nothing here')
    await page.see(text('#count'), 'Layout count 0')
  }
})

test('redirect() replaces the history entry', async () => {
  const page = await site.visit('/products/5')
  await page.see(text('h1'), 'PRODUCT_PAGE 5')
  await page.run(click('a[href="/old"]'))
  await page.see(text('h1'), 'SynReact home')
  await page.run('history.back()')
  await page.see(text('h1'), 'PRODUCT_PAGE 5')
})

test('a redirect loop ends in the error page', async () => {
  const page = await site.visit('/loop')
  await page.see(text('h1'), 'Failed: Too many redirects')
})

test('a page whose code is gone reloads once, then shows error.tsx', async () => {
  const assets = path.join(out, '_synreact')
  const chunk = fs.readdirSync(assets).find((f) => fs.readFileSync(path.join(assets, f), 'utf8').includes('PRODUCT_PAGE'))!
  const stale = await openSite(out, (file) => file.endsWith(chunk))
  try {
    const page = await stale.visit('/')
    await page.see(text('h1'), 'SynReact home')
    await page.run(click('a[href="/products/7"]'))
    await page.see(text('h1'), 'Failed: Loading this page failed')
    await sleep(1000)
    assert.equal(stale.requests.filter((u) => u === '/products/7').length, 1)
  } finally {
    await stale.close()
  }
})

test('a host that answers a missing script with a page: one reload, then error.tsx', async () => {
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'synreact-stale-'))
  fs.cpSync(out, copy, { recursive: true })
  const assets = path.join(copy, '_synreact')
  fs.readdirSync(assets)
    .filter((f) => f.endsWith('.js') && fs.readFileSync(path.join(assets, f), 'utf8').includes('PRODUCT_PAGE'))
    .forEach((f) => fs.rmSync(path.join(assets, f)))
  const stale = await openSite(copy)
  try {
    const page = await stale.visit('/')
    await page.see(text('h1'), 'SynReact home')
    // A pointer reaches a link before it clicks, so the preload fails first.
    await page.run(`document.querySelector('a[href="/products/7"]').focus()`)
    await sleep(500)
    await page.run(click('a[href="/products/7"]'))
    await page.see(text('h1'), 'Failed: Loading this page failed')
    await sleep(1500)
    assert.equal(stale.requests.filter((u) => u === '/products/7').length, 1)
  } finally {
    await stale.close()
    fs.rmSync(copy, { recursive: true, force: true })
  }
})

test('works when the browser blocks site data', async () => {
  const init = `Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('blocked', 'SecurityError') } })`
  const page = await site.visit('/products/5', { init })
  await page.see(text('h1'), 'PRODUCT_PAGE 5')
  await page.run(click('a[href="/"]'))
  await page.see(text('h1'), 'SynReact home')
  assert.deepEqual(page.errors, [])
})

test('retry renders a page again after it threw while rendering', async () => {
  const page = await site.visit('/flaky')
  await page.see(text('h1'), 'Failed: not yet')
  await page.run(click('#retry'))
  await sleep(300)
  await page.see(text('h1'), 'Failed: not yet')
  await page.run('window.allow = true')
  await page.run(click('#retry'))
  await page.see(text('h1'), 'Flaky page')
})
