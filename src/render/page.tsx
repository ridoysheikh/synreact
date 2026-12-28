import { renderToReadableStream } from 'react-dom/server'
import { headTags, langOf, MetaSink } from '../runtime/head.ts'
import { createFetch } from '../runtime/load.ts'
import { runProxy, signalOf, type Proxied } from '../runtime/proxy.ts'
import type { AppManifest } from '../runtime/manifest.ts'
import { currentJar } from '../runtime/cookies.ts'
import { routeHeaders } from '../runtime/response-headers.ts'
import { resolve, routeMeta, runLoad } from '../runtime/resolve.ts'
import { Router } from '../runtime/router.tsx'
import { NotFoundSignal, Redirect } from '../runtime/signals.ts'
import type { Payload } from './payload.ts'

export type Rendered = (
  | {
      kind: 'page'
      status: 200 | 404
      // Says which styles to link: the route's pattern, or '' for not-found.
      pattern: string
      lang: string
      head: string
      body: ReadableStream<Uint8Array>
      payload: Payload
    }
  | { kind: 'redirect'; location: string }
  // `needs` is an address `load` fetches that the server cannot resolve.
  // `pattern` is there if the browser is to render this route.
  | { kind: 'shell'; status: 200 | 500; pattern?: string; error?: unknown; needs?: string }
) & { headers?: Headers }

// What a static page rendered as. Kept by URL, for a server to send again.
export type Cached = Pick<Extract<Rendered, { kind: 'page' }>, 'pattern' | 'lang' | 'head' | 'payload'> & {
  html: string
  headers: [string, string][]
}
const cacheLimit = 200

// `headers` are the request's. A prerender has none. `proxied` is there if the proxy has run already.
type Context = { apiBase?: string; signal: AbortSignal; headers?: Headers; cache?: Map<string, Cached>; proxied?: Proxied }

const failed = (error: unknown): Rendered => ({ kind: 'shell', status: 500, error })

export async function renderPage(app: AppManifest, url: URL, context: Context): Promise<Rendered> {
  // Static pages are made without the proxy, which runs when someone asks.
  const proxied: Omit<Proxied, 'headers'> & { headers?: Headers } =
    context.proxied ?? (context.headers ? await runProxy(app, url, context.headers) : { target: url })
  const rendered = await renderProxied(app, url, proxied, context)
  // What the proxy sets comes last, so that it can replace the rest.
  const headers = rendered.headers ?? new Headers()
  for (const [name, value] of proxied.headers ?? []) {
    if (name === 'set-cookie') headers.append(name, value)
    else headers.set(name, value)
  }
  return { ...rendered, headers }
}

async function renderProxied(
  app: AppManifest,
  url: URL,
  { target, stopped }: Omit<Proxied, 'headers'>,
  { apiBase, signal, cache }: Context,
): Promise<Rendered> {
  const jar = currentJar()
  // What the proxy asked for does not make the page differ.
  if (jar) jar.used = false
  try {
    const route = await resolve(app, target)
    const headersOf = (data: unknown) =>
      routeHeaders([...(route.layoutModules ?? []), route.page], { data, params: route.params, url })
    if (route.mode === 'browser' && stopped === undefined) {
      // A page the server does not load has no headers of its own.
      if (target.href === url.href) return { kind: 'shell', status: 200, pattern: route.pattern, headers: headersOf(undefined) }
      // The browser would not know where the server sent it.
      throw new Error(
        `proxy.ts rewrote ${url.pathname} to ${target.pathname}, a page that renders in the browser. ` +
          'A rewrite needs a page the server renders. Redirect instead.',
      )
    }
    // A static page is the same for everyone: not rewritten, no query, no store set for this visitor, and not yet failed.
    const kept = route.mode === 'static' && stopped === undefined && !url.search && target.href === url.href && !jar?.state.size
    const hit = kept ? cache?.get(url.pathname) : undefined
    if (hit) return { kind: 'page', status: 200, ...hit, headers: new Headers(hit.headers), body: new Response(hit.html).body! }
    let needs: string | undefined
    const fetch = createFetch(apiBase, (address) => (needs = address))
    let { data, layoutData, thrown } =
      stopped === undefined ? await runLoad(route, target, { fetch, signal }) : { data: undefined, layoutData: undefined, thrown: signalOf(stopped) }
    // Whatever `load` made of that failure, the browser would not see it.
    if (needs !== undefined) return { kind: 'shell', status: 200, pattern: route.pattern, needs }
    // Rendering sees what the browser will read back, so that both render the same.
    const json = JSON.stringify({ data, layoutData })
    ;({ data, layoutData } = JSON.parse(json))

    // Twice, as rendering may itself call notFound().
    for (let pass = 0; ; pass++) {
      if (thrown instanceof Redirect) return { kind: 'redirect', location: thrown.href }
      const notFound = thrown instanceof NotFoundSignal
      if (thrown !== undefined && !notFound) return failed(thrown)
      try {
        const initial = { ...route, url, data, layoutData, thrown, id: 0 }
        const sink = new MetaSink()
        const body = await renderToReadableStream(<Router app={app} initial={initial} sink={sink} />, { signal, onError: () => {} })
        // Components say what they want in the head as they render.
        await body.allReady
        sink.base = routeMeta(route, { data, params: route.params })
        const meta = notFound ? {} : sink.all()
        const lang = langOf(meta)
        const head = headTags(meta)
        const payload: Payload = {
          path: url.pathname,
          search: url.search,
          data,
          ...(layoutData && { layoutData }),
          ...(jar?.state.size && { stores: Object.fromEntries(jar.state) }),
          ...(notFound && { notFound }),
          ...(target.href !== url.href && { rewrite: target.pathname + target.search }),
        }
        const pattern = route.pattern ?? ''
        const own = headersOf(data)
        // One that read a cookie, or set a store, is this visitor's alone.
        if (kept && cache && !notFound && !jar?.used && !jar?.state.size) {
          const html = await new Response(body).text()
          if (cache.size >= cacheLimit) cache.delete(cache.keys().next().value!)
          cache.set(url.pathname, { pattern, lang, head, payload, html, headers: [...own] })
          return { kind: 'page', status: 200, pattern, lang, head, payload, headers: own, body: new Response(html).body! }
        }
        return { kind: 'page', status: notFound ? 404 : 200, pattern, lang, head, body, payload, headers: own }
      } catch (error) {
        if (pass || !(error instanceof Redirect || error instanceof NotFoundSignal)) return failed(error)
        thrown = error
      }
    }
  } catch (error) {
    return failed(error)
  }
}
