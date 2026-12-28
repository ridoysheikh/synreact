import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { loadConfig } from '../src/config.ts'
import { generateEntry } from '../src/routes/generate.ts'
import { scanRoutes } from '../src/routes/scan.ts'
import { tree } from './helpers/files.ts'

const generate = (files: string[]) => {
  const root = tree(files)
  return generateEntry(scanRoutes(path.join(root, 'app')), path.join(root, '.synreact'))
}

test('imports every page lazily, by a path relative to the entry', () => {
  const source = generate(['app/page.tsx', 'app/layout.tsx', 'app/a/page.tsx', 'app/not-found.tsx'])
  assert.match(source, /^import \{ start \} from 'synreact\/start'/)
  assert.equal(source.match(/\bpage: \(\) => import\("\.\.\/app\//g)?.length, 2)
  assert.equal(source.match(/layouts: \[\(\) => import\("\.\.\/app\/layout\.tsx"\)\]/g)?.length, 3)
  assert.match(source, /notFound: \(\) => import\("\.\.\/app\/not-found\.tsx"\)/)
  assert.equal(source.match(/^import /gm)?.length, 1)
})

test('in dev imports only the files the browser has asked for', () => {
  const root = tree(['app/page.tsx', 'app/layout.tsx', 'app/a/page.tsx'])
  const seen = new Set(['../../app/page.tsx', '../../app/layout.tsx'])
  const source = generateEntry(scanRoutes(path.join(root, 'app')), path.join(root, '.synreact/dev'), { seen })
  assert.equal(source.match(/^import \* as/gm)?.length, 2)
  assert.match(source, /^import \* as m\d from "\.\.\/\.\.\/app\/page\.tsx"$/m)
  assert.match(source, /compile\("\.\.\/\.\.\/app\/a\/page\.tsx"\)/)
  assert.doesNotMatch(source, /import\(/)
  assert.match(source, /^import\.meta\.turbopackHot\?\.accept\(\)$/m)
})

test('passes on the error page of each layout, and nothing where there is none', () => {
  const source = generate(['app/layout.tsx', 'app/error.tsx', 'app/a/layout.tsx', 'app/a/page.tsx'])
  const error = String.raw`\(\) => import\("\.\.\/app\/error\.tsx"\)`
  assert.match(source, new RegExp(`pattern: "/a",.* layoutErrors: \\[${error}, ${error}\\]`))
  assert.match(source, new RegExp(`^  layouts: .* layoutErrors: \\[${error}\\]`, 'm'))
  assert.doesNotMatch(generate(['app/layout.tsx', 'app/page.tsx']), /layoutErrors/)
  assert.match(generate(['app/layout.tsx', 'app/a/layout.tsx', 'app/a/error.tsx', 'app/a/page.tsx']), /layoutErrors: \[undefined, \(\) => import/)
})

test('only the browser entry in dev shows build errors', () => {
  const root = tree(['app/page.tsx'])
  const scan = scanRoutes(path.join(root, 'app'))
  const entry = path.join(root, '.synreact/dev')
  assert.match(generateEntry(scan, entry, { seen: new Set() }), /^import 'synreact\/devtools'$/m)
  assert.doesNotMatch(generateEntry(scan, entry, { seen: new Set(), side: 'server' }), /devtools/)
  assert.doesNotMatch(generateEntry(scan, entry), /devtools/)
})

test('the server entry registers the same routes', () => {
  const root = tree(['app/page.tsx'])
  const source = generateEntry(scanRoutes(path.join(root, 'app')), path.join(root, '.synreact'), { side: 'server' })
  assert.match(source, /^import \{ register \} from 'synreact\/server'/)
  assert.match(source, /^register\(\{\n  routes:/m)
  assert.match(source, /page: \(\) => import\("\.\.\/app\/page\.tsx"\)/)
})

test('the server never imports a page that renders only in the browser', () => {
  const root = tree({
    'app/page.tsx': "// export const render = 'browser'\n",
    'app/a/page.tsx': "import x from 'browser-only'\nexport const render = 'browser'\n",
  })
  const scan = scanRoutes(path.join(root, 'app'))
  const server = generateEntry(scan, path.join(root, '.synreact'), { side: 'server' })
  assert.match(server, /pattern: "\/a", page: \(\) => Promise\.resolve\(\{ default: \(\) => null \}\)/)
  assert.match(server, /pattern: "\/a",.*mode: "browser"/)
  assert.match(server, /pattern: "\/",.*mode: "static"/)
  assert.doesNotMatch(server, /app\/a\/page/)
  assert.match(server, /app\/page\.tsx/)
  assert.match(generateEntry(scan, path.join(root, '.synreact')), /import\("\.\.\/app\/a\/page\.tsx"\)/)

  const seen = new Set(['../../app/a/page.tsx'])
  const dev = generateEntry(scan, path.join(root, '.synreact/dev'), { seen, side: 'server' })
  assert.doesNotMatch(dev, /import\("\.\.\/\.\.\/app\/a/)
  // Still counted as built, or a request for it would wait for ever.
  assert.match(dev, /, \["\.\.\/\.\.\/app\/a\/page\.tsx"\]\)/)
})

test('stays valid source when a path has a quote', () => {
  const source = generate([`app/it's/page.tsx`])
  assert.doesNotThrow(() => new Function(source.replace(/^import.*$/m, '')))
})

test('reads synreact.config.ts, or nothing', async () => {
  assert.deepEqual(await loadConfig(tree([])), {})
  const root = tree({ 'synreact.config.ts': `export default { apiBase: 'https://api.test' }\n` })
  assert.deepEqual(await loadConfig(root), { apiBase: 'https://api.test' })
})

test('loads the proxy only on the server', () => {
  const root = tree(['app/page.tsx', 'proxy.ts'])
  const scan = { ...scanRoutes(path.join(root, 'app')), proxy: path.join(root, 'proxy.ts') }
  const entry = path.join(root, '.synreact')
  assert.doesNotMatch(generateEntry(scan, entry), /proxy/)
  assert.match(generateEntry(scan, entry, { side: 'server' }), /proxy: \(\) => import\("\.\.\/proxy\.ts"\)/)
  assert.match(generateEntry(scan, path.join(root, '.synreact/dev'), { seen: new Set(), side: 'server' }), /proxy: \(\) => import\("\.\.\/\.\.\/proxy\.ts"\)/)
  assert.doesNotMatch(generateEntry(scan, path.join(root, '.synreact/dev'), { seen: new Set() }), /proxy/)
})

test('an export has no server, so a server page is left to the browser', () => {
  const root = tree({
    'app/a/page.tsx': 'export const load = () => 1\n',
    'app/b/page.tsx': "export const render = 'static'\nexport const load = () => 1\n",
  })
  const scan = scanRoutes(path.join(root, 'app'))
  const entry = path.join(root, '.synreact')
  const standalone = generateEntry(scan, entry, { side: 'server' })
  assert.match(standalone, /pattern: "\/a",.*mode: "server"/)
  const exported = generateEntry(scan, entry, { side: 'server', exported: true })
  assert.match(exported, /pattern: "\/a", page: \(\) => Promise\.resolve\(\{ default: \(\) => null \}\).*mode: "browser"/)
  assert.match(exported, /pattern: "\/b", page: \(\) => import.*mode: "static"/)
})

test('an app opens on its entry page', () => {
  const root = tree(['app/page.tsx'])
  const scan = scanRoutes(path.join(root, 'app'))
  assert.match(generateEntry(scan, path.join(root, '.synreact'), { entry: '/home' }), /\n  entry: "\/home",/)
  assert.doesNotMatch(generateEntry(scan, path.join(root, '.synreact')), /entry:/)
})

test('an export leaves to the browser what needs a server', () => {
  const root = tree({
    'app/page.tsx': 'export default 1\n',
    'app/a/page.tsx': "export const render = 'server'\n",
    'app/b/page.tsx': "export const render = 'stream'\n",
  })
  const scan = scanRoutes(path.join(root, 'app'))
  const modes = (exported: boolean) =>
    [...generateEntry(scan, path.join(root, '.synreact'), { exported }).matchAll(/pattern: "([^"]+)".* mode: "(\w+)"/g)].map((m) => `${m[1]} ${m[2]}`)
  assert.deepEqual(modes(false), ['/ static', '/a server', '/b stream'])
  assert.deepEqual(modes(true), ['/ static', '/a browser', '/b browser'])
})
