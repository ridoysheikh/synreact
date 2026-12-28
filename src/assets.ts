import path from 'node:path'
import type { Scan } from './routes/scan.ts'

// `styles` and `preloads`, the scripts, are by the route's pattern.
export type Assets = { scripts: string[]; styles: Record<string, string[]>; preloads: Record<string, string[]> }
export type Stats = {
  // The page is `client`. Each worker has its own.
  entrypoints: { client: { chunks: string[] }; [worker: string]: { chunks: string[] } }
  // Every built file, those of lazy imports too.
  chunks: { files: string[] }[]
  modules: { name: string; chunks: string[] }[]
}

// The bundler's code names the files a lazy import needs: ["page.css","page.js"].
const loadList = /\[(?:"[^"\\\]]+\.(?:js|css)",?)+\]/g

export const moduleName = (rootDir: string, file: string) =>
  path.relative(rootDir, file).split(path.sep).join('/')

// `''` holds those of the not-found page.
export function routeAssets(stats: Stats, chunkSources: string[], scan: Scan, rootDir: string): Assets {
  const lists = chunkSources.flatMap((code) => code.match(loadList) ?? []).map((l) => JSON.parse(l) as string[])
  const { chunks: scripts } = stats.entrypoints.client
  const all = lists.flat()

  // What the browser loads for some of the app's files, or `unknown` for one that is not in the lists.
  function loadedFor(files: (string | undefined)[], ending: string, unknown: string[]) {
    const found = files.flatMap((file) => {
      if (!file) return []
      const name = moduleName(rootDir, file)
      const chunks = new Set(stats.modules.filter((m) => m.name === name).flatMap((m) => m.chunks))
      const own = lists.filter((list) => list.some((f) => chunks.has(f)))
      return own.length ? own.flat() : unknown
    })
    return [...new Set(found.filter((f) => f.endsWith(ending)))]
  }
  // Better too many styles than a page without them. A script too many only costs a download.
  const stylesOf = (files: (string | undefined)[]) => loadedFor(files, '.css', all)
  const preloadsOf = (files: (string | undefined)[]) => loadedFor(files, '.js', []).filter((f) => !scripts.includes(f))

  const styles = Object.fromEntries(scan.routes.map((r) => [r.pattern, stylesOf([...r.layouts, r.page, r.notFound])]))
  styles[''] = stylesOf([...scan.layouts, scan.notFound])
  // All that the router loads before it shows the page.
  const preloads = Object.fromEntries(
    scan.routes.map((r) => [r.pattern, preloadsOf([...r.layouts, ...r.layoutErrors, r.page, r.loading, r.error, r.notFound])]),
  )
  preloads[''] = preloadsOf([...scan.layouts, ...scan.layoutErrors, scan.notFound])
  return { scripts, styles, preloads }
}
