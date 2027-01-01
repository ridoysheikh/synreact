import { renderToReadableStream } from 'react-dom/server'
import { headTags, langOf, MetaSink } from '../runtime/head.ts'
import { createFetch } from '../runtime/load.ts'
import { runProxy, signalOf, type Proxied } from '../runtime/proxy.ts'
import type { AppManifest } from '../runtime/manifest.ts'
import { currentJar } from '../runtime/cookies.ts'
import { routeHeaders } from '../runtime/response-headers.ts'
import { earlyMeta, hasLoad, resolve, routeMeta, runLoad, type Route } from '../runtime/resolve.ts'
import { Router } from '../runtime/router.tsx'
import { NotFoundSignal, Redirect } from '../runtime/signals.ts'
import { builtSite } from '../settings.ts'
import type { Late, Payload } from './payload.ts'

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
      // Of a `stream` page, what comes once `load` is done.
      late?: Promise<Late | Unfinished>
    }
  | { kind: 'redirect'; location: string }
  // `pattern` is there if the browser is to render this route.
  | ({ kind: 'shell'; status: 200 | 500; pattern?: string } & Unfinished)
) & { headers?: Headers }
// Why a page is left to the browser. `needs` is an address `load` fetches that the server cannot resolve.
export type Unfinished = { error?: unknown; needs?: string }

// What a static page rendered as. Kept by URL, for a server to send again.
export type Cached = Pick<Extract<Rendered, { kind: 'page' }>, 'pattern' | 'lang' | 'head' | 'payload'> & {
  html: string
  headers: [string, string][]
  // When it is to be made again, and how long the next one is good for, in ms.
  renew?: { at: number; every: number }
}
// From synreact.config.ts, as the server was built.
const limits = builtSite().pages

// `headers` are the request's. A prerender has none. `proxied` is there if the proxy has run already.
type Context = {
  apiBase?: string
  signal: AbortSignal
  headers?: Headers
  cache?: Map<string, Cached>
  proxied?: Proxied
  // Makes an old page again, on the side.
  onOld?: () => void
}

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
  { apiBase, signal, cache, onOld }: Context,
): Promise<Rendered> {
  const jar = currentJar()
  // What the proxy asked for does not make the page differ.
  if (jar) jar.used = false
  try {
    const route = await resolve(app, target)
    const headersOf = (data: unknown) => {
      const own = routeHeaders([...(route.layoutModules ?? []), route.page], { data, params: route.params, url })
      if (route.noCache && !own.has('cache-control')) own.set('cache-control', 'no-store')
      return own
    }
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
    const kept = limits.max > 0 && route.mode === 'static' && stopped === undefined && !url.search && target.href === url.href && !jar?.state.size
    const hit = kept ? cache?.get(url.pathname) : undefined
    if (hit) {
      const { renew, html, headers, ...page } = hit
      if (renew && Date.now() >= renew.at) {
        // Moved on first, so that it is asked for once.
        renew.at = Date.now() + renew.every
        onOld?.()
      }
      return { kind: 'page', status: 200, ...page, headers: new Headers(headers), body: new Response(html).body! }
    }
    if (route.mode === 'stream' && stopped === undefined && hasLoad(route))
      return { ...(await renderEarly(app, route, url, target, { apiBase, signal })), headers: headersOf(undefined) }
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
        // A page's `meta` reads data that a page not found never had.
        if (!notFound) sink.base = routeMeta(route, { data, params: route.params })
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
          if (cache.size >= limits.max) cache.delete(cache.keys().next().value!)
          const said = [...(route.layoutModules ?? []), route.page].map((module) => module?.revalidate).filter((n) => n !== undefined)
          const seconds = said.length ? Math.min(...said) : limits.revalidate
          const renew = seconds === undefined ? undefined : { at: Date.now() + seconds * 1000, every: seconds * 1000 }
          cache.set(url.pathname, { pattern, lang, head, payload, html, headers: [...own], renew })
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

// The page as it is while it loads, and the promise of the rest.
async function renderEarly(
  app: AppManifest,
  route: Route,
  url: URL,
  target: URL,
  { apiBase, signal }: Pick<Context, 'apiBase' | 'signal'>,
): Promise<Rendered> {
  let needs: string | undefined
  const fetch = createFetch(apiBase, (address) => (needs = address))
  // Begun first, so that rendering does not hold it up.
  const loading = runLoad(route, target, { fetch, signal })
  const sink = new MetaSink()
  const initial = { ...route, url, pending: true, id: 0 }
  const body = await renderToReadableStream(<Router app={app} initial={initial} sink={sink} />, { signal, onError: () => {} })
  await body.allReady
  sink.base = earlyMeta(route)
  const meta = sink.all()
  const jar = currentJar()
  const known = new Map(jar?.state)
  const payload: Payload = {
    path: url.pathname,
    search: url.search,
    pending: true,
    ...(known.size && { stores: Object.fromEntries(known) }),
    ...(target.href !== url.href && { rewrite: target.pathname + target.search }),
  }
  const late = loading.then(({ data, layoutData, thrown }): Late | Unfinished => {
    if (needs !== undefined) return { needs }
    const set = [...(jar?.state ?? [])].filter(([name, state]) => known.get(name) !== state)
    const stores = set.length ? { stores: Object.fromEntries(set) } : {}
    if (thrown instanceof Redirect) return { ...stores, redirect: thrown.href }
    if (thrown instanceof NotFoundSignal) return { ...stores, notFound: true }
    if (thrown !== undefined) return { error: thrown }
    return { ...stores, data, ...(layoutData && { layoutData }) }
  })
  return { kind: 'page', status: 200, pattern: route.pattern ?? '', lang: langOf(meta), head: headTags(meta), body, payload, late }
}
