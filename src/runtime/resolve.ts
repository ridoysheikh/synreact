import type { ComponentType } from 'react'
import { matchRoute, type Params } from '../routes/match.ts'
import type { Mode } from '../routes/scan.ts'
import { orBroken } from './broken.ts'
import { evaluate } from './head.ts'
import type { AppManifest, Loader, Meta, MetaContext, MetaExport, PageModule } from './manifest.ts'
import { NotFoundSignal } from './signals.ts'

export type Route = {
  // Of the matched route; not-found has none.
  pattern?: string
  mode?: Mode
  params: Params
  layouts: ComponentType<any>[]
  layoutMeta?: (MetaExport | undefined)[]
  page?: PageModule
  Loading?: ComponentType
  ErrorPage?: ComponentType<any>
  NotFound?: ComponentType
  thrown?: unknown
}

function find(app: AppManifest, url: URL) {
  const match = matchRoute(app.routes.map((r) => r.pattern), url.pathname)
  return match && { route: app.routes[match.index]!, params: match.params }
}

const component = async (load?: Loader) => (await load?.())?.default
const components = (loaders: Loader[]) => Promise.all(loaders.map(component)) as Promise<ComponentType<any>[]>
const modules = (loaders: Loader[]) => Promise.all(loaders.map((load) => load()))

// What the layouts and the page say, root first.
export const routeMeta = ({ layoutMeta = [], page }: Route, context: MetaContext): Meta[] =>
  [...layoutMeta, page?.meta].map((source) => evaluate(source, context))

// The code for a URL. A failed download is kept in `thrown`.
export async function resolve(app: AppManifest, url: URL): Promise<Route> {
  const found = find(app, url)
  if (!found) {
    const [layouts, NotFound] = await Promise.all([components(app.layouts), component(app.notFound)])
    return { params: {}, layouts, NotFound, thrown: new NotFoundSignal() }
  }
  const { route, params } = found
  try {
    const [page, layoutModules, Loading, ErrorPage, NotFound] = await orBroken(
      Promise.all([
        route.page(),
        modules(route.layouts),
        component(route.loading),
        component(route.error),
        component(route.notFound),
      ]),
    )
    const layouts = layoutModules.map((module) => module.default)
    return { pattern: route.pattern, mode: route.mode, params, page, layouts, layoutMeta: layoutModules.map((m) => m.meta), Loading, ErrorPage, NotFound }
  } catch (thrown) {
    const [layouts, ErrorPage] = await Promise.all([
      orBroken(components(route.layouts)).catch(() => []),
      orBroken(component(route.error)).catch(() => undefined),
    ])
    return { params, layouts, ErrorPage, thrown: new Error('Loading this page failed', { cause: thrown }) }
  }
}

type Loaded = { data?: unknown; thrown?: unknown }

// The page's data, or what stopped it from having any.
export async function runLoad(route: Route, url: URL, context: { fetch: typeof fetch; signal: AbortSignal }): Promise<Loaded> {
  if (!route.page?.load) return { thrown: route.thrown }
  try {
    const search = new URLSearchParams(url.search)
    return { data: await route.page.load({ ...context, params: route.params, search }) }
  } catch (thrown) {
    return { thrown }
  }
}

export function preload(app: AppManifest, url: URL) {
  const route = find(app, url)?.route
  // Not in dev, where it would compile a page the user may never open.
  if (process.env.NODE_ENV === 'development') return
  // A failed preload is left for the navigation to report.
  if (route) void Promise.all([route.page(), components(route.layouts)]).catch(() => {})
}
