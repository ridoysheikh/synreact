import fs from 'node:fs'
import path from 'node:path'
import { routeAssets, type Assets, type Stats } from './assets.ts'
import { buildBundle, entryFile } from './bundler.ts'
import { precompress } from './compress.ts'
import { loadConfig, publicPath, type Config, type Platform } from './config.ts'
import { routesManifest } from './hosting.ts'
import { htmlPage, shells } from './html.ts'
import { buildVariants, publicImages } from './images/resize.ts'
import { resizable, type ImageSettings } from './images/url.ts'
import { readJson } from './json.ts'
import { loadServer } from './load-server.ts'
import { prerender } from './prerender.ts'
import { generateEntry, type EntryOptions } from './routes/generate.ts'
import { exportedMode, scanRoutes, type Scan } from './routes/scan.ts'
import type { ServerBundle } from './serve.ts'
import { securityHeaders, siteSettings } from './settings.ts'

export type Target = { static: true } | { server: true } | { app: Exclude<Platform, 'web'> }

// The nearest folder with node_modules, which the bundler may read from.
export function findRoot(dir: string): string {
  if (fs.existsSync(path.join(dir, 'node_modules'))) return dir
  const parent = path.dirname(dir)
  if (parent === dir) throw new Error('No node_modules folder found. Run npm install first.')
  return findRoot(parent)
}

const proxyNames = ['proxy.ts', 'proxy.tsx']
const proxyFile = (projectDir: string) => proxyNames.map((file) => path.join(projectDir, file)).find((f) => fs.existsSync(f))
export const isProxyFile = (name: string) => proxyNames.includes(name)

// A package and what it needs, as installed, so that a folder runs on its own.
function copyPackage(name: string, from: string, into: string, done = new Set<string>()) {
  let above = from
  while (!fs.existsSync(path.join(above, 'node_modules', name, 'package.json'))) {
    // Those for other systems are not installed.
    if (above === path.dirname(above)) return
    above = path.dirname(above)
  }
  const dir = path.join(above, 'node_modules', name)
  if (done.has(name)) return
  done.add(name)
  fs.cpSync(dir, path.join(into, name), { recursive: true, dereference: true })
  const { dependencies, optionalDependencies } = readJson(path.join(dir, 'package.json'))
  for (const needed of Object.keys({ ...dependencies, ...optionalDependencies }))
    copyPackage(needed, fs.realpathSync(dir), into, done)
}

export const imageSettings = ({ images }: Config, mode: ImageSettings['mode']): ImageSettings => ({
  mode,
  hosts: images?.remoteHosts ?? [],
  files: {},
  quality: images?.quality,
})

export function writeEntry(projectDir: string, options: EntryOptions = {}) {
  const appDir = path.join(projectDir, 'app')
  if (!fs.existsSync(appDir)) throw new Error(`No app/ folder in ${projectDir}`)
  const file = path.join(projectDir, entryFile(options.seen !== undefined, options.side))
  const proxies = { proxy: proxyFile(projectDir) }
  const scan = { ...scanRoutes(appDir, options.platform), ...proxies }
  const source = generateEntry(scan, path.dirname(file), options)
  // Writing unchanged text would trigger a needless rebuild.
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== source) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, source)
  }
  return scan
}

export const readStats = (assetDir: string): Stats =>
  readJson(path.join(assetDir, 'stats.json'))

function readAssets(assetDir: string, scan: Scan, rootDir: string) {
  const stats = readStats(assetDir)
  const code = stats.entrypoints.client.chunks.filter((f) => f.endsWith('.js'))
  return routeAssets(stats, code.map((f) => fs.readFileSync(path.join(assetDir, f), 'utf8')), scan, rootDir)
}

// A page the browser renders has its own shell, which names its code. One with a parameter has no one address to
// be written at, and a file that is already there is served in its place.
function writeShells(out: string, { routes }: Scan, shell: (pattern: string) => string) {
  for (const { pattern, mode } of routes) {
    if (exportedMode(mode) !== 'browser' || pattern.includes('[')) continue
    const file = path.join(out, pattern === '/' ? 'index.html' : `${pattern}.html`)
    if (fs.existsSync(file)) continue
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, shell(pattern))
  }
}

type HeaderRules = Awaited<ReturnType<ServerBundle['headerRules']>>

function writeHostFiles(out: string, patterns: string[], shell: string, headerRules: HeaderRules, headers: Record<string, string>) {
  const rules = Object.fromEntries(headerRules.map(({ pattern, headers }) => [pattern, headers]))
  for (const { pattern, dynamic } of headerRules)
    if (dynamic) console.log(`${pattern}: headers is a function, which a host cannot send. Only its fixed headers are in routes.json.`)
  fs.writeFileSync(path.join(out, '_shell.html'), shell)
  fs.writeFileSync(path.join(out, '404.html'), shell)
  // Beside the site, so that the host does not serve it.
  fs.writeFileSync(path.join(out, '../routes.json'), JSON.stringify(routesManifest(patterns, rules, headers), null, 2) + '\n')
}

