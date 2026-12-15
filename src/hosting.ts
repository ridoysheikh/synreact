import { publicPath } from './config.ts'

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function urlRegex(pattern: string) {
  const parts = pattern.split('/').filter(Boolean).map((segment) => {
    if (segment.startsWith('[[')) return '(/.*)?'
    if (segment.startsWith('[...')) return '/.+'
    if (segment.startsWith('[')) return '/[^/]+'
    return `/${escape(segment)}`
  })
  return `^${parts.join('')}/?$`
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

// `patterns` are in priority order, as scanRoutes returns them.
export function hostRules(patterns: string[]) {
  const locations = patterns.map((p) => `  location ~ "${urlRegex(p)}" { try_files $uri /index.html; }\n`)
  const redirects = patterns.filter((p) => p !== '/').flatMap(redirectPaths)
  return {
    nginx:
      'server {\n' +
      '  listen 80;\n' +
      '  root /usr/share/nginx/html;\n' +
      '  error_page 404 /404.html;\n' +
      `  location ^~ ${publicPath} { try_files $uri =404; }\n` +
      locations.join('') +
      '  location / { try_files $uri =404; }\n' +
      '}\n',
    // Cloudflare ignores the first line; the runtime copes with a page sent for a script there.
    redirects: `${publicPath}* /404.html 404\n` + redirects.map((from) => `${from} /index.html 200\n`).join(''),
  }
}
