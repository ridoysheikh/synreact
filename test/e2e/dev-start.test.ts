import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { startDev } from '../../src/dev.ts'
import { addresses } from '../../src/server.ts'
import { sleep, until } from '../helpers/chrome.ts'
import { project } from '../helpers/site.ts'

const cache = path.join(project, '.turbopack')
const built = path.join(project, '.synreact/dev/_synreact/stats.json')
const engine = () => (process.report.getReport() as unknown as { sharedObjects: string[] }).sharedObjects.some((f) => /pack\.[^/]*\.node$/.test(f))

async function started() {
  const dev = await startDev(project)
  const get = () => fetch(`http://localhost:${dev.port}/`, { signal: AbortSignal.timeout(30000) })
  return { ...dev, get }
}

// First, as an engine that was loaded stays loaded.
test('the engine is not loaded until a page is asked for', async () => {
  fs.rmSync(path.join(project, '.synreact/dev'), { recursive: true, force: true })
  const dev = await started()
  try {
    await sleep(1000)
    assert.deepEqual([engine(), fs.existsSync(built)], [false, false])
    const page = await dev.get()
    assert.equal(page.status, 200)
    assert.match(await page.text(), /SynReact home/)
    assert.equal(engine(), true)
  } finally {
    await dev.close()
  }
})

test('a tab left open from an earlier run reaches the reload socket', async () => {
  const dev = await started()
  const socket = new WebSocket(`ws://localhost:${dev.port}/turbopack-hmr`)
  try {
    const first = await new Promise<string>((resolve, reject) => {
      socket.onmessage = (event) => resolve(String(event.data))
      socket.onerror = () => reject(new Error('no socket'))
      setTimeout(() => reject(new Error('nothing was sent')), 20000)
    })
    assert.match(first, /turbopack-connected/)
  } finally {
    socket.close()
    await dev.close()
  }
})

test('closes when nothing was ever asked of it', { timeout: 10000 }, async () => {
  const dev = await started()
  await dev.close()
})

test('a bundler that cannot start is said in the terminal, answers 500, and is tried again', async (t) => {
  const errors = t.mock.method(console, 'error', () => {})
  fs.rmSync(cache, { recursive: true, force: true })
  // A file where the cache folder belongs.
  fs.writeFileSync(cache, '')
  let dev: Awaited<ReturnType<typeof started>> | undefined
  try {
    dev = await started()
    assert.equal((await dev.get()).status, 500)
    assert.ok(errors.mock.callCount() > 0)
    fs.rmSync(cache)
    assert.equal((await dev.get()).status, 200)
  } finally {
    fs.rmSync(cache, { recursive: true, force: true })
    await dev?.close()
  }
})

test('a change to the config, which is read once, says to start again', async (t) => {
  const said = t.mock.method(console, 'log', () => {})
  const config = path.join(project, 'synreact.config.ts')
  const dev = await started()
  try {
    // Twice, as editors save often.
    for (let i = 0; i < 2; i++) {
      fs.writeFileSync(config, fs.readFileSync(config))
      await sleep(200)
    }
    const lines = said.mock.calls.map((call) => String(call.arguments[0])).filter((line) => line.includes('synreact.config.ts'))
    assert.deepEqual(lines, ['synreact.config.ts changed. Start `synreact dev` again to apply it.'])
  } finally {
    await dev.close()
  }
})

// A write that fails ends the process, so this one takes the whole file with it.
test('a mistake that is already there at the first build does not end dev', async (t) => {
  const errors = t.mock.method(console, 'error', () => {})
  const repo = path.resolve(import.meta.dirname, '../..')
  fs.mkdirSync(path.join(repo, '.synreact'), { recursive: true })
  const dir = fs.mkdtempSync(path.join(repo, '.synreact/mistake-'))
  const page = path.join(dir, 'app/page.tsx')
  fs.mkdirSync(path.dirname(page))
  fs.writeFileSync(page, "import './nope.css'\nexport default function Page() { return <h1>broken</h1> }\n")
  const dev = await startDev(dir)
  const get = async () => (await fetch(`http://localhost:${dev.port}/`, { signal: AbortSignal.timeout(30000) })).text()
  try {
    await get()
    assert.match(errors.mock.calls.map((call) => String(call.arguments[0])).join(), /nope\.css/)
    fs.writeFileSync(page, 'export default function Page() { return <h1>mended</h1> }\n')
    assert.ok(await until(async () => (await get()).includes('mended</h1>'), 20000))
  } finally {
    await dev.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

const networkAddress = Object.values(os.networkInterfaces()).flat().find((a) => a?.family === 'IPv4' && !a.internal)?.address

test('another device on the network can open it', { skip: !networkAddress }, async () => {
  const dev = await started()
  try {
    const page = await fetch(`http://${networkAddress}:${dev.port}/`, { signal: AbortSignal.timeout(30000) })
    assert.match(await page.text(), /SynReact home/)
    assert.deepEqual(addresses(dev.host, dev.port).slice(0, 1), [`http://localhost:${dev.port}`])
    assert.ok(addresses(dev.host, dev.port).includes(`http://${networkAddress}:${dev.port}`))
  } finally {
    await dev.close()
  }
})