// What `synreact start` needs beside the server bundle.
function writeServerFiles(out: string, assets: Assets) {
  for (const file of fs.readdirSync(out))
    if (file.endsWith('.css') || file.endsWith('.map') || file === 'stats.json') fs.rmSync(path.join(out, file))
  fs.writeFileSync(path.join(out, 'assets.json'), JSON.stringify(assets))
  // The bundle is CommonJS, also inside an ESM project.
  fs.writeFileSync(path.join(out, 'package.json'), '{"type":"commonjs"}')
  fs.writeFileSync(path.join(out, 'index.js'), "require('./server.js')\nglobalThis.__synreact.listen(__dirname)\n")
}

// Each route and the mode it has in this build: an export has no server.
export function exportReport({ routes }: Scan, kind: 'static' | 'app') {
  const width = Math.max(...routes.map((r) => r.pattern.length))
  return routes
    .map(({ pattern, mode }) => {
      const now = kind === 'app' ? 'browser' : exportedMode(mode)
      return `  ${pattern.padEnd(width)}  ${now === mode ? mode : `${mode} -> ${now}`}`
    })
    .join('\n')
}

export async function buildSite(projectDir: string, target: Target) {
  const kind = 'app' in target ? 'app' : 'server' in target ? 'server' : 'static'
  const out = path.join(projectDir, 'dist', kind)
  const site = kind === 'server' ? path.join(out, 'static') : out
  const assets = path.join(site, publicPath)
  const publicDir = path.join(projectDir, 'public')
  // Before the last build is removed: these would be overwritten without a word.
  const own = kind === 'static' ? ['404.html', '_shell.html'] : []
  const reserved = ['index.html', publicPath.replaceAll('/', ''), ...own]
  const clash = reserved.find((name) => fs.existsSync(path.join(publicDir, name)))
  if (clash) throw new Error(`public/${clash} would be overwritten by the build. Rename it.`)
  const config = await loadConfig(projectDir)
  if (kind !== 'server' && !config.export?.ignoreProxy && proxyFile(projectDir))
    throw new Error(
      'proxy.ts needs a server, which an export does not have. ' +
        'Move what it guards into a layout, or set export: { ignoreProxy: true } in synreact.config.ts.',
    )
  fs.rmSync(out, { recursive: true, force: true })
  const exported = kind !== 'server'
  const platform = 'app' in target ? target.app : 'web'
  const entry = platform === 'web' ? undefined : config.app?.entry
  const scan = writeEntry(projectDir, { exported, platform, entry })
  // A static build needs the server bundle only to prerender with it.
  const scratch = path.join(projectDir, '.synreact/prerender')
  // An app has no pages to prerender, and needs the bundle only to draw the loader.
  const serverDir = kind === 'server' ? out : kind === 'static' || scan.loader ? scratch : undefined
  if (serverDir) {
    writeEntry(projectDir, { side: 'server', exported, platform, entry })
    fs.rmSync(scratch, { recursive: true, force: true })
  }
  const { apiBase } = config
  const settings = siteSettings(config)
  const images = imageSettings(config, kind === 'server' ? 'server' : 'static')
  // With no server to ask, the pages must know which images there will be.
  if (kind !== 'server') images.files = await publicImages(publicDir)
  if (exported) console.log(exportReport(scan, kind))
  const rootDir = findRoot(projectDir)
  await buildBundle({ projectDir, rootDir, outDir: assets, platform, apiBase, images, site: settings, serverDir })
  if (fs.existsSync(publicDir)) fs.cpSync(publicDir, site, { recursive: true })
  if (kind !== 'server') await buildVariants(site, images)
  const files = readStats(assets).entrypoints.client.chunks
  const rendered = serverDir ? readAssets(assets, scan, rootDir) : undefined
  fs.rmSync(path.join(assets, 'stats.json'))
  if (kind === 'server') {
    writeServerFiles(out, rendered!)
    await precompress(assets)
    // Native, so not in the bundle. Without an image to resize, not in the folder either.
    if (images.hosts.length || fs.readdirSync(site, { recursive: true, encoding: 'utf8' }).some(resizable))
      copyPackage('sharp', import.meta.dirname, path.join(out, 'node_modules'))
    return out
  }
  let bundle: ServerBundle | undefined
  if (serverDir) {
    // The bundle is CommonJS, also inside an ESM project.
    fs.writeFileSync(path.join(scratch, 'package.json'), '{"type":"commonjs"}')
    bundle = loadServer(scratch)
  }
  const loader = await bundle?.loader()
  const shell = htmlPage(files, settings.lang, loader)
  if (kind === 'static') {
    await prerender(bundle!, out, rendered!).catch((error) => {
      // Not left half written, where it could be deployed.
      fs.rmSync(out, { recursive: true, force: true })
      throw error
    })
    writeHostFiles(out, scan.routes.map((r) => r.pattern), shell, await bundle!.headerRules(), securityHeaders(settings))
    writeShells(out, scan, shells(rendered!, settings.lang, loader))
  }
  if (serverDir) fs.rmSync(scratch, { recursive: true, force: true })
  const index = path.join(out, 'index.html')
  if (!fs.existsSync(index)) fs.writeFileSync(index, shell)
  return out
}
