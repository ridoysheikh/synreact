import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { test } from 'node:test'
import { tree } from './helpers/files.ts'

const cli = path.resolve(import.meta.dirname, '../src/cli.ts')
const synjs = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })

test('--release and --target belong to an app export, and are refused elsewhere instead of being ignored', () => {
  const dir = tree([])
  for (const [args, message] of [
    [['build', '--release', dir], /for export/],
    [['export', '--release', dir], /goes with an app target/],
    [['export', '--app', 'android', dir], /Export takes --target/],
  ] as const) {
    const run = synjs(...args)
    assert.equal(run.status, 1, args.join(' '))
    assert.match(run.stderr, message)
  }
})

test('an unknown command prints the usage', () => {
  const run = synjs('frobnicate')
  assert.equal(run.status, 1)
  assert.match(run.stderr, /Usage: synjs create/)
})

test('dev for an app needs a known platform and a Tauri project', () => {
  const dir = tree([])
  const unknown = synjs('dev', '--app', 'toaster', dir)
  assert.equal(unknown.status, 1)
  assert.match(unknown.stderr, /Usage: synjs create/)
  const bare = synjs('dev', '--app', 'android', dir)
  assert.equal(bare.status, 1)
  assert.match(bare.stderr, /synjs add android/)
})

test('dev takes neither --release nor --target, which are for an export', () => {
  const dir = tree([])
  for (const flag of ['--release', '--target=web']) {
    const run = synjs('dev', '--app', 'android', flag, dir)
    assert.equal(run.status, 1, flag)
    assert.match(run.stderr, /are for export/)
  }
})
