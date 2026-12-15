import type { ComponentType } from 'react'
import type { Params } from '../routes/match.ts'

export type LoadContext = { params: Params; search: URLSearchParams; fetch: typeof fetch; signal: AbortSignal }
export type PageModule = { default: ComponentType<any>; load?: (context: LoadContext) => unknown }
export type Loader = () => Promise<PageModule>

export type RouteManifest = {
  pattern: string
  page: Loader
  layouts: Loader[]
  loading?: Loader
  error?: Loader
  notFound?: Loader
}
// Root layouts and not-found also serve URLs that match no route.
export type AppManifest = { routes: RouteManifest[]; layouts: Loader[]; notFound?: Loader }
