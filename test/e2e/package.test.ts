import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildPackage } from '../../scripts/package.ts'
import { until } from '../helpers/chrome.ts'
import { project } from '../helpers/site.ts'

// On the same disk as the repository, so that its dependencies can be linked rather than copied.
const repo = path.resolve(import.meta.dirname, '../..')
fs.mkdirSync(path.join(repo, '.synreact'), { recursive: true })
const home = fs.mkdtempSync(path.join(repo, '.synreact/installed-'))
const app = path.join(home, 'app')
const modules = path.join(home, 'node_modules')
const cli = path.join(modules, 'synreact/cli.js')
const run = (...args: string[]) => execFileSync(process.execPath, [cli, ...args, app], { encoding: 'utf8', stdio: 'pipe' })

before(() => {
  // As after `npm install`: the package as published, beside its dependencies.
  execFileSync('cp', ['-al', fs.realpathSync(path.join(repo, 'node_modules')), modules])
  buildPackage(path.join(modules, 'synreact'))
  fs.cpSync(project, app, { recursive: true, filter: (file) => !/\/(dist|\.synreact)(\/|$)/.test(file) })
  // Its own package, as any project is. Else `synreact` would name the repository around it.
  fs.writeFileSync(path.join(app, 'package.json'), '{"name":"installed-app","type":"module"}')
})
after(() => fs.rmSync(home, { recursive: true, force: true }))

test('the package has no source that Node refuses to run, and a command', () => {
  const dir = path.join(modules, 'synreact')
  const files = fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })
  assert.deepEqual(files.filter((f) => /(?<!\.d)\.tsx?$/.test(f) && !f.startsWith('templates/')), [])
  assert.deepEqual(files.filter((f) => f.includes('.turbopack')), [])
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  assert.equal(info.bin.synreact, './cli.js')
  assert.match(info.description, /React framework/)
  assert.equal(info.repository.url, 'git+https://github.com/ridoysheikh/synreact.git')
  assert.ok(fs.existsSync(path.join(dir, 'templates/tauri/gitignore')))
  // One copy of React, the app's: a second one under synreact would break hooks.
  assert.deepEqual(Object.keys(info.peerDependencies).sort(), ['react', 'react-dom'])
  assert.ok(!('react' in info.dependencies) && !('react-dom' in info.dependencies))
  assert.deepEqual(info.exports['./start'], { types: './runtime/start.d.ts', default: './runtime/start.js' })
  assert.ok(fs.readFileSync(path.join(dir, 'cli.js'), 'utf8').startsWith('#!/usr/bin/env node\n'))
  assert.ok(!/\.ts'/.test(fs.readFileSync(path.join(dir, 'env.d.ts'), 'utf8')))
})

test('its types serve a project that uses it', () => {
  const options = { jsx: 'react-jsx', strict: true, noEmit: true, skipLibCheck: true, moduleResolution: 'bundler', module: 'esnext', target: 'esnext' }
  fs.writeFileSync(path.join(app, 'tsconfig.json'), JSON.stringify({ compilerOptions: options, include: ['**/*.ts', '**/*.tsx'] }))
  execFileSync(process.execPath, [path.join(repo, 'node_modules/typescript/bin/tsc'), '-p', app], { stdio: 'pipe', encoding: 'utf8' })
})

test('an installed SynReact builds both ways, and the server answers with a resized image', async () => {
  run('export')
  assert.ok(fs.existsSync(path.join(app, 'dist/static/pictures.html')))
  run('build')
  // It was built from the package, not from the repository's source.
  const bundle = fs.readFileSync(path.join(app, 'dist/server/server.js'), 'utf8')
  assert.ok(bundle.includes('/node_modules/synreact/render/register.js'))
  assert.ok(!bundle.includes('/src/render/register.ts'))
  const server = spawn(process.execPath, ['index.js'], {
    cwd: path.join(app, 'dist/server'),
    env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1' },
  })
  let log = ''
  for (const stream of [server.stdout!, server.stderr!]) stream.on('data', (d) => (log += d))
  try {
    await until(() => /http:\/\/\S+:\d+/.test(log) || server.exitCode !== null)
    assert.equal(server.exitCode, null, log)
    const origin = log.match(/http:\/\/\S+:\d+/)![0]
    const page = await (await fetch(`${origin}/pictures`)).text()
    assert.match(page, /<h1>Pictures<\/h1>/)
    const image = page.match(/src="(\/_synreact\/image\?[^"]+)"/)![1]!.replaceAll('&amp;', '&')
    const resized = await fetch(origin + image)
    assert.equal(resized.headers.get('content-type'), 'image/webp')
  } finally {
    server.kill()
  }
})

test('a created app builds with it', () => {
  const made = path.join(home, 'made')
  execFileSync(process.execPath, [cli, 'create', made], { stdio: 'pipe' })
  execFileSync(process.execPath, [cli, 'export', made], { stdio: 'pipe' })
  assert.match(fs.readFileSync(path.join(made, 'dist/static/index.html'), 'utf8'), /<h1>/)
  assert.ok(fs.existsSync(path.join(made, 'dist/static/products/1.html')))
  // The starter's gallery has its pictures resized, from a file it imports and one in public/.
  const gallery = fs.readFileSync(path.join(made, 'dist/static/gallery.html'), 'utf8')
  assert.match(gallery, /<h1>Gallery<\/h1>/)
  assert.equal([...gallery.matchAll(/<img /g)].length, 2)
})
