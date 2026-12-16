import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildPackage } from '../../scripts/package.ts'
import { readJson, writeJson } from '../../src/json.ts'
import { until } from '../helpers/chrome.ts'

// The package as npm delivers it: packed, and installed into an app made by `create`.
// Dependencies come from the npm cache when it has them, else from the registry.
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'synreact-install-'))
const built = path.join(home, 'package')
const app = path.join(home, 'app')
const run = (command: string, args: string[], cwd: string) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: 'pipe' })
const synreact = (...args: string[]) => run(process.execPath, [path.join(app, 'node_modules/synreact/cli.js'), ...args], app)

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = net.createServer().listen(0, () => {
      const { port } = server.address() as net.AddressInfo
      server.close(() => resolve(port))
    })
  })

before(async () => {
  buildPackage(built)
  const tarball = path.join(home, run('npm', ['pack', built, '--pack-destination', home], home).trim().split('\n').at(-1)!)
  // Only the compiled `create`, which needs none of the dependencies.
  const { createApp } = await import(path.join(built, 'create.js'))
  createApp(app)
  // Not on the registry yet, so the tarball stands in for it.
  const file = path.join(app, 'package.json')
  const info = readJson(file)
  info.dependencies.synreact = `file:${tarball}`
  writeJson(file, info)
  run('npm', ['install', '--prefer-offline', '--no-audit', '--no-fund'], app)
})
after(() => fs.rmSync(home, { recursive: true, force: true }))

test('the packed package installs with one copy of React, and has the README and its guide', () => {
  const dir = path.join(app, 'node_modules/synreact')
  // React is the app's: a peer of the package, found beside it, not inside it.
  assert.deepEqual(Object.keys(readJson(path.join(dir, 'package.json')).peerDependencies).sort(), ['react', 'react-dom'])
  assert.ok(!fs.existsSync(path.join(dir, 'node_modules/react')))
  for (const file of ['README.md', 'docs/start.md']) assert.ok(fs.existsSync(path.join(dir, file)), file)
})

test('synreact dev from the installed package renders a page and serves the browser code', async () => {
  const port = await freePort()
  const dev = spawn(process.execPath, [path.join(app, 'node_modules/synreact/cli.js'), 'dev', '--port', String(port)], { cwd: app })
  let log = ''
  for (const stream of [dev.stdout!, dev.stderr!]) stream.on('data', (d) => (log += d))
  try {
    await until(() => log.includes(`http://localhost:${port}`) || dev.exitCode !== null, 30000)
    assert.equal(dev.exitCode, null, log)
    // The first visit builds the page, which can take longer than dev waits for before it sends the empty app.
    let html = ''
    await until(async () => (html = await fetch(`http://localhost:${port}/products/1`).then((r) => r.text(), () => '')).includes('<h1>Tea</h1>'), 30000)
    assert.match(html, /<h1>Tea<\/h1>/)
    // The browser code imports synreact/overlay and synreact/compile, which must resolve from node_modules, in whichever chunk.
    const scripts = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map((m) => m[1]!)
    assert.ok(scripts.length > 0)
    for (const script of scripts) {
      const code = await fetch(new URL(script, `http://localhost:${port}`))
      assert.equal(code.status, 200, script)
      await code.text()
    }
    // A failed import is reported by the bundler, not in the code it serves.
    assert.doesNotMatch(log, /Module not found|Can't resolve/)
  } finally {
    dev.kill()
  }
})

test('the installed package builds both ways and starts an app project', () => {
  synreact('export')
  assert.ok(fs.existsSync(path.join(app, 'dist/static/products/1.html')))
  synreact('build')
  assert.ok(fs.existsSync(path.join(app, 'dist/server/index.js')))
  fs.writeFileSync(path.join(app, 'synreact.config.ts'), "import { defineConfig } from 'synreact/config'\nexport default defineConfig({ app: { id: 'com.example.shop' } })\n")
  synreact('add', 'windows')
  assert.ok(fs.existsSync(path.join(app, 'src-tauri/tauri.conf.json')))
})
