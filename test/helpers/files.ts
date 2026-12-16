import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// A temporary folder holding the given files, each empty unless text is given.
export function tree(files: string[] | Record<string, string>) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synreact-test-'))
  const entries = Array.isArray(files) ? files.map((f) => [f, ''] as const) : Object.entries(files)
  for (const [file, text] of entries) {
    fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true })
    fs.writeFileSync(path.join(root, file), text)
  }
  return root
}
