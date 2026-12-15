import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'
import { tree } from './helpers/files.ts'

const cli = path.resolve(import.meta.dirname, '../src/cli.ts')
const synjs = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })

test('--release belongs to an app build, and is refused elsewhere instead of being ignored', () => {
  const dir = tree([])
  for (const args of [['build', '--release', dir], ['build', '--static', '--release', dir]]) {
    const run = synjs(...args)
    assert.equal(run.status, 1, args.join(' '))
    assert.match(run.stderr, /--release goes with --app/)
  }
})

test('an unknown command prints the usage', () => {
  const run = synjs('frobnicate')
  assert.equal(run.status, 1)
  assert.match(run.stderr, /Usage: synjs create/)
})
