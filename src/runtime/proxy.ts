import { pathParts } from '../routes/match.ts'
import type { AppManifest, ProxyContext, ProxyModule } from './manifest.ts'
import { notFound, NotFoundSignal, redirect, Redirect, rewrite, Rewrite } from './signals.ts'

export type Proxied = {
  // Where to take the page from.
  target: URL
  // A redirect, not-found or failure that stops the page.
  thrown?: unknown
  // To answer with, when there is a request.
  headers?: Headers
}

function cookiesOf(header: string | null) {
  const decode = (text: string) => {
    try {
      return decodeURIComponent(text)
    } catch {
      return text
    }
  }
  const pairs = header?.split(';').filter((pair) => pair.includes('=')) ?? []
  return Object.fromEntries(
    pairs.map((pair) => {
      const at = pair.indexOf('=')
      return [pair.slice(0, at).trim(), decode(pair.slice(at + 1).trim())]
    }),
  )
}

// The path as routes match it, so that no spelling of it slips past a check.
function canonical(url: URL) {
  const result = new URL(url)
  try {
    const parts = pathParts(url.pathname).map((part) => encodeURI(part).replace(/[/?#]/g, encodeURIComponent))
    result.pathname = `/${parts.join('/')}`
  } catch {
    // It matches no route, so there is nothing to slip into.
  }
  return result
}

// Marks a request that asks what `proxy.server.ts` says of its address.
export const askHeader = 'x-synjs-proxy'

type Answer = { redirect?: string; rewrite?: string; notFound?: true }

// The browser's side of `proxy.server.ts`. Without an answer, no page is shown.
async function askServer({ url }: ProxyContext) {
  // At the page's own address, so that the same cookies go and come as on a visit.
  const response = await fetch(url.pathname + url.search, { headers: { [askHeader]: '1' }, cache: 'no-store' })
  if (!response.ok) throw new Error(`The server could not check ${url.pathname}`)
  const answer: Answer = await response.json()
  if (answer.redirect !== undefined) redirect(answer.redirect)
  if (answer.rewrite !== undefined) rewrite(answer.rewrite)
  if (answer.notFound) notFound()
}

// The server's side. The browser runs `proxy.ts` itself.
export async function answerProxy(app: AppManifest, url: URL, request: Headers) {
  const { target, thrown, headers } = await runProxy({ ...app, proxy: undefined }, url, request)
  let answer: Answer
  if (thrown instanceof Redirect) answer = { redirect: thrown.href }
  else if (thrown instanceof NotFoundSignal) answer = { notFound: true }
  else if (thrown !== undefined) throw thrown
  else answer = target.href === url.href ? {} : { rewrite: target.pathname + target.search }
  return { answer, headers: headers! }
}

// `request` holds the headers of a request on the server, which `proxy.server.ts` needs.
export async function runProxy(app: AppManifest, url: URL, request?: Headers): Promise<Proxied> {
  let target = url
  const headers = request && new Headers()

  async function run<Context>(load: () => Promise<ProxyModule<Context>>, context: Omit<Context, 'url'>) {
    try {
      await (await load()).default({ ...context, url: canonical(target) } as Context)
    } catch (thrown) {
      if (!(thrown instanceof Rewrite)) throw thrown
      const next = new URL(thrown.href, target)
      if (next.origin !== url.origin) throw new Error(`rewrite() cannot go to another site: ${thrown.href}`)
      target = next
    }
  }

  try {
    if (!request) {
      if (app.remoteProxy) await run(async () => ({ default: askServer }), {})
    } else if (app.serverProxy)
      await run(app.serverProxy, { headers: request, cookies: cookiesOf(request.get('cookie')), responseHeaders: headers! })
    if (app.proxy) await run(app.proxy, {})
  } catch (thrown) {
    return { target: url, thrown, headers }
  }
  return { target, headers }
}
