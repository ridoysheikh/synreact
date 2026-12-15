import assert from 'node:assert/strict'
import { test } from 'node:test'
import { outputFile } from '../src/prerender.ts'

test('names the file of a URL', () => {
  assert.equal(outputFile('/', {}), 'index.html')
  assert.equal(outputFile('/products/[id]', { id: '7' }), 'products/7.html')
  assert.equal(outputFile('/docs/[...slug]', { slug: ['a', 'b'] }), 'docs/a/b.html')
  assert.equal(outputFile('/docs/[[...slug]]', {}), 'docs.html')
  assert.equal(outputFile('/[[...slug]]', {}), 'index.html')
  assert.equal(outputFile('/products/[id]', { id: '404' }), 'products/404.html')
})

test('refuses parameters that would write elsewhere or over another file', () => {
  for (const id of ['', '.', '..', 'a/b', 'a\\b'])
    assert.throws(() => outputFile('/products/[id]', { id }), /\/products\/\[id\]/, JSON.stringify(id))
  for (const slug of ['_shell', '404', 'index']) assert.throws(() => outputFile('/[slug]', { slug }), /slug/)
  assert.throws(() => outputFile('/products/[id]', {}), /id/)
  assert.throws(() => outputFile('/docs/[...slug]', { slug: 'a' }), /slug/)
})
