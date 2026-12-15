import type { Params } from '../routes/match.ts'
import type { AppManifest } from '../runtime/manifest.ts'
import { builtSettings } from '../images/url.ts'
import { answerProxy, runProxy } from '../runtime/proxy.ts'
import { serve } from '../serve.ts'
import { renderPage } from './page.tsx'

// The server bundle cannot export, so it registers on the global.
export function register(app: AppManifest, compiled: string[] = []) {
  const apiBase = process.env.SYNJS_API_BASE
  const render = (url: URL, signal: AbortSignal, headers?: Headers) => renderPage(app, url, { apiBase, signal, headers })
  // Dev asks, so as to build the page a rewrite leads to.
  const target = async (url: URL, headers: Headers) => (await runProxy(app, url, headers)).target
  const answer = (url: URL, headers: Headers) => answerProxy(app, url, headers)
  const listen = (dir: string) => serve(dir, render, { answer, images: builtSettings() })
  Object.assign(globalThis, { __synjs: { render, target, answer, listen, urls: () => knownUrls(app), compiled } })
}

// The URLs the static build can render: fixed routes, and those `staticParams` names.
async function knownUrls(app: AppManifest) {
  const urls: { pattern: string; params: Params }[] = []
  for (const { pattern, page } of app.routes) {
    try {
      const { render, staticParams } = await page()
      if (render === 'browser') continue
      const all = pattern.includes('[') ? await staticParams?.() : [{}]
      urls.push(...(all ?? []).map((params) => ({ pattern, params })))
    } catch (error) {
      throw new Error(`${pattern}: ${(error as Error).message}`, { cause: error })
    }
  }
  return urls
}
