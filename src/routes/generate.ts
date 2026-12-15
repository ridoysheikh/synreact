import path from 'node:path'
import type { Scan } from './scan.ts'

// With `seen`, for dev, only those files are imported, so the rest are not compiled yet.
export type EntryOptions = { seen?: ReadonlySet<string>; side?: 'browser' | 'server' }

export function generateEntry(scan: Scan, entryDir: string, { seen, side = 'browser' }: EntryOptions = {}) {
  const imports = new Map<string, string>()
  const load = (file: string) => {
    const relative = path.relative(entryDir, file).split(path.sep).join('/')
    const specifier = JSON.stringify(relative.startsWith('.') ? relative : `./${relative}`)
    if (!seen) return `() => import(${specifier})`
    if (!seen.has(JSON.parse(specifier))) return `compile(${specifier})`
    const name = imports.get(specifier) ?? `m${imports.size}`
    imports.set(specifier, name)
    return `() => Promise.resolve(${name})`
  }
  const field = (name: string, file?: string) => (file ? `, ${name}: ${load(file)}` : '')
  const list = (files: string[]) => `[${files.map(load).join(', ')}]`
  const routes = scan.routes.map(
    (r) =>
      `    { pattern: ${JSON.stringify(r.pattern)}, page: ${load(r.page)}, layouts: ${list(r.layouts)}` +
      `${field('loading', r.loading)}${field('error', r.error)}${field('notFound', r.notFound)} },`,
  )
  const register = side === 'server' ? 'register' : 'start'
  const app = `${register}({
  routes: [
${routes.join('\n')}
  ],
  layouts: ${list(scan.layouts)}${field('notFound', scan.notFound)},
})
`
  const header = [`import { ${register} } from 'synjs${side === 'server' ? '/server' : ''}'`]
  if (seen) {
    header.push("import { compile } from 'synjs/compile'")
    for (const [specifier, name] of imports) header.push(`import * as ${name} from ${specifier}`)
    // Takes the updates that reach the entry, which would otherwise reload the page.
    header.push('', 'import.meta.turbopackHot?.accept()')
  }
  return `${header.join('\n')}\n\n${app}`
}
