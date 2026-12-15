import { createFetch } from '../runtime/load.ts'
import type { AppManifest } from '../runtime/manifest.ts'
import { serve } from '../serve.ts'
import { renderPage } from './page.tsx'

// The server bundle cannot export, so it registers on the global.
export function register(app: AppManifest) {
  const fetch = createFetch(process.env.SYNJS_API_BASE)
  const render = (url: URL, signal: AbortSignal) => renderPage(app, url, { fetch, signal })
  Object.assign(globalThis, { __synjs: { render, listen: (dir: string) => serve(dir, render) } })
}
