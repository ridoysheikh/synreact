import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { matchRoute } from './routes/match.ts'

const types: Record<string, string> = {
  '.css': 'text/css', '.html': 'text/html', '.ico': 'image/x-icon', '.jpg': 'image/jpeg',
  '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.txt': 'text/plain', '.webp': 'image/webp', '.woff2': 'font/woff2',
}

export type ServerOptions = { dir: string; patterns: string[]; port?: number }

export async function startServer({ dir, patterns, port = 0 }: ServerOptions) {
  const root = path.resolve(dir)

  const isFile = (file: string) => fs.statSync(file, { throwIfNoEntry: false })?.isFile()

  function fileFor(pathname: string) {
    try {
      const file = path.join(root, decodeURIComponent(pathname))
      return file.startsWith(root + path.sep) && isFile(file) ? file : undefined
    } catch {
      return undefined
    }
  }

  function send(res: http.ServerResponse, status: number, file: string) {
    if (!isFile(file)) return res.writeHead(404).end()
    res.writeHead(status, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  }

  const server = http.createServer((req, res) => {
    const pathname = req.url!.split('?')[0]!
    const file = fileFor(pathname)
    if (file) send(res, 200, file)
    else if (matchRoute(patterns, pathname)) send(res, 200, path.join(root, 'index.html'))
    else send(res, 404, path.join(root, '404.html'))
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, 'localhost', resolve)
  })
  const close = () => void server.close()
  return { port: (server.address() as { port: number }).port, close }
}
