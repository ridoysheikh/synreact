import fs from 'node:fs'
import path from 'node:path'
import type { Platform } from '../config.ts'

export type Mode = 'static' | 'server' | 'stream' | 'browser'
// Least dynamic first.
export const modes: Mode[] = ['static', 'server', 'stream', 'browser']
// An export has no server: what one would render is left to the browser.
export const exportedMode = (mode: Mode): Mode => (mode === 'static' ? mode : 'browser')

export type RouteFiles = {
  pattern: string
  page: string
  layouts: string[]
  // For each layout, the error page to show when it throws: the one beside it is drawn inside it.
  layoutErrors: (string | undefined)[]
  loading?: string
  error?: string
  notFound?: string
  mode: Mode
  // The page, or a layout of it, says 'no cache'.
  noCache?: true
}
export type Scan = {
  routes: RouteFiles[]
  layouts: string[]
  layoutErrors: (string | undefined)[]
  notFound?: string
  // Shown before the first page, in the root of app/.
  loader?: string
  // Beside app/, so the caller adds them.
  proxy?: string
}

// `hidden`: a layout above is not for the platform being built.
type Inherited = Omit<RouteFiles, 'pattern' | 'page' | 'mode'> & { mode: Mode; hidden?: true }

// Read from the source, as importing the page may already need a browser.
const declaration = /^export const render\b(?:\s*:[^=\n]+)?\s*=\s*(['"])(\w*)\1/m
const hasLoad = /^export\s+(?:(?:async\s+)?function\s+load\b|(?:const|let)\s+load\b)/m
// A directive, first in the file as 'use client' is: only comments and other directives may be above it.
// Each comment is taken whole, so that a directive written in one does not count.
const noCache = /^(?:\s|\/\/[^\n]*\n|\/\*(?:[^*]|\*(?!\/))*\*\/|(['"])[^'"\n]*\1(?:[ \t]*;)?)*?(['"])no[ -]cache\2/

// What a file says, and else what its `load` implies.
function modeOf(file: string, root: string): { declared?: Mode; implied: Mode; fresh: boolean } {
  const source = fs.readFileSync(file, 'utf8')
  const value = declaration.exec(source)?.[2]
  if (value !== undefined && !modes.includes(value as Mode))
    throw new Error(`${path.relative(root, file)}: render must be 'static', 'server', 'stream' or 'browser', not '${value}'`)
  const fresh = noCache.test(source)
  if (fresh && value === 'static') throw new Error(`${path.relative(root, file)}: 'no cache' and render = 'static' cannot both be`)
  // One that is not to be kept is rendered when it is asked for.
  return { declared: value as Mode | undefined, implied: fresh || hasLoad.test(source) ? 'server' : 'static', fresh }
}

const platformsOf = /^export const platforms\b(?:\s*:[^=\n]+)?\s*=\s*\[([^\]]*)\]/m
const platformNames = ['web', 'android', 'ios', 'windows']

// Whether the file is for `platform`. Without a `platforms` line it is for all.
function isFor(file: string, root: string, platform?: Platform) {
  const list = platformsOf.exec(fs.readFileSync(file, 'utf8'))?.[1]
  if (list === undefined) return true
  const names = [...list.matchAll(/(['"])(\w+)\1/g)].map((m) => m[2]!)
  const unknown = names.find((name) => !platformNames.includes(name))
  if (unknown || !names.length)
    throw new Error(`${path.relative(root, file)}: platforms must list 'web', 'android', 'ios' or 'windows'${unknown ? `, not '${unknown}'` : ''}`)
  return platform === undefined || names.includes(platform)
}

const more = (a: Mode, b: Mode) => (modes.indexOf(a) >= modes.indexOf(b) ? a : b)

// For a `platform`, the routes that are for it. Without one, all of them.
export function scanRoutes(appDir: string, platform?: Platform): Scan {
  const routes: RouteFiles[] = []
  const seen = new Map<string, string>()
  let root: Inherited = { layouts: [], layoutErrors: [], mode: 'static' }
  let loader: string | undefined

  function walk(dir: string, segments: string[], above: Inherited) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    const file = (name: string) => {
      const found = entries.find((e) => e.isFile() && (e.name === `${name}.tsx` || e.name === `${name}.ts`))
      return found && path.join(dir, found.name)
    }
    const layout = file('layout')
    let mode = above.mode
    let fresh = above.noCache
    if (layout) {
      const found = modeOf(layout, appDir)
      const { declared, implied } = found
      if (declared && modes.indexOf(declared) < modes.indexOf(mode))
        throw new Error(lessDynamic(appDir, layout, declared, above))
      mode = declared ?? more(mode, implied)
      if (found.fresh) fresh = true
    }
    const error = file('error')
    const here: Inherited = {
      mode,
      ...(fresh && { noCache: true as const }),
      ...((above.hidden || (layout && !isFor(layout, appDir, platform))) && { hidden: true as const }),
      layouts: layout ? [...above.layouts, layout] : above.layouts,
      // With none above, its own is better than none.
      layoutErrors: layout ? [...above.layoutErrors, above.error ?? error] : above.layoutErrors,
      loading: file('loading') ?? above.loading,
      error: error ?? above.error,
      notFound: file('not-found') ?? above.notFound,
    }
    if (dir === appDir) {
      root = here
      loader = file('loader')
    }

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
      const { declared, implied, fresh } = modeOf(page, appDir)
      if (declared && modes.indexOf(declared) < modes.indexOf(here.mode))
        throw new Error(lessDynamic(appDir, page, declared, here))
      const { hidden, ...inherited } = here
      if (!hidden && isFor(page, appDir, platform))
        routes.push({ pattern, page, ...inherited, ...(fresh && { noCache: true }), mode: declared ?? more(here.mode, implied) })
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('_')) continue
      const group = /^\(.*\)$/.test(entry.name)
      walk(path.join(dir, entry.name), group ? segments : [...segments, entry.name], here)
    }
  }

  walk(appDir, [], { layouts: [], layoutErrors: [], mode: 'static' })
  routes.sort((a, b) => compare(a.pattern, b.pattern))
  return { routes, layouts: root.layouts, layoutErrors: root.layoutErrors, notFound: root.notFound, loader }
}

// `above` holds the layouts, the last of which sets the mode.
function lessDynamic(root: string, file: string, declared: Mode, { layouts, mode }: Inherited) {
  const rel = (f: string) => path.relative(root, f)
  return (
    `${rel(file)}: render = '${declared}' is less dynamic than its layouts (${rel(layouts.at(-1)!)}: '${mode}'). ` +
    'A page or layout can only be as dynamic as what is above it, or more.'
  )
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
