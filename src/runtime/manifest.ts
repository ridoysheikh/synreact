import type { ComponentType } from 'react'
import type { Params } from '../routes/match.ts'

export type LoadContext = { params: Params; search: URLSearchParams; fetch: typeof fetch; signal: AbortSignal }
export type Meta = { title?: string; description?: string; image?: string; canonical?: string }
export type MetaContext<Data = unknown> = { data: Data; params: Params }
export type PageModule = {
  default: ComponentType<any>
  load?: (context: LoadContext) => unknown
  meta?: (context: MetaContext<any>) => Meta
  // The URLs of a dynamic route that the static build renders.
  staticParams?: () => Params[] | Promise<Params[]>
  // Leaves the page to the browser, for one that needs it to render.
  render?: 'browser'
}
export type Loader = () => Promise<PageModule>

export type ProxyContext = { url: URL }
// What `proxy.server.ts` gets as well.
export type ServerProxyContext = ProxyContext & {
  headers: Headers
  cookies: Record<string, string>
  responseHeaders: Headers
}
export type ProxyModule<Context> = { default: (context: Context) => unknown }

export type RouteManifest = {
  pattern: string
  page: Loader
  layouts: Loader[]
  loading?: Loader
  error?: Loader
  notFound?: Loader
}
// Root layouts and not-found also serve URLs that match no route.
export type AppManifest = {
  routes: RouteManifest[]
  layouts: Loader[]
  notFound?: Loader
  proxy?: () => Promise<ProxyModule<ProxyContext>>
  // In the browser: the server has a server proxy, to be asked on each navigation.
  remoteProxy?: true
  serverProxy?: () => Promise<ProxyModule<ServerProxyContext>>
}
