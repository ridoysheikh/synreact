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

type Rules = Record<string, Record<string, string>>

const nginxHeaders = (headers: Record<string, string> = {}) =>
  Object.entries(headers).map(([name, value]) => ` add_header ${name} "${value.replace(/(["\\])/g, '\\$1')}" always;`).join('')

// `patterns` are in priority order, as scanRoutes returns them. `files` are what was built.
// `rules` are the fixed headers of a pattern.
export function hostRules(patterns: string[], files: readonly string[] = [], rules: Rules = {}) {
  const home = patterns.some((p) => new RegExp(urlRegex(p)).test('/'))
  // The shell is a file to try, not an address to go to, so that these headers stay on it.
  const locations = patterns.map(
    (p) => `  location ~ "${urlRegex(p)}" {${nginxHeaders(rules[p])} try_files $uri $1.html /_shell.html =404; }\n`,
  )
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
      (home ? `  location = / {${nginxHeaders(rules['/'])} try_files /index.html /_shell.html =404; }\n` : '') +
      locations.join('') +
      '  location / { try_files $uri =404; }\n' +
      '}\n',
    // For Netlify and Cloudflare Pages. The address is the one asked for, so unknown ids have them too.
    headers: Object.entries(rules)
      .filter(([, headers]) => Object.keys(headers).length)
      .flatMap(([pattern, headers]) =>
        redirectPaths(pattern).map((path) => `${path}\n${Object.entries(headers).map(([name, value]) => `  ${name}: ${value}\n`).join('')}`),
      )
      .join(''),
    // Cloudflare ignores the first line; the runtime copes with a page sent for a script there.
    redirects: `${publicPath}* /404.html 404\n` + redirects.map((from) => `${from} /_shell.html 200\n`).join(''),
  }
}
