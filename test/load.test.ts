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

test('the platform is web unless a build sets it', () => {
  assert.equal(platform, 'web')
})
