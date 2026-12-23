import { AsyncLocalStorage } from 'node:async_hooks'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Params } from '../routes/match.ts'
import type { AppManifest } from '../runtime/manifest.ts'
import { builtSettings } from '../images/url.ts'
import { cookiesOf, provideJar, type Jar } from '../runtime/cookies.ts'
import { runProxy } from '../runtime/proxy.ts'
import { fixedHeaders } from '../runtime/response-headers.ts'
import { serve } from '../serve.ts'
import { builtSite } from '../settings.ts'
import { renderPage, type Cached } from './page.tsx'

const requests = new AsyncLocalStorage<Jar>()
provideJar(() => requests.getStore())

// `cookies()` sees the request's cookies while `work` runs, and what it sets goes back in the headers.
function withCookies<T extends { headers?: Headers }>(request: Headers | undefined, work: () => Promise<T>) {
  if (!request) return work()
  const jar: Jar = { request: cookiesOf(request.get('cookie')), response: new Headers(), state: new Map() }
  return requests.run(jar, async () => {
    const result = await work()
    const headers = new Headers(result.headers)
    for (const [name, value] of jar.response) headers.append(name, value)
    return { ...result, headers }
  })
}

// The server bundle cannot export, so it registers on the global.
export function register(app: AppManifest, compiled: string[] = []) {
  const apiBase = process.env.SYNREACT_API_BASE
  const render = (url: URL, signal: AbortSignal, headers?: Headers, cache?: Map<string, Cached>) =>
    withCookies(headers, () => renderPage(app, url, { apiBase, signal, headers, cache }))
  // Dev asks, so as to build the page a rewrite leads to.
  const target = async (url: URL, headers: Headers) => (await withCookies(headers, () => runProxy(app, url, headers))).target
  // Dev renders afresh, as its pages change.
  const kept = new Map<string, Cached>()
  const listen = async (dir: string) =>
    serve(dir, (url, signal, headers) => render(url, signal, headers, kept), { images: builtSettings(), site: builtSite(), loader: await loader() })
  // The loader as plain HTML, for the page a browser renders.
  const loader = async () => (app.loader ? renderToStaticMarkup(createElement((await app.loader()).default)) : '')
  Object.assign(globalThis, { __synreact: { render, target, listen, loader, urls: () => knownUrls(app), headerRules: () => fixedRules(app), compiled } })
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
