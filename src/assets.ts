import path from 'node:path'
import type { Scan } from './routes/scan.ts'

export type Assets = { scripts: string[]; styles: Record<string, string[]> }
export type Stats = {
  entrypoints: { client: { chunks: string[] } }
  // Every built file, those of lazy imports too.
  chunks: { files: string[] }[]
  modules: { name: string; chunks: string[] }[]
}

// The bundler's code names the files a lazy import needs: ["page.css","page.js"].
const loadList = /\[(?:"[^"\\\]]+\.(?:js|css)",?)+\]/g

export const moduleName = (rootDir: string, file: string) =>
  path.relative(rootDir, file).split(path.sep).join('/')

// `''` holds the styles of the not-found page.
export function routeAssets(stats: Stats, chunkSources: string[], scan: Scan, rootDir: string): Assets {
  const lists = chunkSources.flatMap((code) => code.match(loadList) ?? []).map((l) => JSON.parse(l) as string[])
  const css = (files: string[]) => [...new Set(files.filter((f) => f.endsWith('.css')))]
  const all = css(lists.flat())

  function stylesOf(files: (string | undefined)[]) {
    const found = files.flatMap((file) => {
      if (!file) return []
      const name = moduleName(rootDir, file)
      const chunks = new Set(stats.modules.filter((m) => m.name === name).flatMap((m) => m.chunks))
      const own = lists.filter((list) => list.some((f) => chunks.has(f)))
      // Unknown to the lists: better too many styles than a page without them.
      return own.length ? own.flat() : all
    })
    return css(found)
  }

  const styles = Object.fromEntries(scan.routes.map((r) => [r.pattern, stylesOf([...r.layouts, r.page, r.notFound])]))
  styles[''] = stylesOf([...scan.layouts, scan.notFound])
  return { scripts: stats.entrypoints.client.chunks, styles }
}
