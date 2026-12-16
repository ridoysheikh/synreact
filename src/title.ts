import path from 'node:path'
import { packageRoot } from './create.ts'
import { readJson } from './json.ts'

// What a process list and a terminal tab show for the running command.
export function setTitle(command: string) {
  process.title = `synreact ${command} v${readJson(path.join(packageRoot(), 'package.json')).version}`
}
