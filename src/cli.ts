#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { buildSite, type Target } from './build.ts'
import { createApp } from './create.ts'
import { startDev } from './dev.ts'
import { scanRoutes } from './routes/scan.ts'
import { startServer } from './server.ts'

const usage = `Usage: synjs create <folder>
       synjs dev [--port 3000] [folder]
       synjs build [--static | --app android|ios|windows] [folder]
       synjs start [--port 3000] [folder]
       synjs preview [--port 4000] [folder]`
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { static: { type: 'boolean' }, app: { type: 'string' }, port: { type: 'string' } },
})
const [command, folder = '.'] = positionals
const project = path.resolve(folder)

function target(): Target {
  const { app } = values
  if (values.static && app === undefined) return { static: true }
  if (!values.static && app === undefined) return { server: true }
  if (!values.static && (app === 'android' || app === 'ios' || app === 'windows')) return { app }
  throw new Error(usage)
}

async function start() {
  const server = path.join(project, 'dist/server/index.js')
  if (!fs.existsSync(server)) throw new Error('No server build. Run `synjs build` first.')
  if (values.port) process.env.PORT = values.port
  await import(pathToFileURL(server).href)
}

async function preview() {
  const patterns = scanRoutes(path.join(project, 'app')).routes.map((r) => r.pattern)
  const server = await startServer({ dir: path.join(project, 'dist/static'), patterns, port: Number(values.port ?? 4000) })
  console.log(`http://localhost:${server.port}`)
}

try {
  if (command === 'build') {
    console.log(`Built ${await buildSite(project, target())}`)
    process.exit(0)
  } else if (command === 'create') {
    if (positionals.length < 2) throw new Error(usage)
    createApp(project)
    const next = folder === '.' ? '' : `cd ${folder} && `
    console.log(`Created ${project}\nNext: ${next}npm install && npx synjs dev`)
  } else if (command === 'dev') {
    const dev = await startDev(project, Number(values.port ?? 3000))
    console.log(`http://localhost:${dev.port}`)
  } else if (command === 'preview') await preview()
  else if (command === 'start') await start()
  else throw new Error(usage)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}
