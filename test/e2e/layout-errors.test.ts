import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { startDev } from '../../src/dev.ts'
import { startChrome, until } from '../helpers/chrome.ts'
import { click, hydrated, openSite, text, type Site } from '../helpers/site.ts'

// Each layout throws while `window.broken` is its name.
const layout = (name: string) => `import { useState, type ReactNode } from 'react'
import { Link } from 'synreact'

export default function Layout({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0)
  if (typeof window !== 'undefined' && (window as { broken?: string }).broken === '${name}') throw new Error('${name} broke')
  return (
    <div id="${name}">
      <button className="${name}-count" onClick={() => setCount(count + 1)}>{count}</button>
      <Link href="/">Home</Link> <Link href="/area">Area</Link> <Link href="/area/deep">Deep</Link>
      {children}
    </div>
  )
}
`
const errorPage = (name: string) => `import type { ErrorProps } from 'synreact'

export default ({ error, retry }: ErrorProps) => <p id="error"><b>${name}: {error.message}</b> <button id="retry" onClick={retry}>Retry</button></p>
`
const page = (name: string) => `export const render = 'browser'

export default () => <h1>${name}</h1>
`
const files = {
  'layout.tsx': layout('root'), 'error.tsx': errorPage('ROOT'), 'page.tsx': page('home'),
  'area/layout.tsx': layout('area'), 'area/error.tsx': errorPage('AREA'), 'area/page.tsx': page('area'),
  'area/deep/layout.tsx': layout('deep'), 'area/deep/page.tsx': page('deep'),
}

let dir: string
let site: Site
before(async () => {
  // In the repo, for the node_modules above it.
  const home = path.resolve(import.meta.dirname, '../../.synreact')
  fs.mkdirSync(home, { recursive: true })
  dir = fs.mkdtempSync(path.join(home, 'site-'))
  for (const [name, source] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, 'app', name)), { recursive: true })
    fs.writeFileSync(path.join(dir, 'app', name), source)
  }
  site = await openSite(await buildSite(dir, { static: true }))
})
after(async () => {
  await site?.close()
  fs.rmSync(dir, { recursive: true, force: true })
})

const error = text('#error b')
const has = (selector: string) => `Boolean(document.querySelector('${selector}'))`

test('a layout that throws shows the error page above it, inside the layouts further out', async () => {
  const page = await site.visit('/')
  await page.run(click('.root-count'))
  await page.run(`window.broken = 'area'`)
  await page.run(click('a[href="/area"]'))
  await page.see(error, 'ROOT: area broke')
  await page.see(text('.root-count'), '1')

  await page.run(`window.broken = 'deep'`)
  await page.run(click('a[href="/area/deep"]'))
  await page.see(error, 'AREA: deep broke')
  await page.see(has('#root #area #error'), true)
})

test('trying again and leaving both bring the page back', async () => {
  const page = await site.visit('/')
  await page.run(`window.broken = 'area'`)
  await page.run(click('a[href="/area"]'))
  await page.see(error, 'ROOT: area broke')
  await page.run(click('#retry'))
  await page.see(error, 'ROOT: area broke')
  await page.run(click('a[href="/"]'))
  await page.see(text('h1'), 'home')
  await page.see(has('#error'), false)
  await page.run(click('a[href="/area"]'))
  await page.see(error, 'ROOT: area broke')
  await page.run('window.broken = undefined')
  await page.run(click('#retry'))
  await page.see(text('h1'), 'area')
})

test('the root layout has the root error page, drawn without it', async () => {
  for (const url of ['/', '/no-such-page']) {
    const page = await site.visit(url)
    await page.run(`window.broken = 'root'`)
    await page.run(click('a[href="/area"]'))
    await page.see(error, 'ROOT: root broke')
    await page.see(has('#root #root'), false)
    await page.run('window.broken = undefined')
    await page.run(click('#retry'))
    await page.see(text('h1'), 'area')
  }
})

test('dev builds the error pages of the layouts with the page, and is back once the layout is fixed', async () => {
  // Rendered by the server, which fails first.
  fs.writeFileSync(path.join(dir, 'app/area/page.tsx'), 'export default () => <h1>area</h1>\n')
  const file = path.join(dir, 'app/area/layout.tsx')
  const works = fs.readFileSync(file, 'utf8')
  const dev = await startDev(dir)
  const chrome = await startChrome()
  try {
    fs.writeFileSync(file, works.replace('  return (', "  if (count === 0) throw new Error('always')\n  return ("))
    const origin = `http://localhost:${dev.port}`
    await until(async () => (await fetch(`${origin}/area`)).status === 500)
    const page = await chrome.open(`${origin}/area`)
    const see = async (expression: string, wanted: unknown) => {
      await until(async () => (await page.run(expression)) === wanted)
      assert.equal(await page.run(expression), wanted)
    }
    await see(error, 'ROOT: always')
    await see(hydrated, true)
    fs.writeFileSync(file, works)
    await see(text('h1'), 'area')
  } finally {
    await chrome.close()
    await dev.close()
  }
})
