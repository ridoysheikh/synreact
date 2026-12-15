import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { sleep, startChrome, until } from './chrome.ts'

// Usage: node test/helpers/memory.ts <dir> <command> [args...]. The command must print its URL.
const [dir, command, ...args] = process.argv.slice(2) as [string, string, ...string[]]
const page = path.join(dir, 'app/page.tsx')
const original = fs.readFileSync(page, 'utf8')

const child = spawn(command, args, { cwd: dir, detached: true, env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } })
let output = ''
for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (output += d))

const read = (file: string) => {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

// Proportional memory of every process in the command's group, in MB.
function memory() {
  let kb = 0
  for (const pid of fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p))) {
    const group = read(`/proc/${pid}/stat`).split(') ').pop()!.split(' ')[2]
    if (group !== String(child.pid)) continue
    for (const m of read(`/proc/${pid}/smaps_rollup`).matchAll(/^(?:Pss|SwapPss):\s+(\d+)/gm)) kb += Number(m[1])
  }
  return Math.round(kb / 1024)
}

let peak = 0
const sampler = setInterval(() => (peak = Math.max(peak, memory())), 200)

const chrome = await startChrome()
try {
  await until(() => /http:\/\/localhost:\d+/.test(output), 60000)
  const origin = output.match(/http:\/\/localhost:\d+/)![0]
  await sleep(5000)
  const idle = memory()

  const heading = `document.querySelector('h1')?.textContent`
  const home = await chrome.open(`${origin}/`)
  await until(async () => Boolean(await home.run(heading)), 60000)
  // One at a time, so that the peak is not a matter of how many open at once.
  for (const url of (process.env.PAGES ?? '/products/7').split(',')) {
    const other = await chrome.open(origin + url)
    if (!(await until(async () => Boolean(await other.run(heading)), 60000))) throw new Error(`${url} did not render`)
    await other.close()
  }
  await sleep(5000)
  const visited = memory()

  let missed = 0
  const edits = Number(process.env.EDITS ?? 20)
  for (let i = 1; i <= edits; i++) {
    fs.writeFileSync(page, original.replace('SynJS home', `SynJS edit ${i}`))
    if (!(await until(async () => (await home.run(heading)) === `SynJS edit ${i}`, 20000))) missed++
    await (await fetch(`${origin}/`)).text()
  }
  await sleep(10000)
  console.log(JSON.stringify({ idle, visited, edits, afterEdits: memory(), peak, missed }))
} finally {
  clearInterval(sampler)
  fs.writeFileSync(page, original)
  process.kill(-child.pid!, 'SIGTERM')
  await chrome.close()
}
process.exit(0)
