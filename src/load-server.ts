import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import vm from 'node:vm'
import type { ServerBundle } from './serve.ts'

// Not `require`, which would keep every bundle it has loaded.
export function loadServer(dir: string) {
  const file = path.join(dir, 'server.js')
  const names = ['require', 'module', 'exports', '__filename', '__dirname']
  const run = vm.compileFunction(fs.readFileSync(file, 'utf8'), names, { filename: file })
  const module = { exports: {} }
  run(createRequire(file), module, module.exports, file, dir)
  return (globalThis as unknown as { __synreact: ServerBundle }).__synreact
}
