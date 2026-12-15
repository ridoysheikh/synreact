import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { pipeline, Readable } from 'node:stream'
import type { Assets } from './assets.ts'
import { htmlPage, htmlParts } from './html.ts'
import type { Rendered } from './render/page.tsx'
import { payloadTag } from './render/payload.ts'
import { startServer } from './server.ts'

export type Render = (url: URL, signal: AbortSignal) => Promise<Rendered>

const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }

const aborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))

export function renderedPage(render: Render, { scripts, styles }: Assets, timeout: number) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const controller = new AbortController()
    const { signal } = controller
    // A `load` that never answers would otherwise hold its request and memory for ever.
    const timer = setTimeout(() => controller.abort(new Error(`No answer within ${timeout} ms`)), timeout)
    res.on('close', () => res.writableEnded || controller.abort())
    let url: URL | undefined
    let result: Rendered
    try {
      url = new URL(`http://localhost${req.url}`)
      result = await Promise.race([render(url, signal), aborted(signal)])
    } catch (error) {
      result = { kind: 'shell', status: 500, error }
    }
    clearTimeout(timer)
    if (res.destroyed) return

    if (result.kind === 'redirect') {
      const to = new URL(result.location, url)
      const location = to.origin === url!.origin ? to.pathname + to.search + to.hash : to.href
      return res.writeHead(307, { location }).end()
    }
    if (result.kind === 'shell') {
      if (result.error) {
        console.error(`${req.url}:`, result.error)
        console.error("If this page needs the browser to render, add `export const render = 'browser'` to it.")
      }
      return res.writeHead(result.status, headers).end(htmlPage(scripts))
    }
    const { body, head, payload, status } = result
    const [before, after] = htmlParts([...(styles[result.pattern] ?? []), ...scripts], head, payloadTag(payload))
    res.writeHead(status, headers)
    async function* page() {
      yield before
      yield* body
      yield after
    }
    pipeline(Readable.from(page()), res, () => {})
  }
}

export async function serve(dir: string, render: Render) {
  const assets: Assets = JSON.parse(fs.readFileSync(path.join(dir, 'assets.json'), 'utf8'))
  const host = process.env.HOST ?? '0.0.0.0'
  const server = await startServer({
    dir: path.join(dir, 'static'),
    port: Number(process.env.PORT ?? 3000),
    host,
    immutable: true,
    page: renderedPage(render, assets, Number(process.env.SYNJS_LOAD_TIMEOUT ?? 10_000)),
  })
  console.log(`http://${host === '0.0.0.0' ? 'localhost' : host}:${server.port}`)
}
