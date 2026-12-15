import fs from 'node:fs'
import path from 'node:path'
import { routeAssets, type Assets, type Stats } from './assets.ts'
import { buildBundle, entryFile } from './bundler.ts'
import { loadConfig, publicPath, type Config, type Platform } from './config.ts'
import { hostRules } from './hosting.ts'
import { htmlPage } from './html.ts'
import { buildVariants, publicImages } from './images/resize.ts'
import { resizable, type ImageSettings } from './images/url.ts'
import { readJson } from './json.ts'
import { loadServer } from './load-server.ts'
import { prerender } from './prerender.ts'
import { generateEntry, type EntryOptions } from './routes/generate.ts'
import { scanRoutes, type Scan } from './routes/scan.ts'
import type { ServerBundle } from './serve.ts'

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

type HeaderRules = Awaited<ReturnType<ServerBundle['headerRules']>>

function writeHostFiles(out: string, patterns: string[], shell: string, headerRules: HeaderRules) {
  const files = fs.readdirSync(out, { recursive: true, encoding: 'utf8' })
    .filter((f) => f !== '_redirects' && f !== '_headers' && fs.statSync(path.join(out, f)).isFile())
  const rules = Object.fromEntries(headerRules.map(({ pattern, headers }) => [pattern, headers]))
  const { nginx, redirects, headers, hiding } = hostRules(patterns, files.map((f) => f.split(path.sep).join('/')), rules)
  for (const { pattern, dynamic } of headerRules)
    if (dynamic) console.log(`${pattern}: headers is a function, which a host cannot send. Only its fixed headers are in _headers and nginx.conf.`)
  for (const pattern of hiding)
    console.log(`${pattern}: no _redirects rule, as it would hide built files. Static hosts serve 404.html, with status 404, for its other addresses.`)
  fs.writeFileSync(path.join(out, '_shell.html'), shell)
  fs.writeFileSync(path.join(out, '404.html'), shell)
  // The project's own rules, copied from public/, come first and so win.
  const file = path.join(out, '_redirects')
  const own = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\n?$/, '\n') : ''
  fs.writeFileSync(file, own + redirects)
  if (headers) {
    const ownHeaders = path.join(out, '_headers')
    const first = fs.existsSync(ownHeaders) ? fs.readFileSync(ownHeaders, 'utf8').replace(/\n?$/, '\n\n') : ''
    fs.writeFileSync(ownHeaders, first + headers)
  }
  // Beside the site, so that the host does not serve its own config.
  fs.writeFileSync(path.join(out, '../nginx.conf'), nginx)
}

// What `synjs start` needs beside the server bundle.
function writeServerFiles(out: string, assets: Assets) {
  for (const file of fs.readdirSync(out))
    if (file.endsWith('.css') || file.endsWith('.map') || file === 'stats.json') fs.rmSync(path.join(out, file))
  fs.writeFileSync(path.join(out, 'assets.json'), JSON.stringify(assets))
  // The bundle is CommonJS, also inside an ESM project.
  fs.writeFileSync(path.join(out, 'package.json'), '{"type":"commonjs"}')
  fs.writeFileSync(path.join(out, 'index.js'), "require('./server.js')\nglobalThis.__synjs.listen(__dirname)\n")
}

// Each route and the mode it has in this build: an export has no server.
export function exportReport({ routes }: Scan, kind: 'static' | 'app') {
  const width = Math.max(...routes.map((r) => r.pattern.length))
  return routes
    .map(({ pattern, mode }) => {
      const now = kind === 'app' || mode === 'server' ? 'browser' : mode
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
        'Move what it guards into a layout, or set export: { ignoreProxy: true } in synjs.config.ts.',
    )
  fs.rmSync(out, { recursive: true, force: true })
  const exported = kind !== 'server'
  const platform = 'app' in target ? target.app : 'web'
  const entry = platform === 'web' ? undefined : config.app?.entry
  const scan = writeEntry(projectDir, { exported, platform, entry })
  // A static build needs the server bundle only to prerender with it.
  const scratch = path.join(projectDir, '.synjs/prerender')
  // An app has no pages to prerender, and needs the bundle only to draw the loader.
  const serverDir = kind === 'server' ? out : kind === 'static' || scan.loader ? scratch : undefined
  if (serverDir) {
    writeEntry(projectDir, { side: 'server', exported, platform, entry })
    fs.rmSync(scratch, { recursive: true, force: true })
  }
  const { apiBase } = config
  const images = imageSettings(config, kind === 'server' ? 'server' : 'static')
  // With no server to ask, the pages must know which images there will be.
  if (kind !== 'server') images.files = await publicImages(publicDir)
  if (exported) console.log(exportReport(scan, kind))
  const rootDir = findRoot(projectDir)
  await buildBundle({ projectDir, rootDir, outDir: assets, platform, apiBase, images, serverDir })
  if (fs.existsSync(publicDir)) fs.cpSync(publicDir, site, { recursive: true })
  if (kind !== 'server') await buildVariants(site, images)
  const files = readStats(assets).entrypoints.client.chunks
  const rendered = serverDir ? readAssets(assets, scan, rootDir) : undefined
  fs.rmSync(path.join(assets, 'stats.json'))
  if (kind === 'server') {
    writeServerFiles(out, rendered!)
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
  const shell = htmlPage(files, await bundle?.loader())
  if (kind === 'static') {
    await prerender(bundle!, out, rendered!).catch((error) => {
      // Not left half written, where it could be deployed.
      fs.rmSync(out, { recursive: true, force: true })
      throw error
    })
    writeHostFiles(out, scan.routes.map((r) => r.pattern), shell, await bundle!.headerRules())
  }
  if (serverDir) fs.rmSync(scratch, { recursive: true, force: true })
  const index = path.join(out, 'index.html')
  if (!fs.existsSync(index)) fs.writeFileSync(index, shell)
  return out
}
