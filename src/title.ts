import path from 'node:path'
import { packageRoot } from './create.ts'
import { readJson } from './json.ts'

export const ownVersion = (): string => readJson(path.join(packageRoot(), 'package.json')).version

// What a process list and a terminal tab show for the running command.
export function setTitle(command: string) {
  process.title = `synreact ${command} v${ownVersion()}`
}
