import assert from 'node:assert/strict'
import { test } from 'node:test'
import { securityHeaders, siteSettings } from '../src/settings.ts'

test('security headers are there unless the config turns them off', () => {
  assert.deepEqual(Object.keys(securityHeaders(siteSettings({}))), ['x-content-type-options', 'referrer-policy', 'x-frame-options'])
  assert.deepEqual(securityHeaders(siteSettings({ securityHeaders: false })), {})
})
