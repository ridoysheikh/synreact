import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { startDev } from '../../src/dev.ts'
import { plain } from '../../src/devtools/terminal.ts'
import { sleep, startChrome, until } from '../helpers/chrome.ts'
import { hydrated, project } from '../helpers/site.ts'

const file = (name: string) => path.join(project, name)
const home = file('app/page.tsx')
const original = fs.readFileSync(home, 'utf8')
const trouble = file('app/trouble/page.tsx')
const crash = file('app/trouble/crash/page.tsx')
const edit = (f: string, from: string, to: string) => fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(from, to))

const troublePage = `function boom() {
  throw new TypeError('Click failed')
}
export default function Trouble() {
  return (
    <>
      <button id="throw" onClick={boom}>throw</button>
      <button id="error" onClick={() => console.error('Bad %s', 'thing')}>error</button>
      <button id="warn" onClick={() => console.warn('Careful')}>warn</button>
      <button id="log" onClick={() => console.log('QUIET')}>log</button>
    </>
  )
}
`
const crashPage = `import { useState } from 'react'

export default function Crash() {
  const [on, set] = useState(false)
  if (on) throw new Error('Render failed')
  return <button id="crash" onClick={() => set(true)}>crash</button>
}
`

let dev: Awaited<ReturnType<typeof startDev>>
let chrome: Awaited<ReturnType<typeof startChrome>>
let origin: string
// What dev prints.
const printed: string[] = []
const terminal = () => plain(printed.join('\n'))
const originals = { log: console.log, warn: console.warn, error: console.error }
const opened = path.join(os.tmpdir(), `synreact-opened-${process.pid}`)

before(async () => {
  fs.rmSync(file('.synreact/dev'), { recursive: true, force: true })
  fs.mkdirSync(path.dirname(crash), { recursive: true })
  fs.writeFileSync(trouble, troublePage)
  fs.writeFileSync(crash, crashPage)
  // Stands in for the editor, and writes down what it is asked to open.
  fs.writeFileSync(`${opened}.sh`, `#!/bin/sh\necho "$@" > ${opened}\n`, { mode: 0o755 })
  process.env.LAUNCH_EDITOR = `${opened}.sh`
  for (const name of ['log', 'warn', 'error'] as const) console[name] = (...args: unknown[]) => void printed.push(args.map(String).join(' '))
  dev = await startDev(project)
  origin = `http://localhost:${dev.port}`
  chrome = await startChrome()
})
after(async () => {
  Object.assign(console, originals)
  fs.writeFileSync(home, original)
  fs.rmSync(path.dirname(trouble), { recursive: true, force: true })
  for (const name of [opened, `${opened}.sh`]) fs.rmSync(name, { force: true })
  await chrome?.close()
  await dev?.close()
})

// `root` is the dev tools' own document.
const inside = (expression: string) => `(() => { const root = document.getElementById('synreact-devtools')?.shadowRoot; return ${expression} })()`
const overlay = inside(`root?.querySelector('.overlay')?.hidden === false ? root.querySelector('.dialog').textContent : ''`)
const press = (key: string) => `document.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}' }))`

async function visit(url: string) {
  const page = await chrome.open(origin + url)
  await until(async () => Boolean(await page.run(hydrated)) && Boolean(await page.run(inside(`root?.querySelector('.badge')`))), 20000)
  const see = async (expression: string, wanted: unknown) => {
    await until(async () => (await page.run(expression)) === wanted, 20000)
    assert.equal(await page.run(expression), wanted)
  }
  const reads = async (expression: string, wanted: RegExp) => {
    await until(async () => wanted.test(String(await page.run(expression))), 20000)
    assert.match(String(await page.run(expression)), wanted)
  }
  const click = (selector: string) => page.run(inside(`root.querySelector('${selector}').click()`))
  const reload = async () => {
    await page.run('window.marker = 1; location.reload()')
    await see(`window.marker === undefined && ${inside(`Boolean(root?.querySelector('.badge')?.dataset.corner)`)}`, true)
  }
  return { ...page, see, reads, click, reload }
}

async function prints(wanted: RegExp) {
  await until(() => wanted.test(terminal()), 10000)
  assert.match(terminal(), wanted)
}

