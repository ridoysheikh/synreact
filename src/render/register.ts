import { createFetch } from '../runtime/load.ts'
import type { Params } from '../routes/match.ts'
import type { AppManifest } from '../runtime/manifest.ts'
import { serve } from '../serve.ts'
import { renderPage } from './page.tsx'

// The server bundle cannot export, so it registers on the global.
export function register(app: AppManifest, compiled: string[] = []) {
  const fetch = createFetch(process.env.SYNJS_API_BASE)
  const render = (url: URL, signal: AbortSignal) => renderPage(app, url, { fetch, signal })
  const listen = (dir: string) => serve(dir, render)
  Object.assign(globalThis, { __synjs: { render, listen, urls: () => knownUrls(app), compiled } })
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
