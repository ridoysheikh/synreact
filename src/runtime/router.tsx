import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, createContext, useContext,
  type AnchorHTMLAttributes, type Context, type ReactNode,
} from 'react'
import { lateId, loaderId, payloadId, type Late, type Payload } from '../render/payload.ts'
import type { Params } from '../routes/match.ts'
import { MetaSink, SinkContext } from './head.ts'
import { refreshEvent, reportError, viewEvent, type ViewInfo } from './devtools/events.ts'
import { createFetch } from './load.ts'
import { seedStores } from './store.ts'
import type { AppManifest } from './manifest.ts'
import { keepRecent } from './recent.ts'
import { earlyMeta, hasLoad, keptLayoutData, lacksData, preload, resolve, routeMeta, runLoad, type Route } from './resolve.ts'
import { isSignal, NotFoundSignal, Redirect } from './signals.ts'
import { stored, store } from './storage.ts'
import { Boundary, DefaultError, DefaultNotFound } from './states.tsx'

export type View = Route & {
  url: URL
  id: number
  data?: unknown
  layoutData?: unknown[]
  pending?: boolean
  // How long `load` took in this browser, shown by the dev tools.
  ms?: number
}
type Scroll = { y: number; hash: string }
type Navigate = { replace?: boolean }

type Place = { url: URL; params: Params }
type Actions = {
  navigate(href: string, options?: Navigate): void
  prefetch(href: string): void
  refresh(): void
}

// Apart, as the actions stay the same: what uses only them does not render at each change of the address.
const PlaceContext = createContext<Place | null>(null)
const ActionsContext = createContext<Actions | null>(null)
function useInside<T>(context: Context<T | null>) {
  const value = useContext(context)
  if (!value) throw new Error('SynReact hooks only work inside a SynReact page or layout')
  return value
}
const usePlace = () => useInside(PlaceContext)

// Code that sets the address itself, as `history.replaceState(null, '', '?room=2')`, moves the hooks too, but runs
// no `load`. The router's own changes use `moveHistory`, which says nothing.
const addressEvent = 'synreact:address'
type Patched = History['pushState'] & { original?: History['pushState'] }
// Read again if this file is loaded twice (the dev server does), when the functions are already ours.
const moveHistory =
  typeof history === 'undefined'
    ? undefined
    : {
        pushState: (history.pushState as Patched).original ?? history.pushState,
        replaceState: (history.replaceState as Patched).original ?? history.replaceState,
      }
if (moveHistory && !(history.pushState as Patched).original) {
  for (const kind of ['pushState', 'replaceState'] as const) {
    const patched = function (this: History, ...args: Parameters<History[typeof kind]>) {
      moveHistory[kind].apply(this, args)
      dispatchEvent(new CustomEvent(addressEvent, { detail: kind }))
    }
    history[kind] = Object.assign(patched, { original: moveHistory[kind] })
  }
}

const newKey = () => Math.random().toString(36).slice(2)
const samePage = (a: URL, b: URL) => a.pathname === b.pathname && a.search === b.search
const apiFetch = createFetch(process.env.SYNREACT_API_BASE)
const reloadMark = 'synreact:reloaded'
const scrollMark = 'synreact:scroll'
const maxRedirects = 10
// More than a browser keeps history entries.
const scrollKept = 100

// After a new deploy an open tab asks for code that is gone. Reload once to get the new build.
function reloadOnce(url: URL) {
  // Without the mark it could reload for ever.
  if (stored(reloadMark) === url.href || !store(reloadMark, url.href)) return false
  location.reload()
  return true
}

// Scroll positions by history entry, kept for a reload.
function readPositions() {
  try {
    return new Map<string, number>(JSON.parse(stored(scrollMark) ?? '[]'))
  } catch {
    return new Map<string, number>()
  }
}

function anchorFor(hash: string) {
  const id = hash.slice(1)
  try {
    return document.getElementById(decodeURIComponent(id))
  } catch {
    return document.getElementById(id)
  }
}

