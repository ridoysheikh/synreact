import fs from 'node:fs'
import path from 'node:path'

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Captured without a trailing slash, to name the prerendered file.
function urlRegex(pattern: string) {
  const parts = pattern.split('/').filter(Boolean).map((segment) => {
    if (segment.startsWith('[[')) return '(?:/.*?)??'
    if (segment.startsWith('[...')) return '/.+?'
    if (segment.startsWith('[')) return '/[^/]+'
    return `/${escape(segment)}`
  })
  return `^(${parts.join('')})/?$`
}

const addHeaders = (headers: Record<string, string> = {}) =>
  Object.entries(headers).map(([name, value]) => ` add_header ${name} "${value.replace(/(["\\])/g, '\\$1')}" always;`).join('')

// What a host does with `routes.json`: a file, then its .html, then the shell for a route, else 404.
export function nginxConf(out: string) {
  const { shell, notFound, assets, routes } = JSON.parse(fs.readFileSync(path.join(out, '../routes.json'), 'utf8'))
  return (
    'server {\n  listen 80;\n  root /usr/share/nginx/html;\n' +
    `  error_page 404 ${notFound};\n` +
    `  location ^~ ${assets} { try_files $uri =404; }\n` +
    routes
      .map(({ pattern, headers }: { pattern: string; headers?: Record<string, string> }) => {
        const home = pattern === '/'
        return `  location ${home ? '=' : '~'} ${home ? '/' : `"${urlRegex(pattern)}"`} {${addHeaders(headers)} try_files ${home ? '/index.html' : '$uri $1.html'} ${shell} =404; }\n`
      })
      .join('') +
    '  location / { try_files $uri =404; }\n}\n'
  )
}