test('the badge can be dragged to another corner, and stays there after a reload', async () => {
  const page = await visit('/')
  const corner = inside(`root?.querySelector('.badge')?.dataset.corner`)
  await page.see(corner, 'bottom-left')
  const centre = async () =>
    JSON.parse(String(await page.run(inside(`(() => { const b = root.querySelector('.badge').getBoundingClientRect(); return JSON.stringify([b.x + b.width / 2, b.y + b.height / 2]) })()`))))
  const [width] = JSON.parse(String(await page.run('JSON.stringify([innerWidth, innerHeight])')))
  await page.drag(await centre(), [width - 80, 60])
  await page.see(corner, 'top-right')
  // Letting go is not a click on it.
  await page.see(inside(`root.querySelector('.panel') === null`), true)
  const [x, y] = await centre()
  assert.ok(x > width - 60 && y < 60, `${x} ${y}`)
  await page.reload()
  await page.see(corner, 'top-right')
  // A small move is a click.
  await page.drag([x, y], [x + 2, y + 1])
  await page.see(inside(`root.querySelector('.panel.menu') !== null`), true)
  await page.run(press('Escape'))
  await page.see(inside(`root.querySelector('.panel') === null`), true)
})

test('the menu leads to the page on screen and to the preferences', async () => {
  const page = await visit('/')
  await page.click('.mark')
  await page.reads(inside(`root.querySelector('.menu').textContent`), /Route.*Bundler.*Turbopack/)
  await page.run(inside(`[...root.querySelectorAll('.menu button')].find((b) => b.textContent.startsWith('Route Info')).click()`))
  await page.see(inside(`root.querySelector('.row').textContent`), 'Route/')
  await page.click('.close')
  await page.click('.mark')
  await page.run(inside(`[...root.querySelectorAll('.menu button')].at(-1).click()`))
  await page.run(inside(`(() => { const s = root.querySelector('select'); s.value = 'dark'; s.dispatchEvent(new Event('change')) })()`))
  await page.see(inside(`root.querySelector('.root').dataset.theme`), 'dark')
  await page.click('.switch')
  const hidden = inside(`root?.querySelector('.badge')?.hidden`)
  await page.see(hidden, true)
  await page.reload()
  await page.see(hidden, true)
  // An issue shows it again.
  await page.run(`setTimeout(() => { throw new Error('FROM_PAGE') })`)
  await page.see(hidden, false)
})

test('errors of the page are counted, and shown with their source when asked for', async () => {
  const page = await visit('/trouble')
  const issues = inside(`root.querySelector('.issues').hidden ? '' : root.querySelector('.issues').textContent`)
  await page.see(issues, '')
  for (const id of ['error', 'error', 'throw']) await page.run(`document.querySelector('#${id}').click()`)
  await page.see(issues, '2 Issues')
  await page.see(overlay, '')
  await page.click('.issues')
  await page.reads(overlay, /1\/2.*Console Error.*Bad thing.*app\/trouble\/page\.tsx \(8:49\) @ onClick/s)
  await page.click('[aria-label="Next issue"]')
  await page.reads(overlay, /2\/2.*Runtime TypeError.*Click failed.*app\/trouble\/page\.tsx \(2:9\) @ boom.*Call Stack.*ignore-listed/s)
  await page.see(inside(`root.querySelector('.code .bad').textContent.includes("throw new TypeError")`), true)
  await page.click('.edit')
  await until(() => fs.existsSync(opened) && fs.readFileSync(opened, 'utf8').includes('\n'))
  assert.match(fs.readFileSync(opened, 'utf8'), /app\/trouble\/page\.tsx/)
  await page.run(press('Escape'))
  await page.see(overlay, '')
  await page.click('.fold')
  await page.see(inside(`root.querySelector('.count').hidden ? '' : root.querySelector('.count').textContent`), '2')
})

test('the terminal gets errors and warnings, with where they are in the source', async () => {
  const page = await visit('/trouble')
  printed.length = 0
  for (const id of ['log', 'warn', 'error', 'throw']) await page.run(`document.querySelector('#${id}').click()`)
  await prints(/\[browser\] Uncaught TypeError: Click failed\n    at boom \(app\/trouble\/page\.tsx:2:9\)[^]*> 2 \|   throw new TypeError/)
  await prints(/\[browser\] Careful \(app\/trouble\/page\.tsx:9:48\)/)
  await prints(/\[browser\] Bad thing \(app\/trouble\/page\.tsx:8:49\)/)
  assert.doesNotMatch(terminal(), /QUIET/)
  await fetch(`${origin}/trouble`)
  await prints(/GET \/trouble 200 in \d+ms \(compile: \d+ms, render: \d+ms\)/)
})

