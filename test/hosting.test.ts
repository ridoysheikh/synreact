import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hostRules } from '../src/hosting.ts'

const location = (pattern: string) => {
  const found = hostRules([pattern]).nginx.match(/location ~ "(.+)" \{/)
  return new RegExp(found![1]!)
}

test('nginx locations match the same URLs as the router', () => {
  const product = location('/products/[id]')
  assert.ok(product.test('/products/7') && product.test('/products/7/'))
  assert.ok(!product.test('/products') && !product.test('/products/7/x'))
  assert.ok(location('/docs/[...slug]').test('/docs/a/b') && !location('/docs/[...slug]').test('/docs'))
  assert.ok(location('/docs/[[...slug]]').test('/docs') && location('/docs/[[...slug]]').test('/docs/a'))
  assert.ok(!location('/a.b').test('/axb'))
  assert.ok(location('/').test('/') && !location('/').test('/x'))
})

test('nginx serves a real file before the app', () => {
  const { nginx } = hostRules(['/files/[name]'])
  assert.match(nginx, /location \^~ \/_synjs\/ \{ try_files \$uri =404; \}/)
  assert.match(nginx, /try_files \$uri \$1\.html \/_shell\.html;/)
  assert.match(nginx, /location \/ \{ try_files \$uri =404; \}/)
})

test('writes a _redirects line per pattern', () => {
  const { redirects } = hostRules(['/', '/about', '/done', '/products/[id]', '/docs/[[...slug]]'], new Set(['/done']))
  assert.deepEqual(redirects.trim().split('\n'), [
    '/_synjs/* /404.html 404',
    '/about /_shell.html 200',
    '/products/:id /_shell.html 200',
    '/docs /_shell.html 200',
    '/docs/* /_shell.html 200',
  ])
})

test('nginx looks for the prerendered page without the trailing slash', () => {
  const captured = (pattern: string, url: string) => location(pattern).exec(url)?.[1]
  assert.equal(captured('/products/[id]', '/products/7/'), '/products/7')
  assert.equal(captured('/docs/[...slug]', '/docs/a/b/'), '/docs/a/b')
  assert.equal(captured('/docs/[[...slug]]', '/docs/'), '/docs')
  assert.match(hostRules(['/']).nginx, /try_files \/index\.html \/_shell\.html;/)
})
