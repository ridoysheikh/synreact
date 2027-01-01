import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keepRecent } from '../src/runtime/recent.ts'

test('keeps those set last, however many are set', () => {
  const map = new Map<string, number>()
  for (const [key, value] of [['a', 1], ['b', 2], ['c', 3]] as const) keepRecent(map, key, value, 3)
  // Set again, it is the newest.
  keepRecent(map, 'a', 4, 3)
  keepRecent(map, 'd', 5, 3)
  assert.deepEqual([...map], [['c', 3], ['a', 4], ['d', 5]])
  for (let i = 0; i < 1000; i++) keepRecent(map, `${i}`, i, 3)
  assert.equal(map.size, 3)
})
