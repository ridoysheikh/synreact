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

test('the server entry registers the same routes', () => {
  const root = tree(['app/page.tsx'])
  const source = generateEntry(scanRoutes(path.join(root, 'app')), path.join(root, '.synjs'), { side: 'server' })
  assert.match(source, /^import \{ register \} from 'synjs\/server'/)
  assert.match(source, /^register\(\{\n  routes:/m)
  assert.match(source, /page: \(\) => import\("\.\.\/app\/page\.tsx"\)/)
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
