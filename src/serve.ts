import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { pipeline, Readable } from 'node:stream'
import v8 from 'node:v8'
import type { Assets } from './assets.ts'
import { htmlPage, htmlParts } from './html.ts'
import { imageHandler } from './images/resize.ts'
import type { ImageSettings } from './images/url.ts'
import { readJson } from './json.ts'
import type { Rendered } from './render/page.tsx'
import type { Params } from './routes/match.ts'
import { payloadTag } from './render/payload.ts'
import { askHeader } from './runtime/proxy.ts'
import { startServer } from './server.ts'

export type Render = (url: URL, signal: AbortSignal, headers?: Headers) => Promise<Rendered>
export type ServerBundle = {
  render: Render
  // Where the proxies send a request.
  target(url: URL, headers: Headers): Promise<URL>
  // What the browser is told of the server proxy.
  answer(url: URL, headers: Headers): Promise<{ answer: object; headers: Headers }>
  listen(dir: string): unknown
  // The URLs to prerender.
  urls(): Promise<{ pattern: string; params: Params }[]>
  // Dev only: the files it was built with.
  compiled: string[]
}

export const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }

const aborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))

export const within = <T>(ms: number, work: Promise<T>) => Promise.race([work, aborted(AbortSignal.timeout(ms))])

export const loadTimeout = () => Number(process.env.SYNJS_LOAD_TIMEOUT ?? 10_000)

// A failure, or a `load` that never answers, becomes a shell.
export async function renderWithin(
  render: Render,
  url: URL,
  timeout: number,
  controller = new AbortController(),
  headers?: Headers,
) {
  const { signal } = controller
  // Without a limit a hung `load` would hold its request and memory for ever.
  const timer = setTimeout(() => controller.abort(new Error(`No answer within ${timeout} ms`)), timeout)
  try {
    return await Promise.race([render(url, signal, headers), aborted(signal)])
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

export const requestHeaders = ({ rawHeaders }: http.IncomingMessage) =>
  new Headers(rawHeaders.flatMap((name, i): [string, string][] => (i % 2 ? [] : [[name, rawHeaders[i + 1]!]])))

// The address as the visitor sees it, for a proxy that goes by host or scheme.
export function requestURL({ headers, url: address }: http.IncomingMessage) {
  const url = new URL(`http://localhost${address}`)
  if (headers.host) url.host = headers.host
  if (String(headers['x-forwarded-proto']).split(',')[0] === 'https') url.protocol = 'https:'
  return url
}

// What a proxy sets comes last, so that it can replace the rest.
function begin(res: http.ServerResponse, status: number, own: Record<string, string>, proxied?: Headers) {
  for (const [name, value] of Object.entries(own)) res.setHeader(name, value)
  for (const [name, value] of proxied ?? [])
    if (name === 'set-cookie') res.appendHeader(name, value)
    else res.setHeader(name, value)
  res.writeHead(status)
}

export const isAsk = ({ headers }: http.IncomingMessage) => headers[askHeader] !== undefined

export function proxyAnswer(answer: ServerBundle['answer'], timeout: number) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const result = await within(timeout, answer(requestURL(req), requestHeaders(req)))
    const own = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: askHeader }
    begin(res, 200, own, result.headers)
    res.end(JSON.stringify(result.answer))
  }
}

export function renderedPage(render: Render, assets: Assets, timeout: number) {
  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const controller = new AbortController()
    res.on('close', () => res.writableEnded || controller.abort())
    const url = requestURL(req)
    let result = await renderWithin(render, url, timeout, controller, requestHeaders(req))
    if (res.destroyed) return

    if (result.kind === 'redirect') {
      // The target may come from the request, and need not be a URL at all.
      const to = URL.parse(result.location, url)
      if (to) {
        const location = to.origin === url.origin ? to.pathname + to.search + to.hash : to.href
        begin(res, 307, { location }, result.headers)
        return res.end()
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
      begin(res, result.status, headers, result.headers)
      return res.end(htmlPage(assets.scripts))
    }
    const { body } = result
    const [before, after] = pageParts(result, assets)
    begin(res, result.status, headers, result.headers)
    async function* page() {
      yield before
      yield* body
      yield after
    }
    pipeline(Readable.from(page()), res, () => {})
  }
}

type ServeOptions = { answer?: ServerBundle['answer']; images?: Pick<ImageSettings, 'hosts' | 'quality'> }

export async function serve(dir: string, render: Render, { answer, images }: ServeOptions = {}) {
  // A burst of requests would else grow V8's young space, a third more memory at the peak.
  v8.setFlagsFromString('--semi-space-growth-factor=1')
  const assets: Assets = readJson(path.join(dir, 'assets.json'))
  const host = process.env.HOST ?? '0.0.0.0'
  const rendered = renderedPage(render, assets, loadTimeout())
  const server = await startServer({
    dir: path.join(dir, 'static'),
    port: Number(process.env.PORT ?? 3000),
    host,
    immutable: true,
    image: imageHandler({
      roots: [path.join(dir, 'static')],
      cacheDir: path.join(dir, 'image-cache'),
      hosts: images?.hosts ?? [],
      quality: images?.quality,
    }),
    page: (req, res) => (answer && isAsk(req) ? proxyAnswer(answer, loadTimeout()) : rendered)(req, res),
  })
  console.log(`http://${host === '0.0.0.0' ? 'localhost' : host}:${server.port}`)
  return server
}
