import fs from 'node:fs'
import path from 'node:path'

export type RouteFiles = {
  pattern: string
  page: string
  layouts: string[]
  loading?: string
  error?: string
  notFound?: string
  // The page sets `render = 'browser'`.
  browser?: true
}
export type Scan = {
  routes: RouteFiles[]
  layouts: string[]
  notFound?: string
  // Beside app/, so the caller adds them.
  proxy?: string
  serverProxy?: string
}

type Inherited = Omit<RouteFiles, 'pattern' | 'page' | 'browser'>

// Read from the source, as importing the page may already need a browser.
const browserOnly = /^export const render(\s*:[^=\n]+)?\s*=\s*['"]browser['"]/m

export function scanRoutes(appDir: string): Scan {
  const routes: RouteFiles[] = []
  const seen = new Map<string, string>()
  let root: Inherited = { layouts: [] }

  function walk(dir: string, segments: string[], above: Inherited) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    const file = (name: string) => {
      const found = entries.find((e) => e.isFile() && (e.name === `${name}.tsx` || e.name === `${name}.ts`))
      return found && path.join(dir, found.name)
    }
    const layout = file('layout')
    const here: Inherited = {
      layouts: layout ? [...above.layouts, layout] : above.layouts,
      loading: file('loading') ?? above.loading,
      error: file('error') ?? above.error,
      notFound: file('not-found') ?? above.notFound,
    }
    if (dir === appDir) root = here

    const page = file('page')
    if (page) {
      const pattern = `/${segments.join('/')}`
      // Parameter names do not change which URLs match.
      const shape = pattern.replace(/\[(\[?(\.\.\.)?)[^\]]+/g, '[$1')
      const other = seen.get(shape)
      if (other) throw new Error(`Two pages define ${pattern}: ${other} and ${page}`)
      const rest = segments.findIndex((s) => s.includes('...'))
      if (rest >= 0 && rest < segments.length - 1) throw new Error(`A catch-all segment must be last: ${pattern}`)
      seen.set(shape, page)
      const browser = browserOnly.test(fs.readFileSync(page, 'utf8'))
      routes.push({ pattern, page, ...here, ...(browser && { browser }) })
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('_')) continue
      const group = /^\(.*\)$/.test(entry.name)
      walk(path.join(dir, entry.name), group ? segments : [...segments, entry.name], here)
    }
  }

  walk(appDir, [], { layouts: [] })
  routes.sort((a, b) => compare(a.pattern, b.pattern))
  return { routes, layouts: root.layouts, notFound: root.notFound }
}

function compare(a: string, b: string) {
  const rank = (s: string) => (s.startsWith('[[') ? 3 : s.startsWith('[...') ? 2 : s.startsWith('[') ? 1 : 0)
  const left = a.split('/').filter(Boolean)
  const right = b.split('/').filter(Boolean)
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] === undefined ? -1 : rank(left[i]!)) - (right[i] === undefined ? -1 : rank(right[i]!))
    if (diff) return diff
  }
  return a.localeCompare(b)
}
