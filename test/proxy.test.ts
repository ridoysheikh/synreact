import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AppManifest } from '../src/runtime/manifest.ts'
import { runProxy } from '../src/runtime/proxy.ts'
import { notFound, redirect, rewrite } from '../src/runtime/signals.ts'

const app = (proxy?: (context: any) => unknown): AppManifest => ({
  routes: [],
  layouts: [],
  ...(proxy && { proxy: async () => ({ default: proxy }) }),
})
const at = new URL('http://site.test/a?q=1')
const request = new Headers()

test('carries on, rewrites, redirects, or says not found', async () => {
  assert.equal((await runProxy(app(), at, request)).target.href, at.href)
  assert.equal((await runProxy(app(() => rewrite('/b?x=2')), at, request)).target.href, 'http://site.test/b?x=2')
  assert.deepEqual((await runProxy(app(() => redirect('/c')), at, request)).stopped, { redirect: '/c' })
  assert.deepEqual((await runProxy(app(() => notFound()), at, request)).stopped, { notFound: true })
  const { stopped } = await runProxy(app(() => rewrite('https://other.test/')), at, request)
  assert.match(String((stopped as { error: unknown }).error), /another site/)
})

test('gets the request, and its response headers come back', async () => {
  const result = await runProxy(
    app(({ url, cookies, headers, responseHeaders }) => {
      responseHeaders.append('set-cookie', 'a=1')
      responseHeaders.set('x-seen', `${url.pathname} ${cookies.user} ${headers.get('x-in')}`)
    }),
    at,
    new Headers({ cookie: 'other=2; user=ann%20b', 'x-in': 'yes' }),
  )
  assert.deepEqual([...result.headers], [['set-cookie', 'a=1'], ['x-seen', '/a ann b yes']])
})

test('sees a path as routes match it, however it is spelled', async () => {
  for (const spelled of ['/private/', '//private', '/%70rivate']) {
    let seen = ''
    const asked = new URL(`http://site.test${spelled}`)
    const { target } = await runProxy(app(({ url }) => void (seen = url.pathname)), asked, request)
    assert.equal(seen, '/private', spelled)
    assert.equal(target.href, asked.href, 'the address is not rewritten by being read')
  }
  let seen = ''
  await runProxy(app(({ url }) => void (seen = url.pathname)), new URL('http://site.test/a%2Fb/c%3Fd'), request)
  assert.equal(seen, '/a%2Fb/c%3Fd')
})
