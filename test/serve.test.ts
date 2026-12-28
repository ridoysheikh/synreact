import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import v8 from 'node:v8'
import { serve } from '../src/serve.ts'

const site = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synreact-serve-'))
  fs.writeFileSync(path.join(dir, 'assets.json'), '{"scripts":[],"styles":{},"preloads":{}}')
  process.env.PORT = '0'
  process.env.HOST = '127.0.0.1'
  return dir
}

test('a redirect the server cannot read does not take it down', async () => {
  const dir = site()
  const server = await serve(dir, async () => ({ kind: 'redirect', location: 'http://[' }))
  const get = () => fetch(`http://127.0.0.1:${server.port}/`, { signal: AbortSignal.timeout(3000) })
  try {
    assert.equal((await get()).status, 500)
    assert.equal((await get()).status, 500)
  } finally {
    server.close()
    fs.rmSync(dir, { recursive: true })
  }
})

test('a redirect to a path that starts with two slashes stays on the site', async () => {
  const dir = site()
  const server = await serve(dir, async (url) => ({ kind: 'redirect', location: `${url.origin}//other.test/a` }))
  const origin = `http://127.0.0.1:${server.port}`
  try {
    const response = await fetch(origin, { redirect: 'manual' })
    assert.equal(new URL(response.headers.get('location')!, origin).origin, origin)
  } finally {
    server.close()
    fs.rmSync(dir, { recursive: true })
  }
})

test('a running server does not let V8 grow its young space for a burst of requests', async () => {
  const dir = site()
  const server = await serve(dir, async () => ({ kind: 'shell', status: 200 }))
  // Short-lived objects in number, some still alive when collected, as under many requests.
  let kept: object[] = []
  let largest = 0
  for (let i = 0; i < 3_000_000; i++) {
    kept.push({ i, text: `request ${i}` })
    if (kept.length === 20_000) {
      kept = []
      const young = v8.getHeapSpaceStatistics().find((space) => space.space_name === 'new_space')!
      largest = Math.max(largest, young.space_size)
    }
  }
  server.close()
  fs.rmSync(dir, { recursive: true })
  assert.ok(largest <= 16 * 1024 * 1024, `young space grew to ${largest / 1024 / 1024} MB`)
})

test('a rendered page is compressed for a browser that takes it, and keeps its own vary', async () => {
  const dir = site()
  const text = 'tea '.repeat(1000)
  const server = await serve(dir, async () => ({
    kind: 'page', status: 200, pattern: '/', lang: 'en', head: '', payload: { path: '/', search: '' },
    body: new Response(text).body!, headers: new Headers({ vary: 'cookie' }),
  }))
  const get = async (accept: string) => {
    const response = await fetch(`http://127.0.0.1:${server.port}/`, { headers: { 'accept-encoding': accept } })
    const { headers } = response
    return { encoding: headers.get('content-encoding'), vary: headers.get('vary'), body: await response.text() }
  }
  try {
    const [small, plain] = [await get('gzip'), await get('identity')]
    assert.deepEqual([small.encoding, plain.encoding], ['gzip', null])
    assert.deepEqual([small.vary, plain.vary], ['cookie, accept-encoding', 'cookie, accept-encoding'])
    assert.ok(small.body.includes(text))
    assert.equal(small.body, plain.body)
  } finally {
    server.close()
    fs.rmSync(dir, { recursive: true })
  }
})
