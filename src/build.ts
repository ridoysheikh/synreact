import fs from 'node:fs'
import path from 'node:path'
import { buildBundle, entryFile } from './bundler.ts'
import { loadConfig, publicPath, type Platform } from './config.ts'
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

export function writeEntry(projectDir: string) {
  const appDir = path.join(projectDir, 'app')
  if (!fs.existsSync(appDir)) throw new Error(`No app/ folder in ${projectDir}`)
  const file = path.join(projectDir, entryFile)
  const scan = scanRoutes(appDir)
  const source = generateEntry(scan, path.dirname(file))
  // Writing unchanged text would trigger a needless rebuild.
  if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== source) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, source)
  }
  return scan
}

export const clientFiles = (assetDir: string): string[] =>
  JSON.parse(fs.readFileSync(path.join(assetDir, 'stats.json'), 'utf8')).entrypoints.client.chunks

export async function buildSite(projectDir: string, target: Target) {
  const out = path.join(projectDir, 'dist', 'app' in target ? 'app' : 'static')
  const assets = path.join(out, publicPath)
  fs.rmSync(out, { recursive: true, force: true })
  writeEntry(projectDir)
  const { apiBase } = await loadConfig(projectDir)
  const platform = 'app' in target ? target.app : 'web'
  await buildBundle({ projectDir, rootDir: findRoot(projectDir), outDir: assets, platform, apiBase })
  fs.writeFileSync(path.join(out, 'index.html'), htmlPage(clientFiles(assets)))
  fs.rmSync(path.join(assets, 'stats.json'))
  return out
}
