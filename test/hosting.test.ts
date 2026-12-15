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
  assert.match(nginx, /try_files \$uri \$1\.html \/_shell\.html =404;/)
  assert.match(nginx, /location \/ \{ try_files \$uri =404; \}/)
})

test('writes a _redirects line per pattern', () => {
  const { redirects } = hostRules(['/', '/about', '/done', '/products/[id]', '/docs/[[...slug]]'], ['done.html'])
  assert.deepEqual(redirects.trim().split('\n'), [
    '/_synjs/* /404.html 404',
    '/about /_shell.html 200',
    '/products/:id /_shell.html 200',
    '/docs /_shell.html 200',
    '/docs/* /_shell.html 200',
  ])
})

// Cloudflare follows a rule even where a file answers the same address.
test('leaves out a _redirects rule that would hide a built file', () => {
  const rules = (patterns: string[], files: string[]) => hostRules(patterns, files).redirects.trim().split('\n').slice(1)
  const files = ['_synjs/client.js', 'about.html', 'products/1.html', 'robots.txt', 'index.html', 'blog/index.html']
  assert.deepEqual(rules(['/about', '/products/[id]', '/users/[id]', '/blog'], files), ['/users/:id /_shell.html 200'])
  // Scripts are two parts deep, and a catch-all matches everything.
  assert.deepEqual(rules(['/[a]/[b]', '/[[...rest]]'], ['_synjs/client.js']), [])
  assert.deepEqual(rules(['/[page]'], ['_synjs/client.js']), ['/:page /_shell.html 200'])
  assert.deepEqual(hostRules(['/about', '/products/[id]', '/users/[id]'], files).hiding, ['/products/[id]'])
})

test('nginx looks for the prerendered page without the trailing slash', () => {
  const captured = (pattern: string, url: string) => location(pattern).exec(url)?.[1]
  assert.equal(captured('/products/[id]', '/products/7/'), '/products/7')
  assert.equal(captured('/docs/[...slug]', '/docs/a/b/'), '/docs/a/b')
  assert.equal(captured('/docs/[[...slug]]', '/docs/'), '/docs')
  assert.match(hostRules(['/']).nginx, /try_files \/index\.html \/_shell\.html =404;/)
})

test('gives a host the fixed headers of a route', () => {
  const { headers, nginx } = hostRules(['/', '/products/[id]', '/docs/[[...slug]]', '/about'], [], {
    '/': { 'x-a': '1' },
    '/products/[id]': { 'x-frame-options': 'DENY', 'x-note': 'say "hi"' },
    '/docs/[[...slug]]': { 'x-b': '2' },
    '/about': {},
  })
  assert.equal(
    headers,
    '/\n  x-a: 1\n/products/:id\n  x-frame-options: DENY\n  x-note: say "hi"\n/docs\n  x-b: 2\n/docs/*\n  x-b: 2\n',
  )
  assert.match(nginx, /location = \/ \{ add_header x-a "1" always; try_files/)
  assert.match(nginx, /location ~ "[^"]+" \{ add_header x-frame-options "DENY" always; add_header x-note "say \\"hi\\"" always; try_files/)
  assert.doesNotMatch(hostRules(['/a']).headers, /./)
})
