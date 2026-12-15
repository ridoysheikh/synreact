import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { addPlatform } from '../src/app-project.ts'
import { tree } from './helpers/files.ts'

const read = (dir: string, file: string) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
const shop = () => tree({ 'package.json': '{"name":"shop","version":"1.2.0","scripts":{"dev":"synjs dev"}}' })

test('writes the Tauri project, named and identified from the config', () => {
  const dir = shop()
  addPlatform(dir, 'android', { app: { id: 'com.example.shop', name: 'Shop' } })
  const conf = read(dir, 'src-tauri/tauri.conf.json')
  assert.equal(conf.identifier, 'com.example.shop')
  assert.equal(conf.productName, 'Shop')
  assert.equal(conf.version, '1.2.0')
  assert.equal(conf.app.windows[0].title, 'Shop')
  assert.equal(conf.build.frontendDist, '../dist/app')
  for (const file of ['Cargo.toml', 'build.rs', 'src/lib.rs', 'src/main.rs', 'capabilities/default.json', 'icons/icon.png', '.gitignore'])
    assert.ok(fs.existsSync(path.join(dir, 'src-tauri', file)), file)
})

test('the app name is the package name when the config gives none', () => {
  const dir = shop()
  addPlatform(dir, 'windows', { app: { id: 'com.example.shop' } })
  assert.equal(read(dir, 'src-tauri/tauri.conf.json').productName, 'shop')
})

test('the package gets the Tauri command Gradle runs, and keeps its own scripts', () => {
  const dir = shop()
  addPlatform(dir, 'android', { app: { id: 'com.example.shop' } })
  const info = read(dir, 'package.json')
  assert.equal(info.scripts.tauri, 'tauri')
  assert.equal(info.scripts.dev, 'synjs dev')
  assert.match(info.devDependencies['@tauri-apps/cli'], /^\^2\./)
})

test('asks for a real app id, as Tauri refuses the default and a bundle id needs a domain', () => {
  for (const config of [{}, { app: { id: 'shop' } }, { app: { id: 'com.tauri.dev' } }]) {
    const dir = shop()
    assert.throws(() => addPlatform(dir, 'android', config), /app\.id/)
    assert.ok(!fs.existsSync(path.join(dir, 'src-tauri')))
  }
})

test('a second platform keeps the project as the user edited it', () => {
  const dir = shop()
  addPlatform(dir, 'android', { app: { id: 'com.example.shop' } })
  const lib = path.join(dir, 'src-tauri/src/lib.rs')
  fs.writeFileSync(lib, '// mine')
  addPlatform(dir, 'windows', { app: { id: 'com.example.shop' } })
  assert.equal(fs.readFileSync(lib, 'utf8'), '// mine')
})
