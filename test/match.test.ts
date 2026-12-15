import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchRoute } from '../src/routes/match.ts'

const params = (pattern: string, url: string) => matchRoute([pattern], url)?.params ?? null

test('reads a dynamic segment, with or without a trailing slash', () => {
  assert.deepEqual(params('/products/[id]', '/products/7'), { id: '7' })
  assert.deepEqual(params('/products/[id]', '/products/7/'), { id: '7' })
  assert.equal(params('/products/[id]', '/products'), null)
  assert.equal(params('/products/[id]', '/products/7/x'), null)
})

test('decodes each segment and rejects bad encoding without throwing', () => {
  assert.deepEqual(params('/products/[id]', '/products/a%2Fb'), { id: 'a/b' })
  assert.deepEqual(params('/café', '/caf%C3%A9'), {})
  assert.equal(params('/products/[id]', '/products/%'), null)
})

test('catch-all needs a segment, optional catch-all does not', () => {
  assert.deepEqual(params('/docs/[...slug]', '/docs/a/b'), { slug: ['a', 'b'] })
  assert.equal(params('/docs/[...slug]', '/docs'), null)
  assert.deepEqual(params('/docs/[[...slug]]', '/docs'), {})
  assert.deepEqual(params('/docs/[[...slug]]', '/docs/a'), { slug: ['a'] })
})

test('the first pattern that matches wins', () => {
  assert.equal(matchRoute(['/products/new', '/products/[id]'], '/products/new')?.index, 0)
  assert.equal(matchRoute(['/', '/[slug]'], '/')?.index, 0)
  assert.equal(matchRoute([], '/'), null)
})
