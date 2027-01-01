import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { sleep, startChrome, until } from '../helpers/chrome.ts'
import { memory } from '../helpers/pss.ts'
import { appDir, footprintDir, routes, sections, type Name, type Size } from './apps.ts'

export type Figures = Record<string, number>
type Chrome = Awaited<ReturnType<typeof startChrome>>
type Page = Awaited<ReturnType<Chrome['open']>>

const env = { PATH: process.env.PATH, HOME: process.env.HOME, NEXT_TELEMETRY_DISABLED: '1' }

// A command in a process group of its own, with its memory watched.
function start(dir: string, args: string[], extra: Record<string, string> = {}) {
  const from = performance.now()
  const child = spawn(process.execPath, args, { cwd: dir, detached: true, env: { ...env, ...extra } })
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (output = (output + d).slice(-20000)))
  let peak = 0
  const now = () => memory(child.pid!)
  const sampler = setInterval(() => (peak = Math.max(peak, now())), 50)
  const exited = new Promise<number | null>((resolve) => child.once('exit', (code) => resolve(code)))
  const stop = async () => {
    clearInterval(sampler)
    if (child.exitCode !== null || child.signalCode !== null) return
    process.kill(-child.pid!, 'SIGTERM')
    const killer = setTimeout(() => process.kill(-child.pid!, 'SIGKILL'), 5000)
    await exited
    clearTimeout(killer)
  }
  return { exited, stop, now, peak: () => Math.max(peak, now()), output: () => output, since: () => performance.now() - from, alive: () => child.exitCode === null }
}

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = net.createServer().listen(0, () => {
      const { port } = server.address() as net.AddressInfo
      server.close(() => resolve(port))
    })
  })

const cli = (name: Name, dir: string) => path.join(dir, 'node_modules', name === 'next' ? 'next/dist/bin/next' : 'synreact/cli.js')

const clean = (dir: string) => {
  for (const made of ['.next', '.synreact', '.turbopack', 'dist', 'deploy', 'next-env.d.ts', 'tsconfig.json'])
    fs.rmSync(path.join(dir, made), { recursive: true, force: true })
}

// Blocks on disk of all the files, and of those `only` takes.
function size(dir: string, only: (file: string) => boolean = () => true): number {
  let bytes = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    const file = path.join(entry.parentPath, entry.name)
    if (entry.isFile() && only(file)) bytes += fs.statSync(file).blocks * 512
  }
  return bytes
}

const MB = 1024 * 1024
const isSharp = (file: string) => /node_modules\/(sharp|@img)\//.test(file)

export function footprint(name: Name): Figures {
  const dir = path.join(footprintDir(name), 'node_modules')
  const packages = fs
    .readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => /(^|node_modules\/)(@[^/]+\/)?[^/@.][^/]*\/package\.json$/.test(f)).length
  return { installMB: size(dir) / MB, installSharpMB: size(dir, isSharp) / MB, packages }
}

export async function build(name: Name, which: Size, command = 'build'): Promise<Figures> {
  const dir = appDir(name, which)
  clean(dir)
  const run = start(dir, [cli(name, dir), command])
  const code = await run.exited
  const seconds = run.since() / 1000
  await run.stop()
  assert.equal(code, 0, run.output())
  return { seconds, peakMB: run.peak() }
}

// A build with every static page rendered. Next's `build` does that, SynReact's `export`.
export async function rendered(name: Name, done: Figures): Promise<Figures> {
  const figures = name === 'next' ? done : await build(name, 'large', 'export')
  const page = name === 'next' ? `.next/server/app/s/${sections}.html` : `dist/static/s/${sections}.html`
  assert.ok(fs.readFileSync(path.join(appDir(name, 'large'), page), 'utf8').includes(`Section ${sections}`), `${name} rendered no page`)
  return figures
}

