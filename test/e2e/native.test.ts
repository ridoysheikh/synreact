import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { click, openSite, project, text, type Site } from '../helpers/site.ts'

let site: Site

before(async () => {
  site = await openSite(await buildSite(project, { app: 'android' }))
})
after(() => site?.close())

test('an app leaves out the pages that are not for it, and opens on its entry page', async () => {
  const home = await site.visit('/')
  await home.see('location.pathname', '/once')
  await home.see(text('h1'), 'Rendered 1 time')
  const phone = await site.visit('/phone')
  await phone.see(text('h1'), 'Phone only')
  const landing = await site.visit('/landing')
  await landing.see(text('h1'), 'Nothing here')
})

test('libraries work in an app, where the browser renders everything', async () => {
  const libs = await site.visit('/libs')
  await libs.run(click('#libs-inc'))
  await libs.see(text('#libs-count'), 'Count 1')
  assert.deepEqual(libs.errors, [])
})

test('the web build has the landing page and not the phone page', async () => {
  const out = await buildSite(project, { static: true })
  assert.ok(fs.existsSync(path.join(out, 'landing.html')))
  assert.ok(!fs.existsSync(path.join(out, 'phone.html')))
  assert.ok(!fs.readFileSync(path.join(out, '../routes.json'), 'utf8').includes('/phone'))
})
