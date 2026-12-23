import assert from 'node:assert/strict'
import { test } from 'node:test'
import { routesManifest } from '../src/hosting.ts'

test('lists the routes in order, with the fixed headers of those that have any', () => {
  const manifest = routesManifest(['/', '/products/[id]', '/about'], { '/products/[id]': { 'x-frame-options': 'DENY' }, '/about': {} }, { 'x-all': '1' })
  assert.deepEqual(manifest, {
    shell: '/_shell.html',
    notFound: '/404.html',
    assets: '/_synreact/',
    headers: { 'x-all': '1' },
    routes: [{ pattern: '/' }, { pattern: '/products/[id]', headers: { 'x-frame-options': 'DENY' } }, { pattern: '/about' }],
  })
})
