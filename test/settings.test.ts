import assert from 'node:assert/strict'
import { test } from 'node:test'
import { securityHeaders, siteSettings } from '../src/settings.ts'

test('security headers are there unless the config turns them off', () => {
  assert.deepEqual(Object.keys(securityHeaders(siteSettings({}))), ['x-content-type-options', 'referrer-policy', 'x-frame-options'])
  assert.deepEqual(securityHeaders(siteSettings({ securityHeaders: false })), {})
})

test('cache settings have defaults, take the config, and survive being read again', () => {
  const defaults = siteSettings({})
  assert.deepEqual(defaults.pages, { revalidate: undefined, max: 200 })
  assert.deepEqual(defaults.images, { revalidate: 86_400, cacheMB: 500 })
  const set = siteSettings({ pages: { revalidate: 60, max: 10 }, images: { revalidate: 30, cacheMB: 50, quality: 80 } })
  assert.deepEqual([set.pages, set.images], [{ revalidate: 60, max: 10 }, { revalidate: 30, cacheMB: 50 }])
  // As a build hands them to its server.
  assert.deepEqual(siteSettings(JSON.parse(JSON.stringify(set))), set)
})

test('a cache setting that is not a number of zero or more is named', () => {
  assert.throws(() => siteSettings({ pages: { revalidate: '60' as never } }), /pages\.revalidate/)
  assert.throws(() => siteSettings({ images: { cacheMB: -1 } }), /images\.cacheMB/)
})
