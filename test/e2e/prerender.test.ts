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
  assert.match(read('index.html'), /SynJS home/)
  assert.match(read('libs.html'), /Count <!-- -->0.*First tab/s)
  assert.match(read('products/1.html'), /PRODUCT_PAGE (<!-- -->)?1.*id="synjs-data"/s)
  assert.match(read('_shell.html'), /<div id="root"><\/div><div id="synjs-loader"><p id="boot">Starting<\/p><\/div>/)
  assert.doesNotMatch(read('index.html'), /synjs-loader/)
  for (const file of ['server.html', 'missing.html', 'hidden.html', 'old.html', 'local.html', 'data.html', 'relative.html']) assert.ok(!exists(file), file)
  const redirects = read('_redirects')
  // Would hide products/1.html on Cloudflare. 404.html, the shell, serves other ids there.
  assert.doesNotMatch(redirects, /^\/products/m)
  assert.equal(read('404.html'), read('_shell.html'))
  assert.match(redirects, /^\/missing \/_shell\.html 200$/m)
  // An export has no server, so a page that would render on one is left to the browser.
  assert.match(redirects, /^\/server \/_shell\.html 200$/m)
  // A host gets the fixed headers. The child's function needs a request, so only the layout's are there.
  assert.match(read('_headers'), /^\/seo\n {2}x-seo: layout\n {2}x-both: layout\n\/seo\/child\n {2}x-seo: layout\n {2}x-both: layout\n/m)
  assert.match(read('../nginx.conf'), /add_header x-seo "layout" always;/)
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
  assert.ok(!fs.existsSync(path.join(out, 'zz/later.html')))
  assert.match(fs.readFileSync(path.join(out, '_redirects'), 'utf8'), /^\/zz\/later \/_shell\.html 200$/m)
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
