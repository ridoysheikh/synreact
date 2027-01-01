import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { cookies, cookieText, cookiesOf, provideJar, type Jar } from '../src/runtime/cookies.ts'

afterEach(() => provideJar(() => undefined))

test('reads a cookie header, and writes a cookie as Set-Cookie wants it', () => {
  assert.deepEqual(cookiesOf('a=1; user=ann%20b; broken; c=%zz'), { a: '1', user: 'ann b', c: '%zz' })
  assert.equal(cookieText('a', 'x y'), 'a=x%20y; Path=/')
  assert.equal(
    cookieText('s', '1', { path: '/p', domain: 'x.test', maxAge: 60.9, sameSite: 'lax', secure: true, httpOnly: true, expires: new Date(0) }),
    's=1; Path=/p; Domain=x.test; Max-Age=60; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax; Secure; HttpOnly',
  )
  assert.throws(() => cookieText('a b', '1'), /cannot be the name/)
})

test('of two cookies with one name, the one of the closest path counts', () => {
  assert.equal(cookiesOf('a=near; b=1; a=far').a, 'near')
})

test('a name that every object has is not a cookie', () => {
  const jar: Jar = { request: cookiesOf('a=1'), response: new Headers(), state: new Map() }
  provideJar(() => jar)
  assert.equal(cookies().get('constructor'), undefined)
  assert.equal(cookies().get('a'), '1')
})

test('on a server it reads the request, and what it sets goes in the response', () => {
  const jar: Jar = { request: { user: 'ann' }, response: new Headers(), state: new Map() }
  provideJar(() => jar)
  assert.equal(cookies().get('user'), 'ann')
  cookies().set('seen', '1', { httpOnly: true })
  cookies().delete('user')
  assert.deepEqual(cookies().all(), { seen: '1' })
  assert.deepEqual(jar.response.getSetCookie(), [
    'seen=1; Path=/; HttpOnly',
    'user=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ])
})

test('in the browser it uses document.cookie, and cannot set what only a server can', () => {
  const stored = new Map<string, string>()
  Object.assign(globalThis, {
    document: {
      get cookie() {
        return [...stored].map(([name, value]) => `${name}=${value}`).join('; ')
      },
      set cookie(text: string) {
        const [pair, ...rest] = text.split('; ')
        const [name, value] = pair!.split('=')
        if (rest.includes('Max-Age=0')) stored.delete(name!)
        else stored.set(name!, value!)
      },
    },
  })
  try {
    cookies().set('a', 'x y')
    assert.equal(cookies().get('a'), 'x y')
    cookies().delete('a')
    assert.deepEqual(cookies().all(), {})
    assert.throws(() => cookies().set('a', '1', { httpOnly: true }), /httpOnly/)
  } finally {
    delete (globalThis as { document?: unknown }).document
  }
})

test('where there is no request, as in a build, it reads nothing and refuses to set', () => {
  assert.equal(cookies().get('a'), undefined)
  assert.throws(() => cookies().set('a', '1'), /no request/)
})
