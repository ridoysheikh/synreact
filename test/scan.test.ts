import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { scanRoutes } from '../src/routes/scan.ts'
import { tree } from './helpers/files.ts'

const scan = (files: string[]) => {
  const root = tree(files)
  const result = scanRoutes(root)
  const rel = (f?: string) => f && path.relative(root, f)
  return { ...result, rel, patterns: result.routes.map((r) => r.pattern) }
}

test('orders fixed, dynamic, catch-all, then optional catch-all', () => {
  const { patterns } = scan([
    'products/[[...all]]/page.tsx',
    'products/[...rest]/page.tsx',
    'products/[id]/page.tsx',
    'products/new/page.tsx',
    'products/page.tsx',
  ])
  assert.deepEqual(patterns, ['/products', '/products/new', '/products/[id]', '/products/[...rest]', '/products/[[...all]]'])
})

test('groups stay out of the URL and private folders are not routed', () => {
  const { patterns } = scan(['page.tsx', '(shop)/cart/page.tsx', '_parts/page.tsx'])
  assert.deepEqual(patterns, ['/', '/cart'])
})

test('lists layouts root first and takes the nearest state files', () => {
  const { routes, layouts, notFound, rel } = scan([
    'layout.tsx', 'loading.tsx', 'not-found.tsx', 'a/layout.tsx', 'a/error.tsx', 'a/loading.tsx', 'a/b/page.tsx',
  ])
  const [route] = routes
  assert.deepEqual(route!.layouts.map((f) => rel(f)), ['layout.tsx', 'a/layout.tsx'])
  assert.equal(rel(route!.loading), 'a/loading.tsx')
  assert.equal(rel(route!.error), 'a/error.tsx')
  assert.equal(rel(route!.notFound), 'not-found.tsx')
  assert.equal(rel(notFound), 'not-found.tsx')
  assert.deepEqual(layouts.map((f) => rel(f)), ['layout.tsx'])
})

test('two pages for one URL is an error', () => {
  assert.throws(() => scan(['(a)/x/page.tsx', '(b)/x/page.tsx']), /Two pages define \/x/)
  assert.throws(() => scan(['p/[id]/page.tsx', 'p/[slug]/page.tsx']), /Two pages define/)
})

test('a catch-all must be the last segment', () => {
  assert.throws(() => scan(['[...a]/b/page.tsx']), /must be last/)
})
