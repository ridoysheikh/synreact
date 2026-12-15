import fs from 'node:fs'
import path from 'node:path'
import { buildBundle, entryFile } from './bundler.ts'
import { loadConfig, publicPath, type Platform } from './config.ts'
import { hostRules } from './hosting.ts'
import { htmlPage } from './html.ts'
import { generateEntry } from './routes/generate.ts'
import { scanRoutes } from './routes/scan.ts'

export type Target = { static: true } | { app: Exclude<Platform, 'web'> }

// The nearest folder with node_modules, which the bundler may read from.
export function findRoot(dir: string): string {
  if (fs.existsSync(path.join(dir, 'node_modules'))) return dir
  const parent = path.dirname(dir)
  if (parent === dir) throw new Error('No node_modules folder found. Run npm install first.')
  return findRoot(parent)
}

export function writeEntry(projectDir: string, seen?: ReadonlySet<string>) {
  const appDir = path.join(projectDir, 'app')
  if (!fs.existsSync(appDir)) throw new Error(`No app/ folder in ${projectDir}`)
  const file = path.join(projectDir, entryFile(seen !== undefined))
  const scan = scanRoutes(appDir)
  const source = generateEntry(scan, path.dirname(file), seen)
  // Writing unchanged text would trigger a needless rebuild.
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== source) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, source)
  }
  return scan
}

export const clientFiles = (assetDir: string): string[] =>
  JSON.parse(fs.readFileSync(path.join(assetDir, 'stats.json'), 'utf8')).entrypoints.client.chunks

function writeHostFiles(out: string, patterns: string[], html: string) {
  const { nginx, redirects } = hostRules(patterns)
  fs.writeFileSync(path.join(out, '404.html'), html)
  // The project's own rules, copied from public/, come first and so win.
  const file = path.join(out, '_redirects')
  const own = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\n?$/, '\n') : ''
  fs.writeFileSync(file, own + redirects)
  // Beside the site, so that the host does not serve its own config.
  fs.writeFileSync(path.join(out, '../nginx.conf'), nginx)
}

export async function buildSite(projectDir: string, target: Target) {
  const out = path.join(projectDir, 'dist', 'app' in target ? 'app' : 'static')
  const assets = path.join(out, publicPath)
  const publicDir = path.join(projectDir, 'public')
  // Before the last build is removed: these would be overwritten without a word.
  const reserved = ['index.html', publicPath.replaceAll('/', ''), ...('static' in target ? ['404.html'] : [])]
  const clash = reserved.find((name) => fs.existsSync(path.join(publicDir, name)))
  if (clash) throw new Error(`public/${clash} would be overwritten by the build. Rename it.`)
  fs.rmSync(out, { recursive: true, force: true })
  const scan = writeEntry(projectDir)
  const { apiBase } = await loadConfig(projectDir)
  const platform = 'app' in target ? target.app : 'web'
  await buildBundle({ projectDir, rootDir: findRoot(projectDir), outDir: assets, platform, apiBase })
  if (fs.existsSync(publicDir)) fs.cpSync(publicDir, out, { recursive: true })
  const html = htmlPage(clientFiles(assets))
  fs.writeFileSync(path.join(out, 'index.html'), html)
  fs.rmSync(path.join(assets, 'stats.json'))
  if ('static' in target) writeHostFiles(out, scan.routes.map((r) => r.pattern), html)
  return out
}
