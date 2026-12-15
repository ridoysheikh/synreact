import { renderToReadableStream } from 'react-dom/server'
import { headTags, metaOf } from '../runtime/head.ts'
import { createFetch } from '../runtime/load.ts'
import type { AppManifest } from '../runtime/manifest.ts'
import { resolve, runLoad } from '../runtime/resolve.ts'
import { Router } from '../runtime/router.tsx'
import { NotFoundSignal, Redirect } from '../runtime/signals.ts'
import type { Payload } from './payload.ts'

export type Rendered =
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

type Context = { apiBase?: string; signal: AbortSignal }

const failed = (error: unknown): Rendered => ({ kind: 'shell', status: 500, error })

export async function renderPage(app: AppManifest, url: URL, { apiBase, signal }: Context): Promise<Rendered> {
  try {
    const route = await resolve(app, url)
    if (route.page?.render === 'browser') return { kind: 'shell', status: 200 }
    let needs: string | undefined
    const fetch = createFetch(apiBase, (address) => (needs = address))
    let { data, thrown } = await runLoad(route, url, { fetch, signal })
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
        const payload: Payload = { path: url.pathname, search: url.search, data, ...(notFound && { notFound }) }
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
