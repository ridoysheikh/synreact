import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PageModule } from '../src/runtime/manifest.ts'
import { fixedHeaders, routeHeaders } from '../src/runtime/response-headers.ts'

const module = (headers?: PageModule['headers']): PageModule => ({ default: () => null, headers })
const context = { data: 'D', params: { id: '7' }, url: new URL('http://site.test/a') }

test('merges the headers of the layouts and the page, and what is deeper wins', () => {
  const headers = routeHeaders(
    [
      module({ 'x-a': 'layout', 'x-b': 'layout' }),
      module(),
      module(({ data, params }) => ({ 'x-b': `page ${data} ${params.id}` })),
    ],
    context,
  )
  assert.deepEqual([...headers], [['x-a', 'layout'], ['x-b', 'page D 7']])
})

test('a mistake in one module leaves the others', () => {
  const real = console.error
  console.error = () => {}
  try {
    const headers = routeHeaders(
      [module({ 'x-a': '1' }), module(() => { throw new Error('no') }), module({ 'bad name': 'x' }), module({ 'x-b': '2' })],
      context,
    )
    assert.deepEqual([...headers], [['x-a', '1'], ['x-b', '2']])
  } finally {
    console.error = real
  }
})

test('a host gets the fixed headers, and is told of a function', () => {
  assert.deepEqual(fixedHeaders([module({ 'x-a': '1' }), module(() => ({ 'x-b': '2' })), module({ 'x-c': '3' })]), {
    headers: { 'x-a': '1', 'x-c': '3' },
    dynamic: true,
  })
  assert.deepEqual(fixedHeaders([module()]), { headers: {}, dynamic: false })
})
