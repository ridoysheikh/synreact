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

test('each layout has the error page above its folder, and the outermost its own', () => {
  const errorsOf = (files: string[]) => {
    const { routes, layoutErrors, rel } = scan(files)
    return [routes[0]!.layoutErrors.map((f) => f && rel(f)), layoutErrors.map((f) => f && rel(f))]
  }
  assert.deepEqual(
    errorsOf(['layout.tsx', 'error.tsx', 'a/layout.tsx', 'a/error.tsx', 'a/b/layout.tsx', 'a/b/page.tsx']),
    [['error.tsx', 'error.tsx', 'a/error.tsx'], ['error.tsx']],
  )
  assert.deepEqual(errorsOf(['layout.tsx', 'a/layout.tsx', 'a/error.tsx', 'a/page.tsx']), [[undefined, 'a/error.tsx'], [undefined]])
})

test('two pages for one URL is an error', () => {
  assert.throws(() => scan(['(a)/x/page.tsx', '(b)/x/page.tsx']), /Two pages define \/x/)
  assert.throws(() => scan(['p/[id]/page.tsx', 'p/[slug]/page.tsx']), /Two pages define/)
})

test('a catch-all must be the last segment', () => {
  assert.throws(() => scan(['[...a]/b/page.tsx']), /must be last/)
})

const modes = (files: Record<string, string>) =>
  Object.fromEntries(scanRoutes(path.join(tree(files), 'app')).routes.map((r) => [r.pattern, r.mode]))
const load = 'export async function load() { return 1 }\n'

test('a page is static, or server when it has a load', () => {
  assert.deepEqual(
    modes({
      'app/page.tsx': '',
      'app/a/page.tsx': load,
      'app/b/page.tsx': `export const load = () => 1\n`,
      'app/c/page.tsx': `// export async function load() {}\n`,
      'app/d/page.tsx': load + "export const render = 'static'\n",
      'app/e/page.tsx': "export const render: string = 'browser'\n",
    }),
    { '/': 'static', '/a': 'server', '/b': 'server', '/c': 'static', '/d': 'static', '/e': 'browser' },
  )
})

test('a layout raises what is under it, down to nested layouts', () => {
  assert.deepEqual(
    modes({
      'app/layout.tsx': load,
      'app/page.tsx': '',
      'app/x/layout.tsx': "export const render = 'browser'\n",
      'app/x/page.tsx': '',
      'app/x/y/page.tsx': "export const render = 'browser'\n",
    }),
    { '/': 'server', '/x': 'browser', '/x/y': 'browser' },
  )
})

test('a page or layout less dynamic than a layout above it is an error', () => {
  assert.throws(
    () => modes({ 'app/layout.tsx': load, 'app/a/page.tsx': "export const render = 'static'\n" }),
    /a\/page\.tsx: render = 'static' is less dynamic than its layouts \(layout\.tsx: 'server'\)/,
  )
  assert.throws(
    () => modes({ 'app/layout.tsx': load, 'app/a/layout.tsx': "export const render = 'static'\n", 'app/a/page.tsx': '' }),
    /a\/layout\.tsx/,
  )
})

test('a render that is not a mode is an error', () => {
  assert.throws(() => modes({ 'app/page.tsx': "export const render = 'later'\n" }), /render must be 'static', 'server', 'stream' or 'browser', not 'later'/)
})

test('a loader is the loader.tsx in the root of app/, and no other', () => {
  const root = tree(['page.tsx', 'loader.tsx', 'a/page.tsx', 'a/loader.tsx'])
  assert.equal(path.relative(root, scanRoutes(root).loader!), 'loader.tsx')
  assert.equal(scan(['page.tsx', 'a/loader.tsx']).loader, undefined)
})

test('a page or layout for some platforms is left out of the others', () => {
  const root = tree({
    'app/page.tsx': "export const platforms = ['web']\n",
    'app/home/page.tsx': '',
    'app/phone/layout.tsx': "export const platforms: string[] = ['android', 'ios']\n",
    'app/phone/page.tsx': '',
    'app/phone/deep/page.tsx': '',
  })
  const patterns = (platform?: 'web' | 'android') =>
    scanRoutes(path.join(root, 'app'), platform).routes.map((r) => r.pattern)
  assert.deepEqual(patterns(), ['/', '/home', '/phone', '/phone/deep'])
  assert.deepEqual(patterns('web'), ['/', '/home'])
  assert.deepEqual(patterns('android'), ['/home', '/phone', '/phone/deep'])
})

test('platforms names the platforms it knows', () => {
  const read = (source: string) => scanRoutes(path.join(tree({ 'app/page.tsx': source }), 'app'))
  assert.throws(() => read("export const platforms = ['web', 'tv']\n"), /not 'tv'/)
  assert.throws(() => read('export const platforms = []\n'), /platforms must list/)
})

test('stream is more dynamic than server and less than browser', () => {
  const layout = { 'app/layout.tsx': "export const render = 'stream'\n" }
  assert.deepEqual(modes({ ...layout, 'app/page.tsx': 'export const load = () => 1\n', 'app/a/page.tsx': "export const render = 'browser'\n" }), { '/': 'stream', '/a': 'browser' })
  assert.throws(() => modes({ ...layout, 'app/page.tsx': "export const render = 'server'\n" }), /less dynamic/)
})

test("'no cache' first in a page or layout makes it render on each request", () => {
  const root = tree({
    'page.tsx': "'no cache'\nexport default () => null",
    'a/page.tsx': "// Fresh.\n/* Always. */\n'use client';\n\"no-cache\";\nexport default () => null",
    'b/page.tsx': "// 'no cache'\nexport default () => null",
    'c/page.tsx': "export const note = 1\n'no cache'",
    'd/layout.tsx': "'no cache'\nexport default () => null",
    'd/e/page.tsx': 'export default () => null',
    'f/page.tsx': "'no cache'\nexport const render = 'browser'",
  })
  const found = scanRoutes(root).routes.map((r) => [r.pattern, r.mode, r.noCache ?? false])
  assert.deepEqual(found, [
    ['/', 'server', true],
    ['/a', 'server', true],
    ['/b', 'static', false],
    ['/c', 'static', false],
    ['/f', 'browser', true],
    ['/d/e', 'server', true],
  ])
})

test("'no cache' cannot go with render = 'static'", () => {
  const page = { 'page.tsx': "'no cache'\nexport const render = 'static'" }
  assert.throws(() => scanRoutes(tree(page)), /page\.tsx: 'no cache' and render = 'static'/)
})
