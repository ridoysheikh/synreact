import path from 'node:path'
import type { Platform } from '../config.ts'
import type { Scan } from './scan.ts'

// With `seen`, for dev, only those files are imported, so the rest are not compiled yet.
// An export has no server: what a server would render is left to the browser.
export type EntryOptions = {
  seen?: ReadonlySet<string>
  side?: 'browser' | 'server'
  exported?: boolean
  // For a build for one platform, and the page an app opens on.
  platform?: Platform
  entry?: string
}

export function specifierFor(entryDir: string, file: string) {
  const relative = path.relative(entryDir, file).split(path.sep).join('/')
  return relative.startsWith('.') ? relative : `./${relative}`
}

const browserStub = "() => Promise.resolve({ default: () => null })"

export function generateEntry(scan: Scan, entryDir: string, { seen, side = 'browser', exported, entry }: EntryOptions = {}) {
  const imports = new Map<string, string>()
  const compiled = new Set<string>()
  // `stub` stands in for a file the bundle must not import.
  const load = (file: string, stub?: string, always = false) => {
    const found = specifierFor(entryDir, file)
    const specifier = JSON.stringify(found)
    const lazy = stub ?? `() => import(${specifier})`
    if (!seen) return lazy
    if (!always && !seen.has(found)) return `compile(${specifier})`
    compiled.add(specifier)
    // The server bundle holds all it imports, and still runs a file only when asked for it.
    if (side === 'server') return lazy
    const name = imports.get(specifier) ?? `m${imports.size}`
    imports.set(specifier, name)
    return `() => Promise.resolve(${name})`
  }
  const field = (name: string, file?: string) => (file ? `, ${name}: ${load(file)}` : '')
  const list = (files: (string | undefined)[]) => `[${files.map((file) => (file ? load(file) : 'undefined')).join(', ')}]`
  const errors = (files: (string | undefined)[]) => (files.some(Boolean) ? `, layoutErrors: ${list(files)}` : '')
  const routes = scan.routes.map((r) => {
    const mode = exported && r.mode === 'server' ? 'browser' : r.mode
    return (
      `    { pattern: ${JSON.stringify(r.pattern)}, page: ${load(r.page, side === 'server' && mode === 'browser' ? browserStub : undefined)}, layouts: ${list(r.layouts)}${errors(r.layoutErrors)}` +
      `${field('loading', r.loading)}${field('error', r.error)}${field('notFound', r.notFound)}, mode: ${JSON.stringify(mode)} },`
    )
  })
  const register = side === 'server' ? 'register' : 'start'
  // Every page needs the proxy, so dev does not wait for it to be asked for.
  const proxy = (name: string, file?: string) => (file ? `\n  ${name}: ${load(file, undefined, true)},` : '')
  const proxies = side === 'server' ? proxy('proxy', scan.proxy) + proxy('loader', scan.loader) : ''
  const manifest = `{
  routes: [
${routes.join('\n')}
  ],
  layouts: ${list(scan.layouts)}${errors(scan.layoutErrors)}${field('notFound', scan.notFound)},${entry ? `\n  entry: ${JSON.stringify(entry)},` : ''}${proxies}
}`
  // Dev says which files the server bundle has, so it is known when a page can be rendered.
  const has = seen && side === 'server' ? `, [${[...compiled].join(', ')}]` : ''
  const app = `${register}(${manifest}${has})\n`
  const header = [`import { ${register} } from 'synreact/${side === 'server' ? 'server' : 'start'}'`]
  if (seen) {
    header.push("import { compile } from 'synreact/compile'")
    if (side === 'browser') header.push("import 'synreact/devtools'")
    for (const [specifier, name] of imports) header.push(`import * as ${name} from ${specifier}`)
    // Takes the updates that reach the entry, which would otherwise reload the page.
    header.push('', 'import.meta.turbopackHot?.accept()')
  }
  return `${header.join('\n')}\n\n${app}`
}
