import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { startDev } from '../../src/dev.ts'
import { startChrome, until } from '../helpers/chrome.ts'
import { serveAll } from '../helpers/serve.ts'
import { hydrated, project } from '../helpers/site.ts'

let chrome: Awaited<ReturnType<typeof startChrome>>
before(async () => (chrome = await startChrome()))
after(() => chrome?.close())

const ids = ['imported', 'public', 'filled']
// Each picture arrives and is drawn, and React took the page over without a complaint.
async function shows(address: string, resized: RegExp) {
  const page = await chrome.open(address)
  assert.ok(await until(async () => Boolean(await page.run(hydrated)), 20000), 'React took over')
  for (const id of ids) {
    const image = `document.querySelector('#${id}')`
    await page.run(`${image}.scrollIntoView()`)
    assert.ok(await until(async () => (await page.run(`${image}.naturalWidth > 0`)) === true, 20000), `${id} is drawn`)
    assert.match(String(await page.run(`${image}.currentSrc`)), resized, id)
  }
  assert.deepEqual(page.errors, [])
}

test('an imported image comes with its size, and CSS still takes its address', async () => {
  const out = await buildSite(project, { server: true })
  const code = fs.readFileSync(path.join(out, 'server.js'), 'utf8')
  assert.ok(/width:900,height:600/.test(code), 'the size is in the bundle')
  const styles = fs.readdirSync(out, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css'))
  const rule = styles.map((f) => fs.readFileSync(path.join(out, f), 'utf8')).join('')
  assert.ok(/background-image:url\(photo\.\w+\.png\)/.test(rule), 'CSS has the address')
})

test('a server build resizes, wherever its folder is taken', async () => {
  const built = await buildSite(project, { server: true })
  const away = fs.mkdtempSync(path.join(os.tmpdir(), 'synjs-away-'))
  fs.cpSync(built, away, { recursive: true })
  const server = spawn(process.execPath, ['index.js'], { cwd: away, env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1' } })
  let log = ''
  for (const stream of [server.stdout!, server.stderr!]) stream.on('data', (d) => (log += d))
  try {
    await until(() => /http:\/\/\S+:\d+/.test(log) || server.exitCode !== null)
    assert.equal(server.exitCode, null, log)
    await shows(`${log.match(/http:\/\/\S+:\d+/)![0]}/pictures`, /\/_synjs\/image\?url=/)
  } finally {
    server.kill()
    fs.rmSync(away, { recursive: true, force: true })
  }
})

test('the dev server resizes too', async () => {
  fs.rmSync(path.join(project, '.synjs/dev'), { recursive: true, force: true })
  const dev = await startDev(project)
  try {
    await shows(`http://localhost:${dev.port}/pictures`, /\/_synjs\/image\?url=/)
  } finally {
    await dev.close()
  }
})

test('a static build has every size ready, and asks no server', async () => {
  const out = await buildSite(project, { static: true })
  const addresses = fs.readFileSync(path.join(out, 'pictures.html'), 'utf8').match(/\/_synjs\/img\/[^\s"]+\.webp/g)!
  assert.ok(addresses.length > 5)
  for (const address of addresses) assert.ok(fs.existsSync(path.join(out, decodeURIComponent(address))), address)
  // A public/ image is named by its content, so that a changed one is not served from a cache.
  assert.ok(addresses.some((a) => /\/img\/\w+\/[0-9a-f]{8}\/hero%20image\.jpg\.webp$/.test(a)))
  const site = await serveAll(out)
  try {
    await shows(`${site.origin}/pictures`, /\/_synjs\/img\//)
  } finally {
    site.close()
  }
})

test('a server build with no image starts without sharp', async () => {
  const plain = path.join(project, '../zz-plain')
  const away = fs.mkdtempSync(path.join(os.tmpdir(), 'synjs-plain-'))
  let server: ReturnType<typeof spawn> | undefined
  try {
    fs.mkdirSync(path.join(plain, 'app'), { recursive: true })
    fs.writeFileSync(path.join(plain, 'app/page.tsx'), 'export default () => <h1>PLAIN</h1>\n')
    fs.cpSync(await buildSite(plain, { server: true }), away, { recursive: true })
    assert.equal(fs.existsSync(path.join(away, 'node_modules')), false)
    server = spawn(process.execPath, ['index.js'], { cwd: away, env: { PATH: process.env.PATH, PORT: '0', HOST: '127.0.0.1' } })
    let log = ''
    for (const stream of [server.stdout!, server.stderr!]) stream.on('data', (d) => (log += d))
    await until(() => /http:\/\/\S+:\d+/.test(log) || server!.exitCode !== null)
    assert.equal(server.exitCode, null, log)
    assert.match(await (await fetch(`${log.match(/http:\/\/\S+:\d+/)![0]}/`)).text(), /PLAIN/)
  } finally {
    server?.kill()
    fs.rmSync(plain, { recursive: true, force: true })
    fs.rmSync(away, { recursive: true, force: true })
  }
})
