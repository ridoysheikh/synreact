import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { startChrome, until } from '../helpers/chrome.ts'
import { nginxConf } from '../helpers/nginx.ts'
import { click, hydrated, openSite, project, text } from '../helpers/site.ts'

let out: string
let container: string
let origin: string
let chrome: Awaited<ReturnType<typeof startChrome>>
const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim()

before(async () => {
  out = await buildSite(project, { static: true })
  const conf = path.join(out, '../nginx.test.conf')
  fs.writeFileSync(conf, nginxConf(out))
  container = docker(
    'run', '-d', '--rm', '-p', '127.0.0.1::80',
    '-v', `${out}:/usr/share/nginx/html:ro`,
    '-v', `${conf}:/etc/nginx/conf.d/default.conf:ro`,
    'nginx:alpine',
  )
  origin = `http://${docker('port', container, '80')}`
  await until(async () => (await fetch(origin).catch(() => null))?.ok === true)
  chrome = await startChrome()
})
after(async () => {
  await chrome?.close()
  if (container) docker('stop', container)
})

const see = async (page: { run(e: string): Promise<unknown> }, expression: string, wanted: unknown) => {
  await until(async () => (await page.run(expression)) === wanted, 5000)
  assert.equal(await page.run(expression), wanted)
}

test('on Nginx an unknown id opens directly and by a link', async () => {
  assert.equal((await fetch(`${origin}/products/999`)).status, 200)
  const direct = await chrome.open(`${origin}/products/999`)
  await see(direct, text('h1'), 'PRODUCT_PAGE 999')

  const home = await chrome.open(`${origin}/`)
  await see(home, hydrated, true)
  await home.run(click('#deep'))
  await see(home, text('h1'), 'PRODUCT_PAGE 8')
  assert.deepEqual([...direct.errors, ...home.errors], [])
})

test('Nginx answers 404 for unknown URLs and a real file before a route', async () => {
  const missing = await fetch(`${origin}/nope`)
  assert.equal(missing.status, 404)
  assert.match(await missing.text(), /id="root"/)
  assert.equal(await (await fetch(`${origin}/files/readme.txt`)).text(), 'a real file\n')
  assert.match(await (await fetch(`${origin}/files/other`)).text(), /id="root"/)
})

test('on Nginx a prerendered page arrives rendered, and works with any query', async () => {
  for (const url of ['/products/1', '/products/1/', '/products/1?tab=info'])
    assert.match(await (await fetch(origin + url)).text(), /PRODUCT_PAGE (<!-- -->)?1/, url)
  assert.match(await (await fetch(`${origin}/once/`)).text(), /Rendered <!-- -->1/)
  assert.match(await (await fetch(`${origin}/products/999`)).text(), /<div id="root"><\/div>/)
  const page = await chrome.open(`${origin}/products/1?tab=info`)
  await see(page, text('#tab'), 'info')
  await see(page, text('h1'), 'PRODUCT_PAGE 1')
  assert.deepEqual(page.errors, [])
})

// These rebuild, so they come after the Nginx tests.
test('copies the files of public/ and refuses ones it would overwrite', async () => {
  const own = path.join(project, 'public/_redirects')
  const page = path.join(project, 'public/index.html')
  try {
    fs.writeFileSync(own, '/old-blog/* /blog/:splat 301')
    const built = await buildSite(project, { static: true })
    assert.equal(fs.readFileSync(path.join(built, '_redirects'), 'utf8'), '/old-blog/* /blog/:splat 301')
    fs.writeFileSync(page, 'mine')
    await assert.rejects(buildSite(project, { static: true }), /public\/index\.html/)
  } finally {
    fs.rmSync(own, { force: true })
    fs.rmSync(page, { force: true })
  }
})

test('an app build has one page, its platform, and no host rules', async () => {
  const app = await buildSite(project, { app: 'android' })
  const files = fs.readdirSync(app)
  assert.deepEqual(files.filter((f) => ['404.html', 'routes.json'].includes(f)), [])
  assert.ok(files.includes('index.html') && files.includes('files'))
  const site = await openSite(app)
  try {
    const page = await site.visit('/')
    await page.see(text('#platform'), 'android')
  } finally {
    await site.close()
  }
})
