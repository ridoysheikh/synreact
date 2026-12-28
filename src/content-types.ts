import path from 'node:path'

const types: Record<string, string> = {
  '.css': 'text/css', '.html': 'text/html', '.ico': 'image/x-icon', '.jpg': 'image/jpeg',
  '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.txt': 'text/plain', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.avif': 'image/avif', '.gif': 'image/gif', '.mjs': 'text/javascript', '.pdf': 'application/pdf',
  '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.woff': 'font/woff',
  '.xml': 'application/xml', '.jpeg': 'image/jpeg', '.csv': 'text/csv', '.map': 'application/json',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
}

export const typeOf = (file: string) => types[path.extname(file)] ?? 'application/octet-stream'
export const compressible = (type: string) => /^text\/|json|xml|wasm/.test(type)
