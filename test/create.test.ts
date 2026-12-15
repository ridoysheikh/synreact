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
  for (const file of ['.gitignore', 'README.md', 'env.d.ts', 'tsconfig.json', 'app/layout.tsx', 'app/page.tsx', 'app/products/[id]/page.tsx'])
    assert.ok(files.includes(file), file)
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'))
  assert.equal(info.name, 'my-app')
  assert.deepEqual(Object.keys(info.dependencies).sort(), ['react', 'react-dom', 'synjs'])
  assert.equal(info.scripts.dev, 'synjs dev')
  assert.match(info.dependencies.react, /^\d/)
})

test('goes into an empty folder, and refuses one that has files', () => {
  const empty = tree([])
  createApp(empty)
  assert.ok(fs.existsSync(path.join(empty, 'app/page.tsx')))
  const used = tree(['notes.txt'])
  assert.throws(() => createApp(used), /not empty/)
  assert.deepEqual(list(used), ['notes.txt'])
})
