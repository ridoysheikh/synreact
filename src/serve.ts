import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { Readable } from 'node:stream'
import v8 from 'node:v8'
import type { Assets } from './assets.ts'
import { sendPage, sendParts } from './compress.ts'
import { htmlParts, preloadTags, shells } from './html.ts'
import { imageHandler, imageLimits } from './images/resize.ts'
import type { ImageSettings } from './images/url.ts'
import { readJson } from './json.ts'
import { logRequest } from './requests.ts'
import type { Rendered, Unfinished } from './render/page.tsx'
import type { Visit } from './render/register.ts'
import type { Params } from './routes/match.ts'
import { lateTag, payloadTag, type Late } from './render/payload.ts'
import { addresses, startServer } from './server.ts'
import { securityHeaders, siteSettings, type SiteSettings } from './settings.ts'

export type Render = (url: URL, signal: AbortSignal, headers?: Headers) => Promise<Rendered>
export type ServerBundle = {
  render(url: URL, signal: AbortSignal, headers?: Headers, options?: { visit?: Visit }): Promise<Rendered>
  // Runs the proxy, for a render that comes later.
  proxy(url: URL, headers: Headers): Promise<Visit>
  listen(dir: string): unknown
  // The HTML of the loader, if there is one.
  loader(): Promise<string>
  // The URLs to prerender.
  urls(): Promise<{ pattern: string; params: Params }[]>
  // The headers of each route that do not need a request.
  headerRules(): Promise<{ pattern: string; headers: Record<string, string>; dynamic: boolean }[]>
  // Dev only: the files it was built with.
  compiled: string[]
}

export const headers = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }

const aborted = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))

export const loadTimeout = () => Number(process.env.SYNREACT_LOAD_TIMEOUT ?? 10_000)

// Without a limit a hung `load` or proxy would hold its request and memory for ever.
export async function within<T>(timeout: number, work: (signal: AbortSignal) => Promise<T>, controller = new AbortController()) {
  const timer = setTimeout(() => controller.abort(new Error(`No answer within ${timeout} ms`)), timeout)
  try {
    return await Promise.race([work(controller.signal), aborted(controller.signal)])
  } finally {
    clearTimeout(timer)
  }
}

// A failure, or a `load` that never answers, becomes a shell.
export const renderWithin = (render: Render, url: URL, timeout: number, controller?: AbortController, headers?: Headers): Promise<Rendered> =>
  within(timeout, (signal) => render(url, signal, headers), controller).catch((error) => ({ kind: 'shell', status: 500, error }))

export const pageParts = (page: Extract<Rendered, { kind: 'page' }>, { scripts, styles, preloads }: Assets) =>
  htmlParts([...(styles[page.pattern] ?? []), ...scripts], page.lang, page.head, payloadTag(page.payload) + preloadTags(preloads[page.pattern]), '', page.late ? 'async' : 'defer')

export const needsOrigin = (address: string) =>
  `load() fetches "${address}", which only the browser can resolve. ` +
  'To render such pages on the server, set apiBase in synreact.config.ts to a full URL.'

// Said once: the one setting mends every page.
let toldOfOrigin = false

function logUnfinished(address: string | undefined, { error, needs }: Unfinished) {
  if (needs !== undefined && !toldOfOrigin) {
    toldOfOrigin = true
    console.log(`${address}: ${needsOrigin(needs)}`)
  }
  if (error) console.error(`${address}:`, error)
}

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
  res.statusCode = status
}

export function renderedPage(render: Render, assets: Assets, timeout: number, shell: (pattern?: string) => string) {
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
        // A path that starts with `//` would name another site.
        const location = to.origin === url.origin && !to.pathname.startsWith('//') ? to.pathname + to.search + to.hash : to.href
        begin(res, 307, { location }, result.headers)
        return res.end()
      }
      result = { kind: 'shell', status: 500, error: new Error(`Cannot redirect to ${result.location}`) }
    }
    if (result.kind === 'shell') {
      logUnfinished(req.url, result)
      if (result.error) console.error("If this page needs the browser to render, add `export const render = 'browser'` to it.")
      begin(res, result.status, headers, result.headers)
      return res.end(shell(result.pattern))
    }
    const { body, late } = result
    const { before, after, end } = pageParts(result, assets)
    begin(res, result.status, headers, result.headers)
    if (late) {
      // Else Nginx keeps an answer until it is whole.
      res.setHeader('x-accel-buffering', 'no')
      const unfinished = (why: Unfinished) => {
        if (!res.destroyed) logUnfinished(req.url, why)
        return lateTag({ failed: true })
      }
      const rest = within(timeout, () => late, controller)
        .then((done) => ('error' in done || 'needs' in done ? unfinished(done) : lateTag(done as Late)))
        .catch((error) => unfinished({ error }))
      async function* parts() {
        yield before + (await new Response(body).text()) + after
        yield (await rest) + end
      }
      return sendParts(req, res, parts())
    }
    async function* page() {
      yield before
      yield* body
      yield after + end
    }
    await sendPage(req, res, Readable.from(page()))
  }
}

type ServeOptions = { images?: Pick<ImageSettings, 'hosts' | 'quality'>; loader?: string; site?: SiteSettings }

export async function serve(dir: string, render: Render, { images, loader, site = siteSettings({}) }: ServeOptions = {}) {
  // A burst of requests would else grow V8's young space, a third more memory at the peak.
  v8.setFlagsFromString('--semi-space-growth-factor=1')
  const assets: Assets = readJson(path.join(dir, 'assets.json'))
  const host = process.env.HOST ?? '0.0.0.0'
  const rendered = renderedPage(render, assets, loadTimeout(), shells(assets, site.lang, loader))
  const server = await startServer({
    dir: path.join(dir, 'static'),
    port: Number(process.env.PORT ?? 3000),
    host,
    immutable: true,
    compress: true,
    headers: securityHeaders(site),
    image: imageHandler({
      roots: [path.join(dir, 'static')],
      cacheDir: path.join(dir, 'image-cache'),
      hosts: images?.hosts ?? [],
      quality: images?.quality,
      ...imageLimits(site.images),
    }),
    page: rendered,
    // Without the query, which can carry tokens into logs that are kept.
    log: (req, res) => logRequest(req, res, req.url!.split('?')[0]),
  })
  console.log(addresses(host, server.port)[0])
  // A container's stop. As its first process Node would ignore it, and elsewhere it would cut answers off.
  for (const signal of ['SIGTERM', 'SIGINT'] as const)
    process.once(signal, () => {
      server.drain(() => process.exit(0))
      // Not for ever: a second signal ends it at once.
      setTimeout(() => process.exit(0), loadTimeout()).unref()
    })
  return server
}
