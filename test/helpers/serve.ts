import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const types: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.webp': 'image/webp' }

// A static host with the build's rules: a file, then its .html, then the shell.
export async function serveAll(dir: string, broken: (file: string) => boolean = () => false) {
  const requests: string[] = []
  const server = http.createServer((req, res) => {
    requests.push(req.url!)
    let { pathname } = new URL(req.url!, 'http://x')
    try {
      pathname = decodeURIComponent(pathname)
    } catch {
      // Names no file.
    }
    const asked = path.join(dir, pathname)
    const isFile = (f: string) => fs.statSync(f, { throwIfNoEntry: false })?.isFile()
    const shell = isFile(path.join(dir, '_shell.html')) ? '_shell.html' : 'index.html'
    const file = [asked, `${asked.replace(/\/$/, '')}.html`].find(isFile) ?? path.join(dir, asked === `${dir}/` ? 'index.html' : shell)
    if (broken(file)) return res.writeHead(404).end()
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  const { port } = server.address() as { port: number }
  return { origin: `http://localhost:${port}`, requests, close: () => void server.close() }
}
