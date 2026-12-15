import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import v8 from 'node:v8'
import { serve } from '../src/serve.ts'

test('a running server does not let V8 grow its young space for a burst of requests', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synjs-serve-'))
  fs.writeFileSync(path.join(dir, 'assets.json'), '{"scripts":[],"styles":{}}')
  process.env.PORT = '0'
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
