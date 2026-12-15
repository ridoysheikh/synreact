import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { buildSite } from '../../src/build.ts'
import { project } from '../helpers/site.ts'

test('an imported image comes with its size, and CSS still takes its address', async () => {
  const out = await buildSite(project, { server: true })
  const code = fs.readFileSync(path.join(out, 'server.js'), 'utf8')
  assert.ok(/width:900,height:600/.test(code), 'the size is in the bundle')
  const styles = fs.readdirSync(out, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css'))
  const rule = styles.map((f) => fs.readFileSync(path.join(out, f), 'utf8')).join('')
  assert.ok(/background-image:url\(photo\.\w+\.png\)/.test(rule), 'CSS has the address')
})
