import type { ComponentType } from 'react'

export type PageModule = { default: ComponentType<any> }
export type Loader = () => Promise<PageModule>

export type RouteManifest = {
  pattern: string
  page: Loader
  layouts: Loader[]
  loading?: Loader
  error?: Loader
  notFound?: Loader
}
export type AppManifest = { routes: RouteManifest[]; notFound?: Loader }