// The folder a server is started from, made from a finished build.
export function deploy(name: Name, which: Size) {
  const dir = appDir(name, which)
  if (name === 'synreact') return path.join(dir, 'dist/server')
  const out = path.join(dir, 'deploy')
  fs.rmSync(out, { recursive: true, force: true })
  fs.cpSync(path.join(dir, '.next/standalone'), out, { recursive: true, verbatimSymlinks: true })
  fs.cpSync(path.join(dir, '.next/static'), path.join(out, '.next/static'), { recursive: true })
  return out
}

export function output(name: Name): Figures {
  const out = deploy(name, 'small')
  return { outputMB: size(out) / MB, outputOwnMB: size(out, (f) => !isSharp(f)) / MB }
}

const entry = (name: Name) => (name === 'next' ? 'server.js' : 'index.js')

export async function serve(name: Name, which: Size = 'small') {
  const port = await freePort()
  const run = start(deploy(name, which), [entry(name)], { NODE_ENV: 'production', PORT: String(port), HOST: '127.0.0.1', HOSTNAME: '127.0.0.1' })
  const origin = `http://127.0.0.1:${port}`
  const answers = async () => {
    try {
      const response = await fetch(`${origin}/products/7`)
      await response.arrayBuffer()
      return response.status === 200
    } catch {
      return false
    }
  }
  while (!(await answers())) {
    assert.ok(run.alive() && run.since() < 60000, run.output())
    await sleep(5)
  }
  return { ...run, origin, readyMs: run.since() }
}

export async function server(name: Name): Promise<Figures> {
  const run = await serve(name)
  try {
    await sleep(5000)
    const idleMB = run.now()
    const rounds = 10
    const atOnce = 200
    // Requests a second. Every answer must be the page asked for.
    const load = async (pages: [string, string][]) => {
      const from = performance.now()
      const request = async (i: number) => {
        const [url, heading] = pages[i % pages.length]!
        const response = await fetch(run.origin + url)
        const body = await response.text()
        assert.ok(response.status === 200 && body.includes(heading), `${name} ${url}: ${response.status}`)
      }
      for (let round = 0; round < rounds; round++) await Promise.all(Array.from({ length: atOnce }, (_, i) => request(i)))
      return (rounds * atOnce) / ((performance.now() - from) / 1000)
    }
    const all = routes('small')
    const staticPerSecond = await load(all.filter(([url]) => url !== '/products/7'))
    const dynamicPerSecond = await load(all.filter(([url]) => url === '/products/7'))
    await sleep(10000)
    return { readyMs: run.readyMs, idleMB, afterMB: run.now(), peakMB: run.peak(), staticPerSecond, dynamicPerSecond }
  } finally {
    await run.stop()
  }
}

// Polls often, as it also times what is shown.
async function shows(page: Page, expression: string, wanted: string, ms = 120000) {
  for (const from = performance.now(); performance.now() - from < ms; await sleep(10))
    if ((await page.run(expression)) === wanted) return
  assert.fail(`${wanted} was not shown, but ${await page.run(expression)}`)
}

const heading = `document.querySelector('main h1')?.textContent`

