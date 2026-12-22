import assert from 'node:assert/strict'
import { test } from 'node:test'
import { messageOf, rows } from '../src/runtime/devtools.ts'

const base = { url: 'http://site.test/a/1', params: {}, pending: false }

test('the panel says which route is shown, how it renders and how long its load took', () => {
  const shown = rows({ ...base, pattern: '/a/[id]', mode: 'server', params: { id: '1', rest: ['x', 'y'] }, ms: 12.4 })
  assert.deepEqual(shown, [
    ['Route', '/a/[id]'],
    ['Render', 'server'],
    ['Params', 'id=1, rest=x/y'],
    ['Load', '12 ms'],
  ])
})

test('a page with no route, a pending load and a thrown error each say so', () => {
  assert.deepEqual(rows(base)[0], ['Route', 'no route matches'])
  assert.deepEqual(rows(base)[3], ['Load', 'not run here'])
  assert.deepEqual(rows({ ...base, pending: true })[3], ['Load', 'running'])
  assert.deepEqual(rows({ ...base, error: 'down' }).at(-1), ['Thrown', 'down'])
})

test('a rejection that is not an error is shown as text', () => {
  assert.equal(messageOf(new Error('x')), 'x')
  assert.equal(messageOf('plain'), 'plain')
})
