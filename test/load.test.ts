import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFetch } from '../src/runtime/load.ts'
import { platform } from '../src/runtime/platform.ts'

async function requested(apiBase: string | undefined, input: string) {
  const real = globalThis.fetch
  let url = ''
  globalThis.fetch = async (u) => ((url = String(u)), new Response())
  try {
    await createFetch(apiBase)(input)
  } finally {
    globalThis.fetch = real
  }
  return url
}

test('adds the API base to paths only', async () => {
  assert.equal(await requested('https://api.test', '/a'), 'https://api.test/a')
  assert.equal(await requested('https://api.test/v1/', '/a'), 'https://api.test/v1/a')
  assert.equal(await requested('https://api.test', 'https://other.test/a'), 'https://other.test/a')
  assert.equal(await requested('https://api.test', '//cdn.test/a'), '//cdn.test/a')
  assert.equal(await requested(undefined, '/a'), '/a')
})

test('tells of a path the server cannot resolve', async () => {
  const told: string[] = []
  const real = globalThis.fetch
  globalThis.fetch = async () => new Response()
  try {
    await createFetch(undefined, (path) => told.push(path))('/a')
    await createFetch(undefined, (path) => told.push(path))('https://api.test/b')
    await createFetch('https://api.test', (path) => told.push(path))('/c')
    await createFetch('https://api.test', (path) => told.push(path))('d.json')
  } finally {
    globalThis.fetch = real
  }
  assert.deepEqual(told, ['/a', 'd.json'])
})

test('the platform is web unless a build sets it', () => {
  assert.equal(platform, 'web')
})
