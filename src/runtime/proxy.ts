import { pathParts } from '../routes/match.ts'
import { cookiesOf } from './cookies.ts'
import type { AppManifest } from './manifest.ts'
import { NotFoundSignal, Redirect, Rewrite } from './signals.ts'

export type Proxied = {
  // Where to take the page from.
  target: URL
  // What stops the page. As data, since dev may render with a later bundle than ran the proxy, and each has its own signals.
  stopped?: { redirect: string } | { notFound: true } | { error: unknown }
  // To answer with.
  headers: Headers
}

export function signalOf(stopped: NonNullable<Proxied['stopped']>) {
  if ('redirect' in stopped) return new Redirect(stopped.redirect)
  return 'notFound' in stopped ? new NotFoundSignal() : stopped.error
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

// Runs `proxy.ts` for a request. Only a server has one: the browser moves between pages by itself.
export async function runProxy(app: AppManifest, url: URL, request: Headers): Promise<Proxied> {
  const headers = new Headers()
  try {
    await (await app.proxy?.())?.default({
      url: canonical(url),
      headers: request,
      cookies: cookiesOf(request.get('cookie')),
      responseHeaders: headers,
    })
  } catch (thrown) {
    if (thrown instanceof Redirect) return { target: url, stopped: { redirect: thrown.href }, headers }
    if (thrown instanceof NotFoundSignal) return { target: url, stopped: { notFound: true }, headers }
    if (!(thrown instanceof Rewrite)) return { target: url, stopped: { error: thrown }, headers }
    const next = new URL(thrown.href, url)
    if (next.origin !== url.origin)
      return { target: url, stopped: { error: new Error(`rewrite() cannot go to another site: ${thrown.href}`) }, headers }
    return { target: next, headers }
  }
  return { target: url, headers }
}
