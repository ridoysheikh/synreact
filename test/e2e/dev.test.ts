import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { startDev } from '../../src/dev.ts'
import { sleep, startChrome, until } from '../helpers/chrome.ts'
import { click, project, text } from '../helpers/site.ts'

const file = (name: string) => path.join(project, name)
const home = file('app/page.tsx')
const data = file('app/data/page.tsx')
const about = file('app/about/page.tsx')
const originals = [home, data].map((f) => [f, fs.readFileSync(f, 'utf8')] as const)
const edit = (f: string, from: string, to: string) => fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(from, to))

let dev: Awaited<ReturnType<typeof startDev>>
let chrome: Awaited<ReturnType<typeof startChrome>>
let origin: string

before(async () => {
  fs.rmSync(file('.synjs/dev'), { recursive: true, force: true })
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
  const see = async (expression: string, wanted: unknown) => {
    await until(async () => (await page.run(expression)) === wanted, 20000)
    assert.equal(await page.run(expression), wanted)
  }
  return { ...page, see }
}

const compiled = (marker: string) =>
  fs.readdirSync(file('.synjs/dev'), { recursive: true }).map(String)
    .filter((f) => f.endsWith('.js'))
    .some((f) => fs.readFileSync(file(`.synjs/dev/${f}`), 'utf8').includes(marker))

test('a page is compiled only when visited', async () => {
  assert.equal(compiled('PRODUCT_PAGE'), false)
  const page = await visit('/products/3')
  await page.see(text('h1'), 'PRODUCT_PAGE 3')
  assert.equal(compiled('PRODUCT_PAGE'), true)
  assert.deepEqual(page.errors, [])
})

test('a first visit by link compiles then, without a reload, and starts at the top', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynJS home')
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
  await page.see(text('h1'), 'SynJS home')
  await page.run('window.marker = 1')
  await page.run(click('#count'))
  edit(home, 'SynJS home', 'SynJS edited')
  await page.see(text('h1'), 'SynJS edited')
  await page.see(text('#count'), 'Layout count 1')
  await page.see('window.marker', 1)
})

test('editing a page that has load keeps state too', async () => {
  const page = await visit('/')
  await page.see(text('h1'), 'SynJS edited')
  // Stubs the API only, as the page also asks the dev server to compile.
  await page.run('const real = fetch; window.fetch = async (input, init) => String(input).startsWith("/_synjs/") ? real(input, init) : new Response(JSON.stringify("x"))')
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
