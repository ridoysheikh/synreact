import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { loadConfig } from '../src/config.ts'
import { generateEntry } from '../src/routes/generate.ts'
import { scanRoutes } from '../src/routes/scan.ts'
import { tree } from './helpers/files.ts'

const generate = (files: string[]) => {
  const root = tree(files)
  return generateEntry(scanRoutes(path.join(root, 'app')), path.join(root, '.synjs'))
}

test('imports every page lazily, by a path relative to the entry', () => {
  const source = generate(['app/page.tsx', 'app/layout.tsx', 'app/a/page.tsx', 'app/not-found.tsx'])
  assert.match(source, /^import \{ start \} from 'synjs\/start'/)
  assert.equal(source.match(/\bpage: \(\) => import\("\.\.\/app\//g)?.length, 2)
  assert.equal(source.match(/layouts: \[\(\) => import\("\.\.\/app\/layout\.tsx"\)\]/g)?.length, 3)
  assert.match(source, /notFound: \(\) => import\("\.\.\/app\/not-found\.tsx"\)/)
  assert.equal(source.match(/^import /gm)?.length, 1)
})

test('in dev imports only the files the browser has asked for', () => {
  const root = tree(['app/page.tsx', 'app/layout.tsx', 'app/a/page.tsx'])
  const seen = new Set(['../../app/page.tsx', '../../app/layout.tsx'])
  const source = generateEntry(scanRoutes(path.join(root, 'app')), path.join(root, '.synjs/dev'), { seen })
  assert.equal(source.match(/^import \* as/gm)?.length, 2)
  assert.match(source, /^import \* as m\d from "\.\.\/\.\.\/app\/page\.tsx"$/m)
  assert.match(source, /compile\("\.\.\/\.\.\/app\/a\/page\.tsx"\)/)
  assert.doesNotMatch(source, /import\(/)
  assert.match(source, /^import\.meta\.turbopackHot\?\.accept\(\)$/m)
})

test('only the browser entry in dev shows build errors', () => {
  const root = tree(['app/page.tsx'])
  const scan = scanRoutes(path.join(root, 'app'))
  const entry = path.join(root, '.synjs/dev')
  assert.match(generateEntry(scan, entry, { seen: new Set() }), /^import 'synjs\/overlay'$/m)
  assert.doesNotMatch(generateEntry(scan, entry, { seen: new Set(), side: 'server' }), /overlay/)
  assert.doesNotMatch(generateEntry(scan, entry), /overlay/)
})

test('the server entry registers the same routes', () => {
  const root = tree(['app/page.tsx'])
  const source = generateEntry(scanRoutes(path.join(root, 'app')), path.join(root, '.synjs'), { side: 'server' })
  assert.match(source, /^import \{ register \} from 'synjs\/server'/)
  assert.match(source, /^register\(\{\n  routes:/m)
  assert.match(source, /page: \(\) => import\("\.\.\/app\/page\.tsx"\)/)
})

test('the server never imports a page that renders only in the browser', () => {
  const root = tree({
    'app/page.tsx': "// export const render = 'browser'\n",
    'app/a/page.tsx': "import x from 'browser-only'\nexport const render = 'browser'\n",
  })
  const scan = scanRoutes(path.join(root, 'app'))
  const server = generateEntry(scan, path.join(root, '.synjs'), { side: 'server' })
  assert.match(server, /pattern: "\/a", page: \(\) => Promise\.resolve\(\{ default: \(\) => null \}\)/)
  assert.match(server, /pattern: "\/a",.*mode: "browser"/)
  assert.match(server, /pattern: "\/",.*mode: "static"/)
  assert.doesNotMatch(server, /app\/a\/page/)
  assert.match(server, /app\/page\.tsx/)
  assert.match(generateEntry(scan, path.join(root, '.synjs')), /import\("\.\.\/app\/a\/page\.tsx"\)/)

  const seen = new Set(['../../app/a/page.tsx'])
  const dev = generateEntry(scan, path.join(root, '.synjs/dev'), { seen, side: 'server' })
  assert.doesNotMatch(dev, /import\("\.\.\/\.\.\/app\/a/)
  // Still counted as built, or a request for it would wait for ever.
  assert.match(dev, /, \["\.\.\/\.\.\/app\/a\/page\.tsx"\]\)/)
})

test('stays valid source when a path has a quote', () => {
  const source = generate([`app/it's/page.tsx`])
  assert.doesNotThrow(() => new Function(source.replace(/^import.*$/m, '')))
})

test('reads synjs.config.ts, or nothing', async () => {
  assert.deepEqual(await loadConfig(tree([])), {})
  const root = tree({ 'synjs.config.ts': `export default { apiBase: 'https://api.test' }\n` })
  assert.deepEqual(await loadConfig(root), { apiBase: 'https://api.test' })
})

test('loads the proxy files that the project has, the server one only on the server', () => {
  const root = tree(['app/page.tsx', 'proxy.ts', 'proxy.server.ts'])
  const scan = { ...scanRoutes(path.join(root, 'app')), proxy: path.join(root, 'proxy.ts'), serverProxy: path.join(root, 'proxy.server.ts') }
  const browser = generateEntry(scan, path.join(root, '.synjs'))
  assert.match(browser, /proxy: \(\) => import\("\.\.\/proxy\.ts"\)/)
  assert.doesNotMatch(browser, /proxy\.server/)
  const server = generateEntry(scan, path.join(root, '.synjs'), { side: 'server' })
  assert.match(server, /serverProxy: \(\) => import\("\.\.\/proxy\.server\.ts"\)/)
  // In dev it is there from the start, as every page needs it.
  assert.doesNotMatch(generateEntry(scan, path.join(root, '.synjs/dev'), { seen: new Set() }), /compile\("\.\.\/\.\.\/proxy/)
})

test('has the browser ask the server, where there is one and it has a server proxy', () => {
  const root = tree(['app/page.tsx', 'proxy.server.ts'])
  const scan = { ...scanRoutes(path.join(root, 'app')), serverProxy: path.join(root, 'proxy.server.ts') }
  const source = (options: object, files = scan) => generateEntry(files, path.join(root, '.synjs'), options)
  assert.match(source({ server: true }), /remoteProxy: true/)
  assert.match(source({ seen: new Set() }), /remoteProxy: true/)
  assert.doesNotMatch(source({}), /remoteProxy/)
  assert.doesNotMatch(source({ server: true, side: 'server' }), /remoteProxy/)
  assert.doesNotMatch(source({ server: true }, { ...scan, serverProxy: undefined as never }), /remoteProxy/)
})

test('an export has no server, so a server page is left to the browser', () => {
  const root = tree({
    'app/a/page.tsx': 'export const load = () => 1\n',
    'app/b/page.tsx': "export const render = 'static'\nexport const load = () => 1\n",
  })
  const scan = scanRoutes(path.join(root, 'app'))
  const entry = path.join(root, '.synjs')
  const standalone = generateEntry(scan, entry, { side: 'server' })
  assert.match(standalone, /pattern: "\/a",.*mode: "server"/)
  const exported = generateEntry(scan, entry, { side: 'server', exported: true })
  assert.match(exported, /pattern: "\/a", page: \(\) => Promise\.resolve\(\{ default: \(\) => null \}\).*mode: "browser"/)
  assert.match(exported, /pattern: "\/b", page: \(\) => import.*mode: "static"/)
})
