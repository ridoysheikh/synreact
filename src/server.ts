import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'
import { pipeline } from 'node:stream'
import { imagePath } from './images/url.ts'
import { publicPath } from './paths.ts'
import { matchRoute } from './routes/match.ts'

const types: Record<string, string> = {
  '.css': 'text/css', '.html': 'text/html', '.ico': 'image/x-icon', '.jpg': 'image/jpeg',
  '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.txt': 'text/plain', '.webp': 'image/webp', '.woff2': 'font/woff2',
  '.avif': 'image/avif', '.gif': 'image/gif', '.mjs': 'text/javascript', '.pdf': 'application/pdf',
  '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.woff': 'font/woff',
  '.xml': 'application/xml', '.jpeg': 'image/jpeg', '.csv': 'text/csv', '.map': 'application/json',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
}

export type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => unknown

const isFile = (file: string) => fs.statSync(file, { throwIfNoEntry: false })?.isFile()

// The file in `root`, a full path, that a URL path names.
export function fileIn(root: string, pathname: string) {
  try {
    const file = path.join(root, decodeURIComponent(pathname))
    return file.startsWith(root + path.sep) && isFile(file) ? file : undefined
  } catch {
    return undefined
  }
}

// Another site's page can post here too, and must not reach the dev tools.
const sameOrigin = ({ headers }: http.IncomingMessage) =>
  headers.origin === undefined || URL.parse(headers.origin)?.host === headers.host

type ServerOptions = {
  dir: string
  patterns?: string[] | (() => string[])
  // Answers what is not a file, in place of the pages built for `patterns`.
  page?: Handler
  // Sent with every answer. What answers can replace them.
  headers?: Record<string, string>
  // Resizes images, where there is a server to.
  image?: Handler
  port?: number
  host?: string
  // Names under the public path change with their content.
  immutable?: boolean
  // In dev, assets and the reload socket come from the bundler. `post` answers the page's dev tools, by name.
  dev?: { upstream: number; post: Record<string, Handler> }
}

export async function startServer(options: ServerOptions) {
  const { dir, patterns = [], page, headers = {}, image, port = 0, host = 'localhost', immutable, dev } = options
  const root = path.resolve(dir)

  const fileFor = (pathname: string) => fileIn(root, pathname)

  function send(res: http.ServerResponse, status: number, file: string) {
    if (!isFile(file)) return res.writeHead(404).end()
    res.writeHead(status, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' })
    pipeline(fs.createReadStream(file), res, () => {})
  }

  function forward(req: http.IncomingMessage, res: http.ServerResponse, upstream: number) {
    const request = http.get({ host: 'localhost', port: upstream, path: req.url, headers: req.headers }, (up) => {
      // The browser may have left by now, and `pipeline` throws at that.
      if (res.destroyed) return void up.destroy()
      // Built files keep their name when they change, so the browser has to ask each time.
      res.writeHead(up.statusCode!, { ...up.headers, 'cache-control': 'no-cache' })
      pipeline(up, res, () => {})
    })
    request.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()))
  }

  function handle(handler: Handler, req: http.IncomingMessage, res: http.ServerResponse) {
    // Unhandled, a failure here would end the process.
    void (async () => handler(req, res))().catch((error) => {
      console.error(`${req.url}:`, error)
      if (res.headersSent) return res.destroy()
      res.writeHead(500).end()
    })
  }

  const server = http.createServer((req, res) => {
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
    const [pathname = '/'] = req.url!.split('?')
    const name = pathname.slice(publicPath.length)
    const post = dev && req.method === 'POST' && pathname.startsWith(publicPath) && Object.hasOwn(dev.post, name) && dev.post[name]
    if (post) return sameOrigin(req) ? handle(post, req, res) : res.writeHead(403).end()
    const reads = req.method === 'GET' || req.method === 'HEAD'
    if (image && reads && pathname === imagePath) return handle(image, req, res)
    if (dev && pathname.startsWith(publicPath)) return forward(req, res, dev.upstream)
    if (!reads) return res.writeHead(405).end()
    const file = fileFor(pathname)
    if (file) {
      if (immutable && pathname.startsWith(publicPath)) res.setHeader('cache-control', 'public, max-age=31536000, immutable')
      return send(res, 200, file)
    }
    // A missing asset must not be answered by a route, or an old tab runs a page as a script.
    if (pathname.startsWith(publicPath)) return send(res, 404, path.join(root, '404.html'))
    if (page) return handle(page, req, res)
    const known = matchRoute(typeof patterns === 'function' ? patterns() : patterns, pathname)
    if (!known) return send(res, 404, path.join(root, '404.html'))
    // As on a static host: the prerendered page, or else the shell.
    const written = pathname === '/' ? path.join(root, 'index.html') : fileFor(`${pathname.replace(/\/$/, '')}.html`)
    send(res, 200, written ?? path.join(root, '_shell.html'))
  })

  const sockets = new Set<net.Socket>()
  if (dev) {
    server.on('upgrade', (req, socket, head) => {
      const up = net.connect(dev.upstream, 'localhost', () => {
        const headers = req.rawHeaders.map((v, i) => (i % 2 ? `${v}\r\n` : `${v}: `)).join('')
        up.write(`GET ${req.url} HTTP/1.1\r\n${headers}\r\n`)
        up.write(head)
        socket.pipe(up).pipe(socket)
      })
      for (const end of [socket as net.Socket, up]) {
        sockets.add(end)
        end.on('error', () => end.destroy())
        end.on('close', () => sockets.delete(end))
      }
    })
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
  const close = () => {
    sockets.forEach((socket) => socket.destroy())
    server.close()
    server.closeAllConnections()
  }
  return { port: (server.address() as { port: number }).port, close }
}
