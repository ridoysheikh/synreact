import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { sleep, startChrome, until } from './chrome.ts'
import { memory } from './pss.ts'

// Usage: node test/helpers/memory.ts <dir> <command> [args...]
// A command that ends is measured until it does. One that prints a URL is measured
// as a dev server, or with REQUESTS=200 as a running server under that many at once.
const [dir, command, ...args] = process.argv.slice(2) as [string, string, ...string[]]
const urls = (process.env.PAGES ?? '/products/7').split(',')

const started = Date.now()
const child = spawn(command, args, { cwd: dir, detached: true, env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } })
let output = ''
for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (output += d))

let peak = 0
const sampler = setInterval(() => (peak = Math.max(peak, memory(child.pid!))), 100)

async function underLoad(origin: string, idle: number, atOnce: number) {
  const rounds = Number(process.env.ROUNDS ?? 20)
  let failed = 0
  const from = Date.now()
  const request = async (i: number) => {
    const response = await fetch(origin + urls[i % urls.length]!)
    await response.arrayBuffer()
    if (response.status >= 500) failed++
  }
  for (let round = 0; round < rounds; round++) await Promise.all(Array.from({ length: atOnce }, (_, i) => request(i)))
  const seconds = (Date.now() - from) / 1000
  await sleep(10000)
  console.log(JSON.stringify({ idle, requests: rounds * atOnce, seconds, afterLoad: memory(child.pid!), peak, failed }))
}

async function developing(origin: string, idle: number) {
  const page = path.join(dir, 'app/page.tsx')
  const original = fs.readFileSync(page, 'utf8')
  const chrome = await startChrome()
  try {
    const heading = `document.querySelector('h1')?.textContent`
    const home = await chrome.open(`${origin}/`)
    await until(async () => Boolean(await home.run(heading)), 60000)
    // One at a time, so that the peak is not a matter of how many open at once.
    for (const url of urls) {
      const other = await chrome.open(origin + url)
      if (!(await until(async () => Boolean(await other.run(heading)), 60000))) throw new Error(`${url} did not render`)
      await other.close()
    }
    await sleep(5000)
    const visited = memory(child.pid!)

    let missed = 0
    // Tells growth that levels off from a leak.
    const curve: number[] = []
    const edits = Number(process.env.EDITS ?? 20)
    for (let i = 1; i <= edits; i++) {
      fs.writeFileSync(page, original.replace('SynReact home', `SynReact edit ${i}`))
      if (!(await until(async () => (await home.run(heading)) === `SynReact edit ${i}`, 20000))) missed++
      await (await fetch(`${origin}/`)).text()
      if (i % 100 === 0) curve.push(memory(child.pid!))
    }
    await sleep(10000)
    console.log(JSON.stringify({ idle, visited, edits, afterEdits: memory(child.pid!), peak, missed, curve }))
  } finally {
    fs.writeFileSync(page, original)
    await chrome.close()
  }
}

try {
  await until(() => child.exitCode !== null || /http:\/\/localhost:\d+/.test(output), 600000)
  if (child.exitCode !== null) {
    console.log(JSON.stringify({ exit: child.exitCode, seconds: (Date.now() - started) / 1000, peak }))
  } else {
    const origin = output.match(/http:\/\/localhost:\d+/)![0]
    await sleep(5000)
    const idle = memory(child.pid!)
    if (process.env.REQUESTS) await underLoad(origin, idle, Number(process.env.REQUESTS))
    else await developing(origin, idle)
  }
} finally {
  clearInterval(sampler)
  if (child.exitCode === null) process.kill(-child.pid!, 'SIGTERM')
}
process.exit(0)
