import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { markDamaged, removeDamaged } from '../src/pack/cjs/utils/damagedCache.js'

test('a cache with work that was cut off is removed at the next start, and any other is kept', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synreact-cache-'))
  const saved = path.join(dir, '.cache/v1/CURRENT')
  fs.mkdirSync(path.dirname(saved), { recursive: true })
  fs.writeFileSync(saved, '')
  try {
    assert.equal(markDamaged(dir, new Error('Module not found')), false)
    removeDamaged(dir)
    assert.ok(fs.existsSync(saved))
    const cut = new Error('app/globals.css\n\nCaused by:\n- TaskId { id: 1 } <DiskFileSystem as FileSystem>::read was canceled\n\nDebug info:')
    assert.equal(markDamaged(dir, cut), true)
    removeDamaged(dir)
    assert.deepEqual(fs.readdirSync(dir), [])
  } finally {
    fs.rmSync(dir, { recursive: true })
  }
})