export async function dev(name: Name): Promise<Figures> {
  const dir = appDir(name, 'large')
  clean(dir)
  const port = await freePort()
  const home = path.join(dir, 'app/page.tsx')
  const original = fs.readFileSync(home, 'utf8')
  const run = start(dir, [cli(name, dir), 'dev', '--port', String(port)])
  let chrome: Chrome | undefined
  try {
    const ready = name === 'next' ? /Ready in/ : /http:\/\/localhost:\d+/
    while (!ready.test(run.output())) {
      assert.ok(run.alive() && run.since() < 60000, run.output())
      await sleep(5)
    }
    const readyMs = run.since()
    await sleep(5000)
    const idleMB = run.now()

    const origin = `http://localhost:${port}`
    chrome = await startChrome()
    const from = performance.now()
    const tab = await chrome.open(`${origin}/`, { whole: false })
    await shows(tab, heading, 'Shop home')
    const firstPageMs = performance.now() - from
    await sleep(3000)
    const firstPageMB = run.now()
    // One at a time, so that the peak is not a matter of how many open at once.
    for (const [url, wanted] of routes('large').slice(1)) {
      const other = await chrome.open(origin + url, { whole: false })
      await shows(other, heading, wanted)
      await other.close()
    }
    await sleep(5000)
    const visitedMB = run.now()

    // Edits before the page is taken over would reload it instead.
    await until(async () => {
      await tab.run(`document.querySelector('main button').click()`)
      return (await tab.run(`document.querySelector('main button').textContent`)) !== 'Added 0'
    }, 30000)
    const times: number[] = []
    for (let i = 1; i <= 100; i++) {
      const edited = performance.now()
      fs.writeFileSync(home, original.replace('Shop home', `Shop edit ${i}`))
      await shows(tab, heading, `Shop edit ${i}`, 30000)
      times.push(performance.now() - edited)
    }
    await sleep(10000)
    times.sort((a, b) => a - b)
    return { readyMs, idleMB, firstPageMs, firstPageMB, visitedMB, afterEditsMB: run.now(), peakMB: run.peak(), editMs: times[50]! }
  } finally {
    fs.writeFileSync(home, original)
    await chrome?.close()
    await run.stop()
  }
}

// What Chrome takes for a cold load of each page, and holds while moving about.
export async function browser(name: Name): Promise<Figures> {
  const run = await serve(name)
  const chrome = await startChrome()
  const figures: Figures = {}
  try {
    for (const [key, url] of [['home', '/'], ['list', '/products'], ['product', '/products/7']] as const) {
      const page = await chrome.open(run.origin + url, { cache: false })
      // For what is fetched ahead once the page is idle.
      await sleep(3000)
      const all = [...page.received.values()]
      const scripts = all.filter((r) => new URL(r.url).pathname.endsWith('.js'))
      const sum = (list: typeof all, field: 'bytes' | 'size') => list.reduce((n, r) => n + r[field], 0) / 1024
      assert.ok(sum(scripts, 'bytes') > 0, `${name} ${url} took no script`)
      assert.deepEqual(page.errors, [], `${name} ${url}`)
      figures[`${key}JsKB`] = sum(scripts, 'bytes')
      figures[`${key}JsUnpackedKB`] = sum(scripts, 'size')
      figures[`${key}TotalKB`] = sum(all, 'bytes')
      figures[`${key}Requests`] = all.length
      figures[`${key}HeapMB`] = (await page.heap()) / MB
      await page.close()
    }

    const page = await chrome.open(run.origin + '/')
    await page.run('window.stayed = true')
    const go = async (link: string, wanted: string) => {
      await page.run(`document.querySelector('a[href="${link}"]').click()`)
      await shows(page, heading, wanted, 10000)
    }
    await sleep(2000)
    for (let i = 1; i <= 10; i++) {
      await go('/products', 'Products')
      await go(`/products/${i}`, `Product ${i}`)
      await go('/about', 'About')
      await go('/', 'Shop home')
    }
    assert.equal(await page.run('window.stayed'), true, `${name} loaded the site again`)
    figures.movedHeapMB = (await page.heap()) / MB
    return figures
  } finally {
    await chrome.close()
    await run.stop()
  }
}

// What each route shows, and that its button answers.
export async function shown(name: Name) {
  const run = await serve(name, 'large')
  const chrome = await startChrome()
  try {
    const seen: Record<string, string> = {}
    for (const [url, wanted] of routes('large')) {
      const page = await chrome.open(run.origin + url)
      await shows(page, heading, wanted, 10000)
      seen[url] = `${await page.run('document.title')}\n${await page.run('document.body.innerText')}`
      if (await page.run(`Boolean(document.querySelector('main button'))`)) {
        const clicked = await until(async () => {
          await page.run(`document.querySelector('main button').click()`)
          return (await page.run(`document.querySelector('main button').textContent`)) !== 'Added 0'
        }, 10000)
        assert.ok(clicked, `${name} ${url} did not become usable`)
      }
      await page.close()
    }
    return seen
  } finally {
    await chrome.close()
    await run.stop()
  }
}
