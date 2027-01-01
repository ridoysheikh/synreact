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
  noCache?: boolean
  params: Params
  layouts: ComponentType<any>[]
  layoutModules?: PageModule[]
  LayoutErrors?: (ComponentType<any> | undefined)[]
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
const components = (loaders: (Loader | undefined)[] = []) => Promise.all(loaders.map(component))
const modules = (loaders: Loader[]) => Promise.all(loaders.map((load) => load()))

// What the layouts and the page say, root first.
export const routeMeta = ({ layoutModules = [], page }: Route, context: MetaContext): Meta[] =>
  [...layoutModules, page].map((module) => evaluate(module?.meta, context))

// What they say before there is any data.
export const earlyMeta = ({ layoutModules = [], page }: Route): Meta[] =>
  [...layoutModules, page].map((module) => (typeof module?.meta === 'function' ? {} : (module?.meta ?? {})))

// The code for a URL. A failed download is kept in `thrown`.
export async function resolve(app: AppManifest, url: URL): Promise<Route> {
  const found = find(app, url)
  if (!found) {
    const [layoutModules, LayoutErrors, NotFound] = await Promise.all([modules(app.layouts), components(app.layoutErrors), component(app.notFound)])
    return { params: {}, layouts: layoutModules.map((module) => module.default), layoutModules, LayoutErrors, NotFound, thrown: new NotFoundSignal() }
  }
  const { route, params } = found
  try {
    const [page, layoutModules, LayoutErrors, Loading, ErrorPage, NotFound] = await orBroken(
      Promise.all([
        route.page(),
        modules(route.layouts),
        components(route.layoutErrors),
        component(route.loading),
        component(route.error),
        component(route.notFound),
      ]),
    )
    const layouts = layoutModules.map((module) => module.default)
    return { pattern: route.pattern, mode: route.mode, noCache: route.noCache, params, page, layouts, layoutModules, LayoutErrors, Loading, ErrorPage, NotFound }
  } catch (thrown) {
    const [layoutModules, LayoutErrors, ErrorPage] = await Promise.all([
      orBroken(modules(route.layouts)).catch(() => []),
      orBroken(components(route.layoutErrors)).catch(() => []),
      orBroken(component(route.error)).catch(() => undefined),
    ])
    const layouts = layoutModules.map((module) => module.default)
    return { params, layouts, layoutModules, LayoutErrors, ErrorPage, thrown: new Error('Loading this page failed', { cause: thrown }) }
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
  const values = results.map((result) => (result.status === 'fulfilled' ? result.value : undefined))
  if (failed) {
    // The layouts that did load keep their data, so that they can still be drawn around the error.
    const outer = values.slice(0, -1)
    return { thrown: failed.reason, ...(outer.some((value) => value !== undefined) && { layoutData: outer }) }
  }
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

// The data of the layouts that a view shares with the one on screen, for a view that has none of its own yet.
export function keptLayoutData(shown: { layouts: unknown[]; layoutData?: unknown[] } | null, route: Route) {
  if (!shown?.layoutData) return undefined
  return route.layouts.map((layout, depth) => (shown.layouts[depth] === layout ? shown.layoutData![depth] : undefined))
}

// A layout whose `load` has not given it data cannot be drawn, in a view that is pending or has failed.
export const lacksData = ({ layoutModules }: Route, layoutData: unknown[] | undefined, depth: number) =>
  Boolean(layoutModules?.[depth]?.load) && layoutData?.[depth] == null
