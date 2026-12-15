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
  assert.match(nginx, /try_files \$uri \/index\.html;/)
  assert.match(nginx, /location \/ \{ try_files \$uri =404; \}/)
})

test('writes a _redirects line per pattern', () => {
  const { redirects } = hostRules(['/', '/about', '/products/[id]', '/docs/[[...slug]]'])
  assert.deepEqual(redirects.trim().split('\n'), [
    '/_synjs/* /404.html 404',
    '/about /index.html 200',
    '/products/:id /index.html 200',
    '/docs /index.html 200',
    '/docs/* /index.html 200',
  ])
})
