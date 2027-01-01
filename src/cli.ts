#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { addPlatform } from './app-project.ts'
import { buildApp, checkApp, devApp } from './app-build.ts'
import { buildSite, type Target } from './build.ts'
import { loadConfig, type AppPlatform } from './config.ts'
import { createApp } from './create.ts'
import { startDev } from './dev.ts'
import { scanRoutes } from './routes/scan.ts'
import { addresses, startServer } from './server.ts'
import { securityHeaders, siteSettings } from './settings.ts'
import { setTitle } from './title.ts'

const usage = `Usage: synreact create <folder>
       synreact add android|ios|windows [folder]
       synreact dev [--port 3000] [--app android|ios|windows] [folder]
       synreact build [folder]
       synreact export [--target web|android|ios|windows [--release]] [folder]
       synreact start [--port 3000] [folder]
       synreact preview [--port 4000] [folder]`
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { app: { type: 'string' }, target: { type: 'string' }, release: { type: 'boolean' }, port: { type: 'string' } },
})
const [command, ...rest] = positionals
// `add` has the platform before the folder.
const platform = command === 'add' ? rest.shift() : undefined
const folder = rest[0] ?? '.'
const project = path.resolve(folder)
const isApp = (name?: string): name is AppPlatform => name === 'android' || name === 'ios' || name === 'windows'

function target(): Target {
  const { target: name = 'web' } = values
  if (values.app !== undefined && command !== 'dev') throw new Error('--app is for dev. Export takes --target')
  if (command === 'build') {
    if (values.target !== undefined || values.release) throw new Error('--target and --release are for export')
    return { server: true }
  }
  if (isApp(name)) return { app: name }
  if (name !== 'web') throw new Error(usage)
  if (values.release) throw new Error('--release goes with an app target')
  return { static: true }
}

async function start() {
  const server = path.join(project, 'dist/server/index.js')
  if (!fs.existsSync(server)) throw new Error('No server build. Run `synreact build` first.')
  if (values.port) process.env.PORT = values.port
  setTitle('start')
  await import(pathToFileURL(server).href)
}

async function preview() {
  const patterns = scanRoutes(path.join(project, 'app')).routes.map((r) => r.pattern)
  const server = await startServer({
    dir: path.join(project, 'dist/static'),
    patterns,
    headers: securityHeaders(siteSettings(await loadConfig(project))),
    port: Number(values.port ?? 4000),
  })
  setTitle('preview')
  console.log(`http://localhost:${server.port}`)
}

try {
  if (command === 'build' || command === 'export') {
    setTitle(command)
    const goal = target()
    // Without a Tauri project, only the web files are made.
    const wrap = 'app' in goal && fs.existsSync(path.join(project, 'src-tauri'))
    const env = wrap ? checkApp(project, goal.app) : {}
    console.log(`Built ${await buildSite(project, goal)}`)
    if (wrap) await buildApp(project, goal.app, values.release ?? false, env)
    else if ('app' in goal) console.log(`No src-tauri folder, so no app. Run \`synreact add ${goal.app}\` to make one.`)
    process.exit(0)
  } else if (command === 'add') {
    if (!isApp(platform)) throw new Error(usage)
    addPlatform(project, platform, await loadConfig(project))
    console.log(`Added ${platform}. Next: npm install && npx synreact export --target ${platform}`)
  } else if (command === 'create') {
    if (rest.length < 1) throw new Error(usage)
    createApp(project)
    const next = folder === '.' ? '' : `cd ${folder} && `
    console.log(`Created ${project}\nNext: ${next}npm install && npx synreact dev`)
  } else if (command === 'dev') {
    const { app } = values
    if (values.release || values.target !== undefined) throw new Error('--release and --target are for export')
    if (app !== undefined && !isApp(app)) throw new Error(usage)
    // The Tauri dev mode shows the dev server, and runs until it is stopped.
    if (app !== undefined && !fs.existsSync(path.join(project, 'src-tauri'))) throw new Error(`No src-tauri folder. Run \`synreact add ${app}\` first.`)
    const env = app === undefined ? {} : checkApp(project, app)
    // Named before the bundler starts, which takes a while on a big app: the system shows `MainThread` until then.
    setTitle('dev')
    const dev = await startDev(project, Number(values.port ?? 3000), app)
    const [url, ...network] = addresses(dev.host, dev.port) as [string, ...string[]]
    console.log([url, ...network.map((address) => `${address} on your network`)].join('\n'))
    if (app !== undefined) {
      await devApp(project, app, url, env).finally(dev.close)
      process.exit(0)
    }
  } else if (command === 'preview') await preview()
  else if (command === 'start') await start()
  else throw new Error(usage)
} catch (error) {
  console.error((error as Error).message)
  process.exit(1)
}
