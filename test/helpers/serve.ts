import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const types: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }

// A static host that answers every unknown path with index.html.
export async function serveAll(dir: string, broken: (file: string) => boolean = () => false) {
  const requests: string[] = []
  const server = http.createServer((req, res) => {
    requests.push(req.url!)
    const asked = path.join(dir, new URL(req.url!, 'http://x').pathname)
    const file = fs.statSync(asked, { throwIfNoEntry: false })?.isFile() ? asked : path.join(dir, 'index.html')
    if (broken(file)) return res.writeHead(404).end()
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const { port } = server.address() as { port: number }
  return { origin: `http://localhost:${port}`, requests, close: () => void server.close() }
}
