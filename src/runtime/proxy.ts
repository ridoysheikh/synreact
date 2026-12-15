import { pathParts } from '../routes/match.ts'
import type { AppManifest } from './manifest.ts'
import { Rewrite } from './signals.ts'

export type Proxied = {
  // Where to take the page from.
  target: URL
  // A redirect, not-found or failure that stops the page.
  thrown?: unknown
  // To answer with.
  headers: Headers
}

export function cookiesOf(header: string | null) {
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
    if (!(thrown instanceof Rewrite)) return { target: url, thrown, headers }
    const next = new URL(thrown.href, url)
    if (next.origin !== url.origin)
      return { target: url, thrown: new Error(`rewrite() cannot go to another site: ${thrown.href}`), headers }
    return { target: next, headers }
  }
  return { target: url, headers }
}
