import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { addPlatform } from '../src/app-project.ts'
import { tree } from './helpers/files.ts'

const read = (dir: string, file: string) => JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
const shop = () => tree({ 'package.json': '{"name":"shop","version":"1.2.0","scripts":{"dev":"synreact dev"}}' })

test('writes the Tauri project, named and identified from the config', () => {
  const dir = shop()
  addPlatform(dir, 'android', { app: { id: 'com.example.shop', name: 'Shop' } })
  const conf = read(dir, 'src-tauri/tauri.conf.json')
  assert.equal(conf.identifier, 'com.example.shop')
  assert.equal(conf.productName, 'Shop')
  // Read from package.json by Tauri, so a new version there is the app's.
  assert.equal(conf.version, '../package.json')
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
  assert.equal(info.scripts.dev, 'synreact dev')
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

test('an id may have hyphens, and needs two parts that are not Java keywords or underscores', () => {
  const accepted = (id: string) => {
    try {
      addPlatform(shop(), 'android', { app: { id } })
      return true
    } catch {
      return false
    }
  }
  for (const id of ['com.my-shop.app', 'Com.Example.Shop2', 'io.github.me']) assert.ok(accepted(id), id)
  for (const id of ['shop', 'com.example.', 'com.my_shop.app', 'com.example.new', 'com.class.app', '1com.example', 'com.example.shop app'])
    assert.ok(!accepted(id), id)
})

test('the app is named for the package without its scope, or for the folder', () => {
  const scoped = tree({ 'package.json': '{"name":"@acme/shop"}' })
  addPlatform(scoped, 'android', { app: { id: 'com.example.shop' } })
  assert.equal(read(scoped, 'src-tauri/tauri.conf.json').productName, 'shop')
  const bare = tree({ 'package.json': '{}' })
  addPlatform(bare, 'android', { app: { id: 'com.example.shop' } })
  assert.equal(read(bare, 'src-tauri/tauri.conf.json').productName, path.basename(bare))
})

test('a Tauri CLI version the project already pins is kept', () => {
  const dir = tree({ 'package.json': '{"name":"shop","devDependencies":{"@tauri-apps/cli":"2.9.0"}}' })
  addPlatform(dir, 'android', { app: { id: 'com.example.shop' } })
  assert.equal(read(dir, 'package.json').devDependencies['@tauri-apps/cli'], '2.9.0')
})
