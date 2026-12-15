import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { provideJar, type Jar } from '../src/runtime/cookies.ts'
import { useCookie, useLocalStorage, useMediaQuery, useOnline, useSessionStorage } from '../src/runtime/hooks.ts'

afterEach(() => provideJar(() => undefined))
const jarOf = (request: Record<string, string> = {}): Jar => ({ request, response: new Headers(), state: new Map() })
const html = (use: () => unknown) => renderToString(createElement(() => String(use()))).replaceAll('<!-- -->', '')

test('browser hooks render on the server without a browser', () => {
  assert.equal(html(() => useLocalStorage('a', 'initial')[0]), 'initial')
  assert.equal(html(() => useSessionStorage('a', 7)[0]), '7')
  assert.equal(html(() => useMediaQuery('(min-width: 600px)')), 'false')
  assert.equal(html(() => useMediaQuery('(min-width: 600px)', true)), 'true')
  assert.equal(html(() => useOnline()), 'true')
})

test('useCookie reads the cookie of the request being rendered', () => {
  provideJar(() => jarOf({ theme: 'dark' }))
  assert.equal(html(() => useCookie('theme')[0]), 'dark')
  assert.equal(html(() => useCookie('other')[0]), 'undefined')
})
