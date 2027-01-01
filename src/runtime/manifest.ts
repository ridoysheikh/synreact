import type { ComponentType } from 'react'
import type { Params } from '../routes/match.ts'
import type { Mode } from '../routes/scan.ts'

export type LoadContext = { params: Params; search: URLSearchParams; fetch: typeof fetch; signal: AbortSignal }
export type Meta = {
  // For `<html lang>`, in place of the one in synreact.config.ts.
  lang?: string
  // A template, such as '%s | Shop', applies to the titles under it. `default` shows if none is set.
  title?: string | { default?: string; template?: string }
  description?: string
  canonical?: string
  image?: string
  robots?: string | { index?: boolean; follow?: boolean }
  keywords?: string[]
  themeColor?: string
  icons?: { icon?: string; apple?: string }
  openGraph?: { type?: string; siteName?: string; locale?: string; url?: string }
  twitter?: { card?: 'summary' | 'summary_large_image'; site?: string; creator?: string }
  // Other languages of the page, by language code.
  alternates?: Record<string, string>
  jsonLd?: object | object[]
}
export type MetaContext<Data = unknown> = { data: Data; params: Params }
export type HeadersContext<Data = unknown> = { data: Data; params: Params; url: URL }
// Response headers: for a page, or for all the pages under a layout.
export type HeadersExport = Record<string, string> | ((context: HeadersContext<any>) => Record<string, string>)
export type MetaExport = Meta | ((context: MetaContext<any>) => Meta)
export type PageModule = {
  default: ComponentType<any>
  load?: (context: LoadContext) => unknown
  meta?: MetaExport
  headers?: HeadersExport
  // Seconds after which a server renews the `static` page it kept.
  revalidate?: number
  // The URLs of a dynamic route that the static build renders.
  staticParams?: () => Params[] | Promise<Params[]>
}
export type Loader = () => Promise<PageModule>

// `proxy.ts` runs on the server, before the page.
export type ProxyContext = {
  url: URL
  headers: Headers
  cookies: Record<string, string>
  responseHeaders: Headers
}
export type ProxyModule = { default: (context: ProxyContext) => unknown }

export type RouteManifest = {
  pattern: string
  page: Loader
  layouts: Loader[]
  // For each layout, what shows when it throws.
  layoutErrors?: (Loader | undefined)[]
  loading?: Loader
  error?: Loader
  notFound?: Loader
  noCache?: boolean
  mode: Mode
}
// Root layouts and not-found also serve URLs that match no route.
export type AppManifest = {
  routes: RouteManifest[]
  layouts: Loader[]
  layoutErrors?: (Loader | undefined)[]
  notFound?: Loader
  // An app opens here, when it is asked for `/`.
  entry?: string
  proxy?: () => Promise<ProxyModule>
  // Shown by a page the browser renders, until it does.
  loader?: Loader
}