test('an error is found in the source after edits too, and those from before an edit go', async () => {
  const page = await visit('/trouble')
  await page.run(`document.querySelector('#throw').click()`)
  const issues = inside(`root.querySelector('.issues').hidden ? '' : root.querySelector('.issues').textContent`)
  await page.see(issues, '1 Issue')
  edit(trouble, 'function boom() {', '\n\n\nfunction boom() {')
  await page.see(issues, '')
  printed.length = 0
  await page.run(`document.querySelector('#throw').click()`)
  await prints(/at boom \(app\/trouble\/page\.tsx:5:9\)/)
  await page.see(issues, '1 Issue')
  // Another page being compiled for the first time mends nothing.
  await fetch(`${origin}/seo`)
  await sleep(1000)
  await page.see(issues, '1 Issue')
})

test('an error that no page of the app shows opens the overlay, and the page is back once it is fixed', async () => {
  const errorPage = file('app/error.tsx')
  const shown = fs.readFileSync(errorPage, 'utf8')
  fs.rmSync(errorPage)
  try {
    await sleep(1000)
    const page = await visit('/trouble/crash')
    await page.run(`document.querySelector('#crash').click()`)
    await page.reads(overlay, /1\/1.*Runtime Error.*Render failed.*app\/trouble\/crash\/page\.tsx \(5:17\) @ Crash/s)
    edit(crash, `if (on) throw new Error('Render failed')`, `if (on) return <p id="mended">mended</p>`)
    await page.see(overlay, '')
    await page.see(`Boolean(document.querySelector('#mended, #crash'))`, true)
  } finally {
    fs.writeFileSync(errorPage, shown)
  }
})

test('a mistake in a page shows over it with its place, and goes when fixed', async () => {
  const page = await visit('/')
  await page.see(overlay, '')
  printed.length = 0
  edit(home, 'export default', 'const broken = {\nexport default')
  await page.reads(overlay, /Build Error.*Unexpected token.*app\/page\.tsx \(\d+:\d+\).*Open in Editor/s)
  // Said once, and without the bundler's own stack.
  await prints(/⨯ \S*app\/page\.tsx:\d+:\d+\n/)
  await sleep(500)
  assert.equal(terminal().match(/Unexpected token/g)?.length, 1, terminal())
  assert.doesNotMatch(terminal(), /at processIssues/)
  // A page opened while the mistake is there shows it too.
  const later = await chrome.open(`${origin}/data`)
  await until(async () => /page\.tsx/.test(String(await later.run(overlay))), 20000)
  // Escape puts it away, although the mistake is still there.
  await later.run(press('Escape'))
  assert.equal(await later.run(overlay), '')
  assert.match(String(await page.run(overlay)), /Unexpected token/)
  edit(home, 'const broken = {\nexport default', 'export default')
  await page.see(overlay, '')
  await until(async () => (await later.run(overlay)) === '', 20000)
})

test('the badge says so while a slow build runs, also when hidden, and stops when it ends', async () => {
  const page = await visit('/')
  await page.run('sessionStorage.setItem("synreact:devtools-hidden", "1")')
  await page.reload()
  const status = inside(`root.querySelector('.status').hidden`)
  await page.see(status, true)
  // Counted as it appears, since a build may end between two looks at the page.
  await page.run(inside(`(() => {
    window.notices = 0
    new MutationObserver((changes) => changes.forEach(({ target }) => target.hidden || window.notices++))
      .observe(root.querySelector('.status'), { attributes: true, attributeFilter: ['hidden'] })
  })()`))
  const heavy = file('app/heavy.ts')
  fs.writeFileSync(heavy, Array.from({ length: 40000 }, (_, i) => `export const value${i} = (a: number) => ({ a, b: [a + ${i}, 'x${i}'] })`).join('\n'))
  try {
    edit(home, 'SynReact home', 'Heavy home')
    edit(home, 'export default', "import * as heavy from './heavy'\n;(globalThis as any).heavy = Object.keys(heavy).length\nexport default")
    await page.see('window.heavy', 40000)
    await page.see('window.notices > 0', true)
    await page.see(status, true)
  } finally {
    fs.writeFileSync(home, original)
    fs.rmSync(heavy)
  }
})

test('an error that keeps coming leaves the one being read as it is', async () => {
  const page = await visit('/trouble')
  // From one place, as each has the same stack.
  await page.run(`window.hit = () => void setTimeout(() => document.querySelector('#error').click()); hit()`)
  await page.see(inside(`root.querySelector('.issues').hidden`), false)
  await page.click('.issues')
  await page.reads(overlay, /@ onClick/)
  await page.run(inside(`window.box = root.querySelector('.box')`))
  await page.run(`for (let i = 0; i < 500; i++) hit()`)
  await sleep(300)
  await page.see(inside(`window.box === root.querySelector('.box')`), true)
  await page.see(inside(`root.querySelector('.issues').textContent`), '1 Issue')
})
