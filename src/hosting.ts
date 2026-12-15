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

// Where a host answers with a built file.
const address = (file: string) => `/${file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '')}`

// `patterns` are in priority order, as scanRoutes returns them. `files` are what was built.
export function hostRules(patterns: string[], files: readonly string[] = []) {
  const home = patterns.some((p) => new RegExp(urlRegex(p)).test('/'))
  const locations = patterns.map((p) => `  location ~ "${urlRegex(p)}" { try_files $uri $1.html /_shell.html; }\n`)
  // Cloudflare follows a rule even where a file answers, so such a rule is left out,
  // and the host's 404.html, which is the shell, serves what has no file.
  const built = files.map(address)
  const covers = (pattern: string) => built.some((url) => new RegExp(urlRegex(pattern)).test(url))
  const wanted = patterns.filter((p) => p !== '/')
  const redirects = wanted.filter((p) => !covers(p)).flatMap(redirectPaths)
  return {
    // Routes with unknown addresses that the host will answer with status 404.
    hiding: wanted.filter((p) => p.includes('[') && covers(p)),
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
