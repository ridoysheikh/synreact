import { renderToReadableStream } from 'react-dom/server'
import { headTags, metaOf } from '../runtime/head.ts'
import { createFetch } from '../runtime/load.ts'
import { runProxy, type Proxied } from '../runtime/proxy.ts'
import type { AppManifest } from '../runtime/manifest.ts'
import { resolve, runLoad } from '../runtime/resolve.ts'
import { Router } from '../runtime/router.tsx'
import { NotFoundSignal, Redirect } from '../runtime/signals.ts'
import type { Payload } from './payload.ts'

export type Rendered = (
  | {
      kind: 'page'
      status: 200 | 404
      // Says which styles to link: the route's pattern, or '' for not-found.
      pattern: string
      head: string
      body: ReadableStream<Uint8Array> & { allReady: Promise<void> }
      payload: Payload
    }
  | { kind: 'redirect'; location: string }
  // `needs` is an address `load` fetches that the server cannot resolve.
  | { kind: 'shell'; status: 200 | 500; error?: unknown; needs?: string }
) & { headers?: Headers }

// `headers` are the request's. A prerender has none.
type Context = { apiBase?: string; signal: AbortSignal; headers?: Headers }

const failed = (error: unknown): Rendered => ({ kind: 'shell', status: 500, error })

export async function renderPage(app: AppManifest, url: URL, context: Context): Promise<Rendered> {
  // Static pages are made without the proxies, which run when someone asks.
  const proxied: Proxied = context.headers ? await runProxy(app, url, context.headers) : { target: url }
  return { ...(await renderProxied(app, url, proxied, context)), headers: proxied.headers }
}

async function renderProxied(
  app: AppManifest,
  url: URL,
  { target, thrown: stopped }: Proxied,
  { apiBase, signal, headers }: Context,
): Promise<Rendered> {
  try {
    const route = await resolve(app, target)
    if (route.page?.render === 'browser' && stopped === undefined) return { kind: 'shell', status: 200 }
    let needs: string | undefined
    const fetch = createFetch(apiBase, (address) => (needs = address))
    let { data, thrown } =
      stopped === undefined ? await runLoad(route, target, { fetch, signal }) : { data: undefined, thrown: stopped }
    // Whatever `load` made of that failure, the browser would not see it.
    if (needs !== undefined) return { kind: 'shell', status: 200, needs }
    // Rendering sees what the browser will read back, so that both render the same.
    const json = JSON.stringify(data)
    data = json === undefined ? undefined : JSON.parse(json)

    // Twice, as rendering may itself call notFound().
    for (let pass = 0; ; pass++) {
      if (thrown instanceof Redirect) return { kind: 'redirect', location: thrown.href }
      const notFound = thrown instanceof NotFoundSignal
      if (thrown !== undefined && !notFound) return failed(thrown)
      try {
        const initial = { ...route, url, data, thrown, id: 0 }
        const body = await renderToReadableStream(<Router app={app} initial={initial} />, { signal, onError: () => {} })
        const head = notFound ? '' : headTags(metaOf(route.page, { data, params: route.params }))
        const payload: Payload = {
          path: url.pathname,
          search: url.search,
          data,
          ...(notFound && { notFound }),
          ...(headers && { proxied: true }),
          ...(target.href !== url.href && { rewrite: target.pathname + target.search }),
        }
        const pattern = route.pattern ?? ''
        return { kind: 'page', status: notFound ? 404 : 200, pattern, head, body, payload }
      } catch (error) {
        if (pass || !(error instanceof Redirect || error instanceof NotFoundSignal)) return failed(error)
        thrown = error
      }
    }
  } catch (error) {
    return failed(error)
  }
}
