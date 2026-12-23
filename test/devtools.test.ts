import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseAnsi } from '../src/runtime/devtools/ansi.ts'
import { cornerMoves, nearestCorner, speed } from '../src/runtime/devtools/drag.ts'
import { rows } from '../src/runtime/devtools/events.ts'
import { formatArgs } from '../src/runtime/devtools/format.ts'
import { addIssue, buildIssue, consoleIssue, label, thrownIssue, type Issue } from '../src/runtime/devtools/issues.ts'
import { readPreferences, shortcutOf } from '../src/runtime/devtools/preferences.ts'
import { parseStack } from '../src/runtime/devtools/stack.ts'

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

test('stacks of every browser become frames', () => {
  const chrome = `TypeError: no
    at boom (http://localhost:3000/_synreact/a.js?id=%255Bproject%255D/page.tsx+(ecmascript):11:9)
    at http://localhost:3000/_synreact/b.js:1:2
    at async load (http://localhost:3000/_synreact/b.js:3:4)
    at Array.map (<anonymous>)`
  assert.deepEqual(parseStack(chrome), [
    { name: 'boom', file: 'http://localhost:3000/_synreact/a.js?id=%255Bproject%255D/page.tsx+(ecmascript)', line: 11, column: 9 },
    { name: '<unknown>', file: 'http://localhost:3000/_synreact/b.js', line: 1, column: 2 },
    { name: 'load', file: 'http://localhost:3000/_synreact/b.js', line: 3, column: 4 },
    { name: 'Array.map' },
  ])
  assert.deepEqual(parseStack('boom@http://localhost/a.js:1:2\n@http://localhost/a.js:3:4'), [
    { name: 'boom', file: 'http://localhost/a.js', line: 1, column: 2 },
    { name: '<unknown>', file: 'http://localhost/a.js', line: 3, column: 4 },
  ])
})

test('console arguments read as in the console', () => {
  const ring: Record<string, unknown> = {}
  ring.self = ring
  assert.equal(formatArgs(['%s is %d%%, %o', 'a', 1.5, { b: 'c' }, 'rest']), 'a is 1%, { b: "c" } rest')
  assert.equal(formatArgs(['%ccoloured', 'color:red']), 'coloured')
  assert.equal(formatArgs([[1, 'a'], new Map([['k', 1]]), new TypeError('no'), null, undefined]), '[1, "a"] Map(1) { k: 1 } TypeError: no null undefined')
  assert.equal(formatArgs([ring]), '{ self: [Circular] }')
  assert.equal(formatArgs([{ a: { b: { c: 1 } } }]), '{ a: { b: {…} } }')
  assert.equal(formatArgs([{ get now() { throw new Error('ran') } }]), '{ now: [Getter] }')
})

test('text for a terminal becomes coloured pieces', () => {
  assert.deepEqual(parseAnsi('a\u001b[31m\u001b[1mb\u001b[22mc\u001b[39md\u001b[90me\u001b[0mf'), [
    { text: 'a' }, { text: 'b', colour: 'red', bold: true }, { text: 'c', colour: 'red' }, { text: 'd' }, { text: 'e', colour: 'grey' }, { text: 'f' },
  ])
})

test('issues are named by where they come from', () => {
  assert.equal(label(thrownIssue(new TypeError('x'), false, 0)), 'Runtime TypeError')
  assert.equal(label(consoleIssue(['x'], [], 0)), 'Console Error')
  assert.equal(label(buildIssue('./app/page.tsx:1:2\nno', 0)), 'Build Error')
  assert.equal(thrownIssue('plain', false, 0).message, 'plain')
})

test('the same error is one issue, and one that a boundary reports too is not of the console', () => {
  const error = new Error('x')
  const logged = consoleIssue(['%o\n\n%s\n\n%s\n', error, 'The above error occurred in <A>.', 'More'], [], 1)
  assert.equal(logged.message, 'x')
  let issues: Issue[] = addIssue(addIssue([], logged), { ...logged, at: 2 })
  assert.equal(issues.length, 1)
  issues = addIssue(issues, thrownIssue(error, true, 3))
  assert.deepEqual([issues.length, issues[0]!.kind, issues[0]!.fatal, issues[0]!.at], [1, 'runtime', true, 3])
  assert.equal(addIssue(issues, thrownIssue(new Error('y'), false, 4)).length, 2)
})

test('causes are listed, and end', () => {
  const inner = new Error('inner')
  const outer = new Error('outer', { cause: inner })
  inner.cause = outer
  assert.equal(thrownIssue(outer, false, 0).causes[0]!.message, 'inner')
  assert.equal(thrownIssue(outer, false, 0).causes.length, 5)
  assert.deepEqual(thrownIssue(new AggregateError([inner, 'b'], 'all'), false, 0).causes.slice(0, 2).map((cause) => cause.message), ['inner', 'b'])
})

test('a hydration mismatch is told apart from its difference', () => {
  const issue = thrownIssue(new Error("Hydration failed because …:\n\nhttps://react.dev/link/hydration-mismatch\n\n  <p>\n+   browser\n-   server\n"), false, 0)
  assert.equal(label(issue), 'Recoverable Error')
  assert.equal(issue.message, 'Hydration failed because …:')
  assert.equal(issue.diff, '  <p>\n+   browser\n-   server')
})

test('a build error has its place, what is wrong and the lines around it', () => {
  const issue = buildIssue('./app/page.tsx:4:8\nUnexpected \u001b[31mtoken\u001b[39m\n  3 | a\n> 4 | b\n\n', 0)
  assert.deepEqual(issue.place, { name: '', file: './app/page.tsx', line: 4, column: 8 })
  assert.equal(issue.message, 'Unexpected token')
  assert.equal(issue.code, '  3 | a\n> 4 | b')
  assert.deepEqual([buildIssue('Out of disk', 0).message, buildIssue('Out of disk', 0).place], ['Out of disk', undefined])
})

test('a badge goes to the corner it is nearest to, or is thrown at', () => {
  const moves = cornerMoves('bottom-left', { x: 1000, y: 700 })
  assert.deepEqual(moves['top-right'], { x: 1000, y: -700 })
  const still = { x: 0, y: 0 }
  assert.equal(nearestCorner({ x: 100, y: -50 }, still, moves), 'bottom-left')
  assert.equal(nearestCorner({ x: 600, y: -400 }, still, moves), 'top-right')
  assert.equal(nearestCorner({ x: 100, y: 0 }, { x: 900, y: 0 }, moves), 'bottom-right')
  assert.deepEqual(speed([{ x: 0, y: 0, t: 0 }, { x: 10, y: -5, t: 10 }]), { x: 1000, y: -500 })
  assert.deepEqual(speed([]), still)
})

test('preferences that are not ours are ignored', () => {
  const usual = { theme: 'system', corner: 'bottom-left', size: 'medium', shortcut: '' }
  for (const text of [null, 'not json', 'null', '{"theme":"pink","corner":3}']) assert.deepEqual(readPreferences(text), usual)
  assert.deepEqual(readPreferences('{"corner":"top-right"}'), { ...usual, corner: 'top-right' })
})

test('a shortcut needs a key that typing does not press', () => {
  const keys = { key: 'k', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }
  assert.equal(shortcutOf(keys), '')
  assert.equal(shortcutOf({ ...keys, key: 'Control', ctrlKey: true }), '')
  assert.equal(shortcutOf({ ...keys, ctrlKey: true, shiftKey: true }), 'Ctrl+Shift+K')
})