// `initial` is the page as the server renders it, and as the browser hydrates it.
// The server passes its `sink`, to read what the page's components say.
export function Router({ app, initial, sink }: { app: AppManifest; initial?: View; sink?: MetaSink }) {
  const [meta] = useState(() => {
    const own = sink ?? new MetaSink()
    if (initial?.pending) own.base = earlyMeta(initial)
    return own
  })
  const browser = typeof window !== 'undefined'
  // The address moves without the view when code sets it.
  const [shown, setShown] = useState<{ view: View; url: URL } | null>(initial ? { view: initial, url: initial.url } : null)
  const view = shown?.view
  const url = shown?.url
  const setView = useCallback((view: View) => setShown({ view, url: view.url }), [])
  const current = useRef(browser ? new URL(location.href) : initial!.url)
  const appRef = useRef(app)
  appRef.current = app
  const request = useRef<AbortController>(null)
  const [restored] = useState(() => {
    if (!browser) return { positions: new Map<string, number>(), key: '', at: undefined }
    const positions = readPositions()
    const key: string = history.state?.key ?? newKey()
    const y = positions.get(key)
    const at: Scroll | undefined =
      y !== undefined ? { y, hash: '' } : location.hash ? { y: 0, hash: location.hash } : undefined
    return { positions, key, at }
  })
  const positions = useRef(restored.positions)
  const entry = useRef(restored.key)
  // The server's page needs no load, unless it was made for another URL than the browser's.
  const [hydrated] = useState(() => (initial && browser && samePage(initial.url, current.current) ? app : undefined))
  const scroll = useRef<Scroll>((initial && restored.at) || null)
  // Kept until the page shows, as a new manifest can restart the navigation.
  const wanted = useRef(hydrated ? undefined : restored.at)
  const renders = useRef(0)
  const redirects = useRef(0)
  // The last view that was not pending, whose layouts a pending one can borrow data from.
  const settled = useRef<View | null>(initial ?? null)

  const show = useCallback(async (url: URL, position?: Scroll) => {
    request.current?.abort()
    const controller = (request.current = new AbortController())
    const { signal } = controller
    current.current = url
    wanted.current = position
    const id = ++renders.current
    const route = await resolve(appRef.current, url)
    if (signal.aborted) return
    const chunkFailed = !route.page && !route.NotFound && route.thrown instanceof Error
    if (chunkFailed && reloadOnce(url)) return
    if (route.page && stored(reloadMark) === url.href) store(reloadMark, null)

    if (hasLoad(route) && route.Loading)
      setView({ ...route, url, id, pending: true, layoutData: keptLayoutData(settled.current, route) })
    const began = performance.now()
    let { data, layoutData, thrown } = await runLoad(route, url, { fetch: apiFetch, signal })
    const ms = hasLoad(route) ? performance.now() - began : undefined
    if (signal.aborted) return
    if (thrown instanceof Redirect) {
      if (++redirects.current <= maxRedirects) return navigateRef.current(thrown.href, { replace: true })
      thrown = new Error('Too many redirects')
    }
    redirects.current = 0
    scroll.current = position ?? null
    wanted.current = undefined
    setView((settled.current = { ...route, url, id, data, layoutData, thrown, ms }))
  }, [])

  const navigate = useCallback(
    (href: string, { replace }: Navigate = {}) => {
      const url = new URL(href, location.href)
      // Where to go often comes from the address, which anyone can write.
      if (url.protocol === 'javascript:') return console.error(`Blocked a javascript: address: ${href}`)
      if (url.origin !== location.origin) return void location[replace ? 'replace' : 'assign'](url)
      keepRecent(positions.current, entry.current, scrollY, scrollKept)
      if (!replace) entry.current = newKey()
      moveHistory![replace ? 'replaceState' : 'pushState'].call(history, { key: entry.current }, '', url)
      void show(url, { y: 0, hash: url.hash })
    },
    [show],
  )
  const navigateRef = useRef(navigate)
  navigateRef.current = navigate
  const redirect = useCallback((href: string) => navigate(href, { replace: true }), [navigate])

  useEffect(() => {
    history.scrollRestoration = 'manual'
    moveHistory!.replaceState.call(history, { key: entry.current }, '')
    const onPop = (event: PopStateEvent) => {
      const url = new URL(location.href)
      keepRecent(positions.current, entry.current, scrollY, scrollKept)
      entry.current = event.state?.key ?? newKey()
      const y = positions.current.get(entry.current)
      if (!samePage(url, current.current)) return void show(url, { y: y ?? 0, hash: '' })
      // A hash change: the browser has already scrolled to a new anchor.
      if (!event.state) moveHistory!.replaceState.call(history, { key: entry.current }, '')
      else if (y !== undefined) scrollTo(0, y)
    }
    const onLeave = () => {
      keepRecent(positions.current, entry.current, scrollY, scrollKept)
      store(scrollMark, JSON.stringify([...positions.current]))
    }
    const onAddress = (event: Event) => {
      const url = new URL(location.href)
      const moved = url.href !== current.current.href
      if ((event as CustomEvent<string>).detail === 'pushState') {
        keepRecent(positions.current, entry.current, scrollY, scrollKept)
        entry.current = newKey()
      }
      current.current = url
      // The entry keeps its key beside the caller's state, or its scroll position is lost.
      const own = history.state ?? {}
      if (typeof own === 'object') moveHistory!.replaceState.call(history, { ...own, key: entry.current }, '')
      if (moved) setShown((shown) => shown && { ...shown, url })
    }
    addEventListener('popstate', onPop)
    addEventListener('pagehide', onLeave)
    addEventListener(addressEvent, onAddress)
    return () => {
      removeEventListener('popstate', onPop)
      removeEventListener('pagehide', onLeave)
      removeEventListener(addressEvent, onAddress)
    }
  }, [show])

  // Also runs when the dev server changes the routes.
  useEffect(() => {
    if (app !== hydrated) void show(current.current, wanted.current)
  }, [app, hydrated, show])

  // The server sent the page before its data.
  useEffect(() => {
    if (!initial?.pending || !hydrated) return
    const { current: id } = renders
    void readLate().then((late) => {
      // The visitor has moved on.
      if (renders.current !== id) return
      if (!late || late.failed) return void show(current.current)
      if (late.stores) seedStores(late.stores)
      if (late.redirect !== undefined) return navigateRef.current(late.redirect, { replace: true })
      const { data, layoutData } = late
      const view: View = { ...initial, pending: false, data, layoutData, thrown: late.notFound ? new NotFoundSignal() : undefined }
      settled.current = view
      setShown((shown) => ({ view, url: shown?.url ?? view.url }))
    })
  }, [initial, hydrated, show])

  // Dev only: the dev tools show the page on screen and what its `load` threw, and can run it again.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development' || !view || !url) return
    const { pattern, mode, params, pending = false, ms, thrown } = view
    const info: ViewInfo = {
      url: url.href, pattern, mode, params, pending, ms,
      error: thrown === undefined || isSignal(thrown) ? undefined : thrown instanceof Error ? thrown.message : String(thrown),
    }
    dispatchEvent(new CustomEvent(viewEvent, { detail: info }))
  }, [view, url])
  const thrown = view?.thrown
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development' || thrown === undefined || isSignal(thrown)) return
    reportError({ error: thrown, fatal: !view?.ErrorPage, logged: false })
  }, [thrown])
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return
    const again = () => void show(current.current)
    addEventListener(refreshEvent, again)
    return () => removeEventListener(refreshEvent, again)
  }, [show])

  useEffect(() => {
    if (!view || view.pending) return
    meta.base = view.thrown === undefined ? routeMeta(view, { data: view.data, params: view.params }) : []
    meta.flush()
  }, [view, meta])

  // The first page is here, so the loader has done its work.
  useLayoutEffect(() => {
    if (view) document.getElementById(loaderId)?.remove()
  }, [view])

  useLayoutEffect(() => {
    const target = scroll.current
    // A page that is still loading may be too short.
    if (!view || view.pending || !target) return
    scroll.current = null
    const anchor = target.hash && anchorFor(target.hash)
    if (anchor) anchor.scrollIntoView()
    else scrollTo(0, target.y)
  }, [view])

  const actions = useMemo<Actions>(
    () => ({
      navigate,
      refresh: () => void show(current.current),
      prefetch: (href) => {
        const url = new URL(href, location.href)
        if (url.origin === location.origin) preload(appRef.current, url)
      },
    }),
    [navigate, show],
  )
  const place = useMemo(() => view && url && { url, params: view.params }, [view, url])
  const drawn = useMemo(() => view && draw(view, { retry: actions.refresh, redirect }), [view, actions, redirect])

  if (!place) return null
  return (
    <ActionsContext value={actions}>
      <PlaceContext value={place}>
        <SinkContext value={meta}>{drawn}</SinkContext>
      </PlaceContext>
    </ActionsContext>
  )
}

