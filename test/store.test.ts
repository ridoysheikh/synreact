import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { provideJar, type Jar } from '../src/runtime/cookies.ts'
import { createStore } from '../src/runtime/store.ts'

afterEach(() => provideJar(() => undefined))
const jarOf = (request: Record<string, string> = {}): Jar => ({ request, response: new Headers(), state: new Map() })
const html = (use: () => unknown) => renderToString(createElement(() => String(use()))).replaceAll('<!-- -->', '')

test('a store belongs to the request, so one visitor never sees what another set', () => {
  const cart = createStore('cart', { items: 0 })
  const first = jarOf()
  const second = jarOf()
  provideJar(() => first)
  cart.set((current) => ({ items: current.items + 2 }))
  assert.equal(html(() => cart.use().items), '2')
  assert.deepEqual(Object.fromEntries(first.state), { cart: { items: 2 } })
  provideJar(() => second)
  assert.equal(html(() => cart.use().items), '0')
  assert.equal(second.state.size, 0)
})

test('a store kept in a cookie starts from the request, and sets the response', () => {
  const theme = createStore('theme', 'light', { persist: 'cookie' })
  const jar = jarOf({ theme: JSON.stringify('dark') })
  provideJar(() => jar)
  assert.equal(html(() => theme.use()), 'dark')
  theme.set('blue')
  assert.equal(html(() => theme.use()), 'blue')
  assert.match(jar.response.getSetCookie()[0]!, /^theme=%22blue%22; Path=\/; Max-Age=31536000$/)
})

test('a store cannot be set where there is no request, as in a build', () => {
  const store = createStore('x', 1)
  assert.equal(store.get(), 1)
  assert.throws(() => store.set(2), /no request/)
})
