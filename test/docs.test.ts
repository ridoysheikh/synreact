import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

const root = path.resolve(import.meta.dirname, '..')
const pages = ['README.md', ...fs.readdirSync(path.join(root, 'docs')).map((f) => `docs/${f}`)]
// ```tsx title="app/page.tsx" is the file of that name in the docs app.
const block = /^```\w+ title="([^"]+)"\n([\s\S]*?)^```$/gm

test('every code sample in the docs is a file of the docs app', () => {
  let samples = 0
  for (const page of pages) {
    const text = fs.readFileSync(path.join(root, page), 'utf8')
    for (const [, title, code] of text.matchAll(block)) {
      samples++
      assert.equal(code, fs.readFileSync(path.join(root, 'test/docs-app', title!), 'utf8'), `${page}: ${title}`)
    }
  }
  assert.ok(samples >= 10)
})

test('every untitled code block in the docs is a shell command or a tree', () => {
  for (const page of pages) {
    const text = fs.readFileSync(path.join(root, page), 'utf8')
    const opening = [...text.matchAll(/^```(.*)$/gm)].filter((_, i) => i % 2 === 0).map((m) => m[1]!)
    for (const info of opening) assert.ok(info.startsWith('sh') || info === '' || info.includes('title="'), `${page}: ${info}`)
  }
})

test('the docs link only to files that exist', () => {
  for (const page of pages) {
    const text = fs.readFileSync(path.join(root, page), 'utf8')
    for (const [, target] of text.matchAll(/\]\(([^)#]+)\)/g)) {
      if (/^https?:/.test(target!)) continue
      assert.ok(fs.existsSync(path.join(root, path.dirname(page), target!)), `${page}: ${target}`)
    }
  }
})