// The page of a view inside its layouts.
function draw(view: View, does: { retry(): void; redirect(href: string): void }) {
  const { page, Loading, ErrorPage = DefaultError, NotFound = DefaultNotFound } = view
  const handlers = { view: view.id, NotFound, ...does }
  const content =
    view.pending ? (
      Loading && <Loading />
    ) : (
      // A new navigation gets a fresh boundary, so an old error does not stick.
      <Boundary
        key={`${view.url.pathname} ${view.thrown ? view.id : ''}`}
        {...handlers}
        thrown={view.thrown}
        ErrorPage={ErrorPage}
      >
        {page && <page.default params={view.params} data={view.data} />}
      </Boundary>
    )
  const partial = view.pending || view.thrown !== undefined
  return view.layouts.reduceRight<ReactNode>(
    (child, Layout, depth) =>
      partial && lacksData(view, view.layoutData, depth) ? (
        child
      ) : (
        // Around each layout too, as the one above cannot catch what a layout itself throws.
        <Boundary key={depth} {...handlers} ErrorPage={view.LayoutErrors?.[depth] ?? DefaultError}>
          <Layout data={view.layoutData?.[depth]}>{child}</Layout>
        </Boundary>
      ),
    content,
  )
}

// The server's page with its code loaded, if it rendered one.
export async function serverView(app: AppManifest): Promise<View | undefined> {
  const written = document.getElementById(payloadId)?.textContent
  if (!written) return
  const { path, search, data, layoutData, stores, notFound, rewrite, pending } = JSON.parse(written) as Payload
  if (stores) seedStores(stores)
  const url = new URL(location.origin + path + search)
  const target = rewrite ? new URL(rewrite, url) : url
  const route = await resolve(app, target)
  // Its code did not load: rendering afresh reports that, or reloads.
  if (!route.page && !notFound) return
  const thrown = notFound ? new NotFoundSignal() : undefined
  return { ...route, url, data, layoutData, thrown, pending, id: 0 }
}

