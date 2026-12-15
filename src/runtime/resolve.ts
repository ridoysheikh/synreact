import type { ComponentType } from 'react'
import { matchRoute, type Params } from '../routes/match.ts'
import type { Mode } from '../routes/scan.ts'
import { orBroken } from './broken.ts'
import { evaluate } from './head.ts'
import type { AppManifest, Loader, Meta, MetaContext, PageModule } from './manifest.ts'
import { NotFoundSignal } from './signals.ts'

export type Route = {
  // Of the matched route; not-found has none.
  pattern?: string
  mode?: Mode
  params: Params
  layouts: ComponentType<any>[]
  layoutModules?: PageModule[]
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
export const routeMeta = ({ layoutModules = [], page }: Route, context: MetaContext): Meta[] =>
  [...layoutModules, page].map((module) => evaluate(module?.meta, context))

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
    return { pattern: route.pattern, mode: route.mode, params, page, layouts, layoutModules, Loading, ErrorPage, NotFound }
  } catch (thrown) {
    const [layouts, ErrorPage] = await Promise.all([
      orBroken(components(route.layouts)).catch(() => []),
      orBroken(component(route.error)).catch(() => undefined),
    ])
    return { params, layouts, ErrorPage, thrown: new Error('Loading this page failed', { cause: thrown }) }
  }
}

type Loaded = { data?: unknown; layoutData?: unknown[]; thrown?: unknown }

const loadsOf = ({ layoutModules = [], page }: Route) => [...layoutModules, page].map((module) => module?.load)
export const hasLoad = (route: Route) => loadsOf(route).some(Boolean)

// The data of the page and of its layouts, loaded together, or what stopped them. The outermost failure wins.
export async function runLoad(route: Route, url: URL, context: { fetch: typeof fetch; signal: AbortSignal }): Promise<Loaded> {
  if (!route.page || !hasLoad(route)) return { thrown: route.thrown }
  const search = new URLSearchParams(url.search)
  const results = await Promise.allSettled(
    loadsOf(route).map(async (load) => load?.({ ...context, params: route.params, search })),
  )
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) return { thrown: failed.reason }
  const values = results.map((result) => (result as PromiseFulfilledResult<unknown>).value)
  const data = values.pop()
  return { data, layoutData: route.layoutModules?.some((module) => module.load) ? values : undefined }
}

export function preload(app: AppManifest, url: URL) {
  const route = find(app, url)?.route
  // Not in dev, where it would compile a page the user may never open.
  if (process.env.NODE_ENV === 'development') return
  // A failed preload is left for the navigation to report.
  if (route) void Promise.all([route.page(), components(route.layouts)]).catch(() => {})
}
