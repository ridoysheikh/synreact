import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { project } from '../helpers/site.ts'

const added = path.join(project, 'app/zz')
const add = (file: string, source: string) => {
  fs.rmSync(added, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(path.join(added, file)), { recursive: true })
  fs.writeFileSync(path.join(added, file), source)
}
after(() => fs.rmSync(added, { recursive: true, force: true }))

test('writes HTML for fixed routes and staticParams, and leaves the rest to the shell', async () => {
  const out = await buildSite(project, { static: true })
  const read = (file: string) => fs.readFileSync(path.join(out, file), 'utf8')
  const exists = (file: string) => fs.existsSync(path.join(out, file))
  assert.match(read('index.html'), /SynReact home/)
  for (const [name, lang] of [['index', 'en-GB'], ['_shell', 'en-GB'], ['seo/child', 'de']]) assert.ok(read(`${name}.html`).includes(`<html lang="${lang}">`), name)
  assert.match(read('libs.html'), /Count <!-- -->0.*First tab/s)
  assert.match(read('products/1.html'), /PRODUCT_PAGE (<!-- -->)?1.*id="synreact-data"/s)
  assert.match(read('_shell.html'), /<div id="root"><\/div><div id="synreact-loader"><p id="boot">Starting<\/p><\/div>/)
  assert.doesNotMatch(read('index.html'), /synreact-loader/)
  for (const file of ['hidden.html', 'products/[id].html']) assert.ok(!exists(file), file)
  // A page the browser renders has its own shell, which names its code.
  for (const file of ['server.html', 'missing.html', 'old.html', 'local.html', 'data.html', 'relative.html', 'stream.html']) {
    assert.match(read(file), /<div id="root"><\/div>.*<link rel="preload" as="script"/s, file)
    assert.doesNotMatch(read(file), /synreact-data/, file)
  }
  assert.doesNotMatch(read('_shell.html'), /rel="preload"/)
  assert.equal(read('404.html'), read('_shell.html'))
  const manifest = JSON.parse(read('../routes.json'))
  const routes = manifest.routes.map((r: { pattern: string }) => r.pattern)
  assert.deepEqual([manifest.shell, manifest.notFound, manifest.assets], ['/_shell.html', '/404.html', '/_synreact/'])
  assert.equal(manifest.headers['x-frame-options'], 'SAMEORIGIN')
  // An export has no server, so a page that would render on one is left to the browser, and the shell serves it.
  for (const pattern of ['/products/[id]', '/missing', '/server']) assert.ok(routes.includes(pattern), pattern)
  // A host gets the fixed headers. The child's function needs a request, so only the layout's are there.
  const header = (pattern: string) => manifest.routes.find((r: { pattern: string }) => r.pattern === pattern).headers
  assert.deepEqual(header('/seo'), { 'x-seo': 'layout', 'x-both': 'layout' })
  assert.deepEqual(header('/seo/child'), { 'x-seo': 'layout', 'x-both': 'layout' })
})

test('a failing load stops the build, and no half-written site is left', async () => {
  add('page.tsx', "export const render = 'static'\nexport const load = () => { throw new Error('API is down') }\nexport default () => null\n")
  await assert.rejects(buildSite(project, { static: true }), /\/zz.*API is down.*render = 'browser'/s)
  assert.ok(!fs.existsSync(path.join(project, 'dist/static')))
})

test('a static page with a load is baked, and a server page is left to the browser', async () => {
  add('page.tsx', "export const render = 'static'\nexport const load = () => 'BAKED_DATA'\nexport default ({ data }) => <p>{data}</p>\n")
  fs.mkdirSync(path.join(added, 'later'))
  fs.writeFileSync(path.join(added, 'later/page.tsx'), "export const load = () => 'LATE_DATA'\nexport default ({ data }) => <p>{data}</p>\n")
  const out = await buildSite(project, { static: true })
  assert.match(fs.readFileSync(path.join(out, 'zz.html'), 'utf8'), /BAKED_DATA/)
  assert.doesNotMatch(fs.readFileSync(path.join(out, 'zz/later.html'), 'utf8'), /LATE_DATA/)
  assert.ok(JSON.parse(fs.readFileSync(path.join(out, '../routes.json'), 'utf8')).routes.some((r: { pattern: string }) => r.pattern === '/zz/later'))
})

test('a static page whose load cannot run at build time stops the build', async () => {
  add('page.tsx', "export const render = 'static'\nexport const load = ({ fetch }) => fetch('x.txt')\nexport default () => null\n")
  await assert.rejects(buildSite(project, { static: true }), /\/zz: load\(\) fetches "x\.txt".*render = 'browser'/s)
})

test('staticParams that would write outside the site stop the build', async () => {
  add('[id]/page.tsx', "export const staticParams = () => [{ id: '..' }]\nexport default () => null\n")
  await assert.rejects(buildSite(project, { static: true }), /\/zz\/\[id\]/)
  add('[id]/page.tsx', "export const staticParams = () => [{ id: 'a' }, { id: 'a' }]\nexport default () => null\n")
  await assert.rejects(buildSite(project, { static: true }), /zz\/a\.html/)
})
