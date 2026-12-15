import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { AppManifest } from '../src/runtime/manifest.ts'
import { runProxy } from '../src/runtime/proxy.ts'
import { notFound, redirect, Redirect, rewrite } from '../src/runtime/signals.ts'

type Fn = (context: any) => unknown
const app = (proxy?: Fn, serverProxy?: Fn): AppManifest => ({
  routes: [],
  layouts: [],
  ...(proxy && { proxy: async () => ({ default: proxy }) }),
  ...(serverProxy && { serverProxy: async () => ({ default: serverProxy }) }),
})
const at = new URL('http://site.test/a?q=1')

test('carries on, rewrites, redirects, or says not found', async () => {
  assert.equal((await runProxy(app(), at)).target.href, at.href)
  assert.equal((await runProxy(app(() => rewrite('/b?x=2')), at)).target.href, 'http://site.test/b?x=2')
  assert.equal(((await runProxy(app(() => redirect('/c')), at)).thrown as Redirect).href, '/c')
  assert.ok((await runProxy(app(() => notFound()), at)).thrown)
  assert.match(String((await runProxy(app(() => rewrite('https://other.test/')), at)).thrown), /another site/)
})

test('runs the server proxy first, and only for a request', async () => {
  const seen: string[] = []
  const both = app(
    ({ url }) => void seen.push(`proxy ${url.pathname}`),
    ({ url, cookies, headers, responseHeaders }) => {
      seen.push(`server ${url.pathname} ${cookies.user} ${headers.get('x-in')}`)
      responseHeaders.append('set-cookie', 'a=1')
      rewrite('/b')
    },
  )
  const request = new Headers({ cookie: 'other=2; user=ann%20b', 'x-in': 'yes' })
  const result = await runProxy(both, at, request)
  assert.deepEqual(seen, ['server /a ann b yes', 'proxy /b'])
  assert.equal(result.target.pathname, '/b')
  assert.deepEqual([...result.headers!], [['set-cookie', 'a=1']])

  seen.length = 0
  await runProxy(both, at)
  assert.deepEqual(seen, ['proxy /a'])
})

test('sees a path as routes match it, however it is spelled', async () => {
  for (const spelled of ['/private/', '//private', '/%70rivate']) {
    let seen = ''
    const asked = new URL(`http://site.test${spelled}`)
    const { target } = await runProxy(app(({ url }) => void (seen = url.pathname)), asked)
    assert.equal(seen, '/private', spelled)
    assert.equal(target.href, asked.href, 'the address is not rewritten by being read')
  }
  let seen = ''
  await runProxy(app(({ url }) => void (seen = url.pathname)), new URL('http://site.test/a%2Fb/c%3Fd'))
  assert.equal(seen, '/a%2Fb/c%3Fd')
})
