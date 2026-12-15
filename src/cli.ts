import path from 'node:path'
import { parseArgs } from 'node:util'
import { buildSite, type Target } from './build.ts'

const usage = 'Usage: synjs build (--static | --app android|ios|windows) [folder]'
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { static: { type: 'boolean' }, app: { type: 'string' } },
})
const [command, folder = '.'] = positionals
const project = path.resolve(folder)

function target(): Target {
  const { app } = values
  if (values.static && !app) return { static: true }
  if (!values.static && (app === 'android' || app === 'ios' || app === 'windows')) return { app }
  throw new Error(usage)
}

try {
  if (command !== 'build') throw new Error(usage)
  console.log(`Built ${await buildSite(project, target())}`)
  process.exit(0)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}
