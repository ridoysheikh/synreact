import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { pipeline, Readable } from 'node:stream'
import v8 from 'node:v8'
import type { Assets } from './assets.ts'
import { htmlPage, htmlParts } from './html.ts'
import type { Rendered } from './render/page.tsx'
import type { Params } from './routes/match.ts'
import { payloadTag } from './render/payload.ts'
import { startServer } from './server.ts'

export type Render = (url: URL, signal: AbortSignal) => Promise<Rendered>
export type ServerBundle = {
  render: Render
  listen(dir: string): unknown
  // The URLs to prerender.
  urls(): Promise<{ pattern: string; params: Params }[]>
  // Dev only: the files it was built with.
  compiled: string[]
}

export const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }

const aborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))

export const loadTimeout = () => Number(process.env.SYNJS_LOAD_TIMEOUT ?? 10_000)

// A failure, or a `load` that never answers, becomes a shell.
export async function renderWithin(render: Render, url: URL, timeout: number, controller = new AbortController()) {
  const { signal } = controller
  // Without a limit a hung `load` would hold its request and memory for ever.
  const timer = setTimeout(() => controller.abort(new Error(`No answer within ${timeout} ms`)), timeout)
  try {
    return await Promise.race([render(url, signal), aborted(signal)])
  } catch (error) {
    return { kind: 'shell', status: 500, error } satisfies Rendered
  } finally {
    clearTimeout(timer)
  }
}

export const pageParts = (page: Extract<Rendered, { kind: 'page' }>, { scripts, styles }: Assets) =>
  htmlParts([...(styles[page.pattern] ?? []), ...scripts], page.head, payloadTag(page.payload))

export const needsOrigin = (address: string) =>
  `load() fetches "${address}", which only the browser can resolve. ` +
  'To render such pages on the server, set apiBase in synjs.config.ts to a full URL.'

// Said once: the one setting mends every page.
let toldOfOrigin = false

export function renderedPage(render: Render, assets: Assets, timeout: number) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const controller = new AbortController()
    res.on('close', () => res.writableEnded || controller.abort())
    const url = new URL(`http://localhost${req.url}`)
    let result = await renderWithin(render, url, timeout, controller)
    if (res.destroyed) return

    if (result.kind === 'redirect') {
      // The target may come from the request, and need not be a URL at all.
      const to = URL.parse(result.location, url)
      if (to) {
        const location = to.origin === url.origin ? to.pathname + to.search + to.hash : to.href
        return res.writeHead(307, { location }).end()
      }
      result = { kind: 'shell', status: 500, error: new Error(`Cannot redirect to ${result.location}`) }
    }
    if (result.kind === 'shell') {
      if (result.needs !== undefined && !toldOfOrigin) {
        toldOfOrigin = true
        console.log(`${req.url}: ${needsOrigin(result.needs)}`)
      }
      if (result.error) {
        console.error(`${req.url}:`, result.error)
        console.error("If this page needs the browser to render, add `export const render = 'browser'` to it.")
      }
      return res.writeHead(result.status, headers).end(htmlPage(assets.scripts))
    }
    const { body } = result
    const [before, after] = pageParts(result, assets)
    res.writeHead(result.status, headers)
    async function* page() {
      yield before
      yield* body
      yield after
    }
    pipeline(Readable.from(page()), res, () => {})
  }
}

export async function serve(dir: string, render: Render) {
  // A burst of requests would else grow V8's young space, a third more memory at the peak.
  v8.setFlagsFromString('--semi-space-growth-factor=1')
  const assets: Assets = JSON.parse(fs.readFileSync(path.join(dir, 'assets.json'), 'utf8'))
  const host = process.env.HOST ?? '0.0.0.0'
  const server = await startServer({
    dir: path.join(dir, 'static'),
    port: Number(process.env.PORT ?? 3000),
    host,
    immutable: true,
    page: renderedPage(render, assets, loadTimeout()),
  })
  console.log(`http://${host === '0.0.0.0' ? 'localhost' : host}:${server.port}`)
  return server
}