// The end of a page that was sent before its data, or nothing if the connection broke.
async function readLate(): Promise<Late | undefined> {
  if (document.readyState === 'loading') await new Promise((done) => document.addEventListener('DOMContentLoaded', done, { once: true }))
  try {
    return JSON.parse(document.getElementById(lateId)!.textContent)
  } catch {
    return undefined
  }
}

export type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string
  replace?: boolean
  prefetch?: boolean
}

export function Link({ href, replace, prefetch = true, onClick, onPointerEnter, onFocus, ...rest }: LinkProps) {
  const router = useInside(ActionsContext)
  const preload = () => prefetch && router.prefetch(href)
  return (
    <a
      {...rest}
      href={href}
      onPointerEnter={(event) => (onPointerEnter?.(event), preload())}
      onFocus={(event) => (onFocus?.(event), preload())}
      onClick={(event) => {
        onClick?.(event)
        const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
        if (event.defaultPrevented || event.button !== 0 || modified) return
        if ((rest.target && rest.target !== '_self') || rest.download !== undefined) return
        const url = new URL(href, location.href)
        if (url.origin !== location.origin || (url.hash && samePage(url, new URL(location.href)))) return
        event.preventDefault()
        router.navigate(url.href, { replace })
      }}
    />
  )
}

export function useRouter() {
  const { navigate, refresh } = useInside(ActionsContext)
  return useMemo(
    () => ({
      push: (href: string) => navigate(href),
      replace: (href: string) => navigate(href, { replace: true }),
      back: () => history.back(),
      refresh,
    }),
    [navigate, refresh],
  )
}

export const usePathname = () => usePlace().url.pathname
export const useParams = <T extends Params = Params>() => usePlace().params as T

export function useSearchParams() {
  const { search } = usePlace().url
  return useMemo(() => new URLSearchParams(search), [search])
}

export function useMounted() {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  return mounted
}

export function ClientOnly({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  return useMounted() ? children : fallback
}
