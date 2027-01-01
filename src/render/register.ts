import { AsyncLocalStorage } from 'node:async_hooks'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Params } from '../routes/match.ts'
import type { AppManifest } from '../runtime/manifest.ts'
import { builtSettings } from '../images/url.ts'
import { queue } from '../queue.ts'
import { provideApart } from '../runtime/cache.ts'
import { cookiesOf, provideJar, type Jar } from '../runtime/cookies.ts'
import { runProxy, type Proxied } from '../runtime/proxy.ts'
import { fixedHeaders } from '../runtime/response-headers.ts'
import { loadTimeout, serve, within } from '../serve.ts'
import { builtSite } from '../settings.ts'
import { renderPage, type Cached } from './page.tsx'

// `null` inside `cached()`, which has no visitor.
const requests = new AsyncLocalStorage<Jar | null>()
provideJar(() => {
  const jar = requests.getStore()
  if (jar === null)
    throw new Error('cookies() and stores belong to one visitor, and cached() is shared by all. Read them outside it, and put what differs in its key.')
  return jar
})
provideApart((work) => requests.run(null, work))

// What the proxy made of a request, for a render that comes later.
export type Visit = { jar?: Jar; proxied: Proxied }

const jarFor = (request: Headers): Jar => ({ request: cookiesOf(request.get('cookie')), response: new Headers(), state: new Map() })

// `cookies()` sees the request's cookies while `work` runs, and what it sets goes back in the headers.
function withCookies<T extends { headers?: Headers }>(jar: Jar | undefined, work: () => Promise<T>) {
  if (!jar) return work()
  return requests.run(jar, async () => {
    const result = await work()
    const headers = new Headers(result.headers)
    for (const [name, value] of jar.response) headers.append(name, value)
    jar.sent = true
    return { ...result, headers }
  })
}

// The server bundle cannot export, so it registers on the global.
export function register(app: AppManifest, compiled: string[] = []) {
  const apiBase = process.env.SYNREACT_API_BASE
  const render = (url: URL, signal: AbortSignal, headers?: Headers, { cache, visit }: { cache?: Map<string, Cached>; visit?: Visit } = {}) => {
    const onOld = cache && (() => renew(url, cache))
    return withCookies(visit?.jar ?? (headers && jarFor(headers)), () => renderPage(app, url, { apiBase, signal, headers, cache, onOld, proxied: visit?.proxied }))
  }
  // Few at a time: each is a page being rendered beside those being asked for.
  const renewals = queue(2, 200)
  // Renders a kept page again, as for a visitor with no cookies, whom the proxy is not asked about.
  const renew = (url: URL, cache: Map<string, Cached>) =>
    void renewals(async () => {
      const path = url.pathname
      const made = new Map<string, Cached>()
      const visit = { proxied: { target: url, headers: new Headers() } }
      const result = await within(loadTimeout(), (signal) => render(url, signal, new Headers(), { cache: made, visit }))
      const next = made.get(path)
      if (next) {
        if (cache.has(path)) cache.set(path, next)
      } else if (result.kind === 'shell') console.error(`${path}:`, result.error ?? result.needs)
      // Gone, sent elsewhere, or now one visitor's alone.
      else cache.delete(path)
    }).catch((error) => console.error(`${url.pathname}:`, error))
  // Dev runs the proxy first, so as to build the page a rewrite leads to, and then renders with what it said.
  const proxy = async (url: URL, headers: Headers): Promise<Visit> => {
    const jar = jarFor(headers)
    return { jar, proxied: await requests.run(jar, () => runProxy(app, url, headers)) }
  }
  // Dev renders afresh, as its pages change.
  const kept = new Map<string, Cached>()
  const listen = async (dir: string) =>
    serve(dir, (url, signal, headers) => render(url, signal, headers, { cache: kept }), { images: builtSettings(), site: builtSite(), loader: await loader() })
  // The loader as plain HTML, for the page a browser renders.
  const loader = async () => (app.loader ? renderToStaticMarkup(createElement((await app.loader()).default)) : '')
  Object.assign(globalThis, { __synreact: { render, proxy, listen, loader, urls: () => knownUrls(app), headerRules: () => fixedRules(app), compiled } })
}

// The URLs the static build can render: fixed routes, and those `staticParams` names.
async function knownUrls(app: AppManifest) {
  const urls: { pattern: string; params: Params }[] = []
  for (const { pattern, page, mode } of app.routes) {
    if (mode === 'browser') continue
    try {
      const { staticParams } = await page()
      const all = pattern.includes('[') ? await staticParams?.() : [{}]
      urls.push(...(all ?? []).map((params) => ({ pattern, params })))
    } catch (error) {
      throw new Error(`${pattern}: ${(error as Error).message}`, { cause: error })
    }
  }
  return urls
}

// The fixed headers of each route, for an export to give a host.
async function fixedRules(app: AppManifest) {
  const rules: { pattern: string; headers: Record<string, string>; dynamic: boolean }[] = []
  for (const { pattern, page, layouts } of app.routes) {
    const modules = [...(await Promise.all(layouts.map((load) => load()))), await page()]
    rules.push({ pattern, ...fixedHeaders(modules) })
  }
  return rules
}
