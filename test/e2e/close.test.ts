import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'

test('the dev server closes while a build runs', () => {
  // In a process of its own, as one that hangs can only be killed.
  const script = path.resolve(import.meta.dirname, '../helpers/run-close.ts')
  const { stdout, stderr } = spawnSync(process.execPath, [script], { encoding: 'utf8', timeout: 30_000, killSignal: 'SIGKILL' })
  assert.equal(stdout.match(/^closed$/gm)?.length, 3, stdout + stderr)
})
