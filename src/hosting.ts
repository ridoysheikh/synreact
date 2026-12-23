import { publicPath } from './config.ts'

type Rules = Record<string, Record<string, string>>

// `patterns` are in priority order, as scanRoutes returns them. `rules` are the fixed headers of a pattern,
// and `headers` go with every answer.
export function routesManifest(patterns: string[], rules: Rules = {}, headers: Record<string, string> = {}) {
  return {
    shell: '/_shell.html',
    notFound: '/404.html',
    assets: publicPath,
    headers,
    routes: patterns.map((pattern) => {
      const headers = rules[pattern]
      return headers && Object.keys(headers).length ? { pattern, headers } : { pattern }
    }),
  }
}
