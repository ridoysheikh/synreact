import fs from 'node:fs'
import http from 'node:http'
import type net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { pipeline } from 'node:stream'
import { compressed } from './compress.ts'
import { compressible, typeOf } from './content-types.ts'
import { imagePath } from './images/url.ts'
import { publicPath } from './paths.ts'
import { matchRoute } from './routes/match.ts'

export type Handler = (req: http.IncomingMessage, res: http.ServerResponse) => unknown

// Where a server listening on `host` can be asked, from this machine first.
export function addresses(host: string, port: number) {
  if (host !== '0.0.0.0') return [`http://${host}:${port}`]
  // Docker's own networks are of no use to another device.
  const others = Object.entries(os.networkInterfaces())
    .filter(([name]) => !/^(docker|br-|veth|virbr)/.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((one) => one.family === 'IPv4' && !one.internal)
    .map((one) => one.address)
  return ['localhost', ...others].map((name) => `http://${name}:${port}`)
}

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

// Weak, as the same file goes out compressed or not.
function tagOf(file: string) {
  const { mtimeMs, size } = fs.statSync(file)
  return `W/"${size.toString(36)}-${Math.floor(mtimeMs).toString(36)}"`
}

const has = ({ headers }: http.IncomingMessage, tag: string) =>
  headers['if-none-match']?.split(',').some((one) => ['*', tag, tag.slice(2)].includes(one.trim()))

// Another site's page can post here too, and must not reach the dev tools.
const sameOrigin = ({ headers }: http.IncomingMessage) =>
  headers.origin === undefined || URL.parse(headers.origin)?.host === headers.host

// `bytes=a-b`, `bytes=a-` or `bytes=-n`, as a video player asks. Safari plays nothing from a server that cannot.
function rangeOf(header: string | undefined, size: number) {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? []
  if (!from && !to) return
  if (from && to && Number(to) < Number(from)) return
  const start = from ? Number(from) : Math.max(size - Number(to), 0)
  return { start, end: from && to ? Math.min(Number(to), size - 1) : size - 1 }
}

type ServerOptions = {
  dir: string
  patterns?: string[] | (() => string[])
  // Answers what is not a file, in place of the pages built for `patterns`.
  page?: Handler
  // Sent with every answer. What answers can replace them.
  headers?: Record<string, string>
  // Resizes images, where there is a server to.
  image?: Handler
  // Called with each request as it comes in.
  log?: Handler
  port?: number
  host?: string
  // Names under the public path change with their content.
  immutable?: boolean
  // Makes text smaller on its way.
  compress?: boolean
  // In dev, built files are in `files` and change in place, and the bundler takes the reload socket.
  // `post` answers the page's dev tools, by name.
  dev?: {
    files: string
    upgrade(req: http.IncomingMessage, socket: net.Socket, head: Buffer): void
    post: Record<string, Handler>
  }
}

export async function startServer(options: ServerOptions) {
  const { dir, patterns = [], page, headers = {}, image, log, port = 0, host = 'localhost', immutable, compress, dev } = options
  const root = path.resolve(dir)

  const fileFor = (pathname: string) => fileIn(root, pathname)

  function send(req: http.IncomingMessage, res: http.ServerResponse, status: number, file: string, built = false) {
    if (!isFile(file)) return res.writeHead(404).end()
    if (status === 200 && !(immutable && built)) {
      const tag = tagOf(file)
      res.setHeader('etag', tag)
      res.setHeader('cache-control', 'no-cache')
      if (has(req, tag)) return res.writeHead(304).end()
    }
    const type = typeOf(file)
    const sent = compress ? compressed(req, res, file, built) : { file, through: [] }
    // Text goes compressed, where a part would be of no use.
    let range: ReturnType<typeof rangeOf>
    if (status === 200 && !compressible(type)) {
      const { size } = fs.statSync(file)
      res.setHeader('accept-ranges', 'bytes')
      // Its tag is weak, which `if-range` cannot go by.
      if (req.method === 'GET' && !req.headers['if-range']) range = rangeOf(req.headers.range, size)
      if (range && range.start > range.end) return res.writeHead(416, { 'content-range': `bytes */${size}`, 'content-length': 0 }).end()
      if (range) res.setHeader('content-range', `bytes ${range.start}-${range.end}/${size}`)
      res.setHeader('content-length', range ? range.end - range.start + 1 : size)
    }
    res.writeHead(range ? 206 : status, { 'content-type': type })
    pipeline([fs.createReadStream(sent.file, range), ...sent.through, res], () => {})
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
    log?.(req, res)
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
    const [pathname = '/'] = req.url!.split('?')
    const name = pathname.slice(publicPath.length)
    const post = dev && req.method === 'POST' && pathname.startsWith(publicPath) && Object.hasOwn(dev.post, name) && dev.post[name]
    if (post) return sameOrigin(req) ? handle(post, req, res) : res.writeHead(403).end()
    const reads = req.method === 'GET' || req.method === 'HEAD'
    if (image && reads && pathname === imagePath) return handle(image, req, res)
    if (!reads) return res.writeHead(405).end()
    if (dev && pathname.startsWith(publicPath)) {
      const built = fileIn(path.resolve(dev.files), name)
      return built ? send(req, res, 200, built) : res.writeHead(404).end()
    }
    const file = fileFor(pathname)
    if (file) {
      const built = pathname.startsWith(publicPath)
      if (immutable && built) res.setHeader('cache-control', 'public, max-age=31536000, immutable')
      return send(req, res, 200, file, built)
    }
    // A missing asset must not be answered by a route, or an old tab runs a page as a script.
    if (pathname.startsWith(publicPath)) return send(req, res, 404, path.join(root, '404.html'))
    if (page) return handle(page, req, res)
    const known = matchRoute(typeof patterns === 'function' ? patterns() : patterns, pathname)
    if (!known) return send(req, res, 404, path.join(root, '404.html'))
    // As on a static host: the prerendered page, or else the shell.
    const written = pathname === '/' ? path.join(root, 'index.html') : fileFor(`${pathname.replace(/\/$/, '')}.html`)
    send(req, res, 200, written ?? path.join(root, '_shell.html'))
  })

  const sockets = new Set<net.Socket>()
  if (dev) {
    server.on('upgrade', (req, socket: net.Socket, head) => {
      sockets.add(socket)
      socket.on('error', () => socket.destroy())
      socket.on('close', () => sockets.delete(socket))
      // It carries the source as it compiles.
      if (!sameOrigin(req)) return socket.destroy()
      dev.upgrade(req, socket, head)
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
  // Takes no new request, and calls back once those in hand are answered.
  const drain = (done: () => void) => {
    server.close(done)
    // Else a kept connection holds the server open for seconds after its answer.
    setInterval(() => server.closeIdleConnections(), 100).unref()
  }
  return { port: (server.address() as { port: number }).port, close, drain }
}
