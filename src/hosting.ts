import { publicPath } from './config.ts'

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function urlRegex(pattern: string) {
  const parts = pattern.split('/').filter(Boolean).map((segment) => {
    if (segment.startsWith('[[')) return '(?:/.*?)??'
    if (segment.startsWith('[...')) return '/.+?'
    if (segment.startsWith('[')) return '/[^/]+'
    return `/${escape(segment)}`
  })
  // Captured without a trailing slash, to name the prerendered file.
  return `^(${parts.join('')})/?$`
}

function redirectPaths(pattern: string) {
  const parts = pattern.split('/').filter(Boolean)
  const path = (segments: string[]) =>
    `/${segments.map((s) => (s.startsWith('[') ? `:${s.slice(1, -1)}` : encodeURIComponent(s))).join('/')}`
  const last = parts.at(-1)
  if (!last?.includes('...')) return [path(parts)]
  const above = parts.slice(0, -1)
  const rest = `${path(above).replace(/\/$/, '')}/*`
  return last.startsWith('[[') && above.length ? [path(above), rest] : [rest]
}

// `patterns` are in priority order, as scanRoutes returns them. `written` have their own page.
export function hostRules(patterns: string[], written: ReadonlySet<string> = new Set()) {
  const home = patterns.some((p) => new RegExp(urlRegex(p)).test('/'))
  const locations = patterns.map((p) => `  location ~ "${urlRegex(p)}" { try_files $uri $1.html /_shell.html; }\n`)
  const redirects = patterns.filter((p) => p !== '/' && !written.has(p)).flatMap(redirectPaths)
  return {
    nginx:
      'server {\n' +
      '  listen 80;\n' +
      '  root /usr/share/nginx/html;\n' +
      '  error_page 404 /404.html;\n' +
      `  location ^~ ${publicPath} { try_files $uri =404; }\n` +
      (home ? '  location = / { try_files /index.html /_shell.html; }\n' : '') +
      locations.join('') +
      '  location / { try_files $uri =404; }\n' +
      '}\n',
    // Cloudflare ignores the first line; the runtime copes with a page sent for a script there.
    redirects: `${publicPath}* /404.html 404\n` + redirects.map((from) => `${from} /_shell.html 200\n`).join(''),
  }
}
