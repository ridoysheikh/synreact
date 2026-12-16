import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { until } from '../helpers/chrome.ts'

const docs = path.resolve(import.meta.dirname, '../docs-app')
let dir: string
let server: ChildProcess
let origin: string

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synreact-docs-'))
  fs.cpSync(await buildSite(docs, { server: true }), dir, { recursive: true })
  let log = ''
  server = spawn(process.execPath, ['index.js'], { cwd: dir, env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1' } })
  for (const stream of [server.stdout!, server.stderr!]) stream.on('data', (d) => (log += d))
  await until(() => /http:\/\/\S+:\d+/.test(log) || server.exitCode !== null)
  assert.equal(server.exitCode, null, log)
  origin = `http://127.0.0.1:${log.match(/http:\/\/\S+:(\d+)/)![1]}`
})
after(() => {
  server?.kill()
  if (dir) fs.rmSync(dir, { recursive: true, force: true })
})

test('the docs app runs as a server, with its proxies', async () => {
  const product = await fetch(`${origin}/products/2`)
  assert.match(await product.text(), /<h1[^>]*>Coffee/)
  assert.equal(product.headers.get('x-app'), 'docs')
  const old = await fetch(`${origin}/old-shop`, { redirect: 'manual' })
  assert.equal(old.status, 307)
  assert.equal(old.headers.get('location'), '/shop')
  assert.match(await (await fetch(`${origin}/tea`)).text(), /<h1[^>]*>Tea/)
  const account = await fetch(`${origin}/account`, { redirect: 'manual' })
  assert.equal(account.headers.get('location'), '/')
  assert.equal((await fetch(`${origin}/products/9`)).status, 404)
})

test('the docs app builds static, and an unknown id gets the app', async () => {
  const out = await buildSite(docs, { static: true })
  assert.match(fs.readFileSync(path.join(out, 'products/1.html'), 'utf8'), /Tea/)
  assert.ok(!fs.existsSync(path.join(out, 'products/9.html')))
  assert.ok(fs.existsSync(path.join(out, '_shell.html')))
  assert.ok(fs.existsSync(path.join(out, '../routes.json')))
})
