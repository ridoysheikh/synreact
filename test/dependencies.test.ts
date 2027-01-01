import assert from 'node:assert/strict'
import path from 'node:path'
import { test } from 'node:test'
import { readJson } from '../src/json.ts'

// Everything an app installs with SynReact and React, beside the native packages of its platform.
const installed = [
  '@babel/code-frame', '@babel/helper-validator-identifier', '@img/colour', '@swc/helpers', 'detect-libc',
  'js-tokens', 'launch-editor', 'picocolors', 'react', 'react-dom', 'scheduler', 'semver', 'sharp', 'shell-quote',
  'tslib', 'ws',
]

test('installs no package that is not on the list', () => {
  const { packages } = readJson(path.resolve(import.meta.dirname, '../package-lock.json'))
  const runtime = Object.entries(packages as Record<string, { dev?: true; optional?: true; devOptional?: true }>)
    .filter(([at, info]) => at && !info.dev && !info.optional && !info.devOptional)
    .map(([at]) => at.split('node_modules/').pop()!)
  assert.deepEqual([...new Set(runtime)].sort(), installed)
})
