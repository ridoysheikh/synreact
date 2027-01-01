import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { createApp } from '../src/create.ts'
import { tree } from './helpers/files.ts'

const list = (dir: string) => fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).sort()

test('writes a small app, named after its folder', () => {
  const dir = path.join(tree([]), 'my-app')
  createApp(dir)
  const files = list(dir)
  for (const file of [
    '.gitignore', 'README.md', 'env.d.ts', 'tsconfig.json', 'public/hero.jpg', 'app/layout.tsx', 'app/page.tsx', 'app/error.tsx', 'app/not-found.tsx',
    'app/products/[id]/page.tsx', 'app/products/[id]/loading.tsx', 'app/gallery/page.tsx', 'app/gallery/photo.png',
  ])
    assert.ok(files.includes(file), file)
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  assert.equal(info.name, 'my-app')
  assert.deepEqual(Object.keys(info.dependencies).sort(), ['react', 'react-dom', 'synreact'])
  assert.equal(info.scripts.dev, 'synreact dev')
  assert.match(info.dependencies.react, /^\d/)
  // Browsers ask for it by this name, on every page.
  assert.deepEqual([...fs.readFileSync(path.join(dir, 'public/favicon.ico')).subarray(0, 6)], [0, 0, 1, 0, 3, 0])
})

test('goes into an empty folder, and refuses one that has files', () => {
  const empty = tree([])
  createApp(empty)
  assert.ok(fs.existsSync(path.join(empty, 'app/page.tsx')))
  const used = tree(['notes.txt'])
  assert.throws(() => createApp(used), /not empty/)
  assert.deepEqual(list(used), ['notes.txt'])
})

test('what the starter shares with the guide\'s test app is the same file', () => {
  const root = path.resolve(import.meta.dirname, '..')
  const files = fs.readdirSync(path.join(root, 'templates/app'), { recursive: true, encoding: 'utf8' })
  const shared = files.filter((file) => fs.existsSync(path.join(root, 'test/docs-app', file)) && fs.statSync(path.join(root, 'templates/app', file)).isFile())
  // The pages that tell a new user what to do are the starter's own.
  const own = ['app/page.tsx', 'README.md', 'env.d.ts']
  assert.ok(shared.length >= 8, shared.join())
  for (const file of shared.filter((f) => !own.includes(f)))
    assert.ok(fs.readFileSync(path.join(root, 'templates/app', file)).equals(fs.readFileSync(path.join(root, 'test/docs-app', file))), file)
})
