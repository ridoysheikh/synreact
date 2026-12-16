import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { startDev } from '../../src/dev.ts'
import { until } from '../helpers/chrome.ts'

// A project of its own, inside the repository where node_modules is found. Dev servers of
// one project share a cache on disk, so this one must not be the project another test uses.
const project = path.resolve(import.meta.dirname, '../../.synreact/dev-app-project')

before(() => {
  fs.rmSync(project, { recursive: true, force: true })
  fs.mkdirSync(path.join(project, 'app'), { recursive: true })
  fs.writeFileSync(path.join(project, 'app/page.tsx'), "import { platform } from 'synreact'\n\nexport default () => <h1>on {platform}</h1>\n")
})
after(() => fs.rmSync(project, { recursive: true, force: true }))

test('a dev server for an app knows which platform it runs on', async () => {
  const server = await startDev(project, 0, 'android')
  try {
    const html = await (await fetch(`http://localhost:${server.port}/`)).text()
    assert.match(html, /on (<!-- -->)?android/)
  } finally {
    await server.close()
  }
})

test('the dev command shows its own name and version in a process list, not the bundler\'s', async () => {
  const cli = path.resolve(import.meta.dirname, '../../src/cli.ts')
  const child = spawn(process.execPath, [cli, 'dev', '--port', '0', project])
  let log = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (log += d))
  try {
    await until(() => /http:\/\/localhost:\d+/.test(log) || child.exitCode !== null, 30000)
    assert.match(log, /http:\/\/localhost:\d+/)
    assert.match(execFileSync('ps', ['-o', 'args=', '-p', String(child.pid)], { encoding: 'utf8' }), /^synreact dev v\d+\.\d+\.\d+/)
  } finally {
    child.kill()
  }
})
