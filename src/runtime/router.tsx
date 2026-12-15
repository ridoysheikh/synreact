import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, createContext, useContext,
  type AnchorHTMLAttributes, type ReactNode,
} from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Params } from '../routes/match.ts'
import { applyHead, metaOf } from './head.ts'
import { createFetch } from './load.ts'
import type { AppManifest } from './manifest.ts'
import { preload, resolve, runLoad, type Route } from './resolve.ts'
import { Redirect } from './signals.ts'
import { stored, store } from './storage.ts'
import { Boundary, DefaultError, DefaultNotFound } from './states.tsx'

type View = Route & { url: URL; id: number; data?: unknown; pending?: boolean }
type Scroll = { y: number; hash: string }
type Navigate = { replace?: boolean }

type RouterState = {
  url: URL
  params: Params
  navigate(href: string, options?: Navigate): void
  prefetch(href: string): void
  refresh(): void
}

const Context = createContext<RouterState | null>(null)
const useRouterState = () => {
  const state = useContext(Context)
  if (!state) throw new Error('SynJS hooks only work inside a SynJS page or layout')
  return state
}

const newKey = () => Math.random().toString(36).slice(2)
const samePage = (a: URL, b: URL) => a.pathname === b.pathname && a.search === b.search
const apiFetch = createFetch(process.env.SYNJS_API_BASE)
const reloadMark = 'synjs:reloaded'
const scrollMark = 'synjs:scroll'
const maxRedirects = 10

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

function Router({ app }: { app: AppManifest }) {
  const [view, setView] = useState<View | null>(null)
  const current = useRef(new URL(location.href))
  const appRef = useRef(app)
  appRef.current = app
  const request = useRef<AbortController>(null)
  const [restored] = useState(() => {
    const positions = readPositions()
    const key: string = history.state?.key ?? newKey()
    const y = positions.get(key)
    const at: Scroll | undefined =
      y !== undefined ? { y, hash: '' } : location.hash ? { y: 0, hash: location.hash } : undefined
    return { positions, key, at }
  })
  const positions = useRef(restored.positions)
  const entry = useRef(restored.key)
  const scroll = useRef<Scroll>(null)
  // Kept until the page shows, as a new manifest can restart the navigation.
  const wanted = useRef(restored.at)
  const renders = useRef(0)
  const redirects = useRef(0)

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

    if (route.page?.load && route.Loading) setView({ ...route, url, id, pending: true })
    let { data, thrown } = await runLoad(route, url, { fetch: apiFetch, signal })
    if (signal.aborted) return
    if (thrown instanceof Redirect) {
      if (++redirects.current <= maxRedirects) return navigateRef.current(thrown.href, { replace: true })
      thrown = new Error('Too many redirects')
    }
    redirects.current = 0
    scroll.current = position ?? null
    wanted.current = undefined
    setView({ ...route, url, id, data, thrown })
  }, [])

  const navigate = useCallback(
    (href: string, { replace }: Navigate = {}) => {
      const url = new URL(href, location.href)
      if (url.origin !== location.origin) return void location[replace ? 'replace' : 'assign'](url)
      positions.current.set(entry.current, scrollY)
      if (!replace) entry.current = newKey()
      history[replace ? 'replaceState' : 'pushState']({ key: entry.current }, '', url)
      void show(url, { y: 0, hash: url.hash })
    },
    [show],
  )
  const navigateRef = useRef(navigate)
  navigateRef.current = navigate
  const redirect = useCallback((href: string) => navigate(href, { replace: true }), [navigate])

  useEffect(() => {
    history.scrollRestoration = 'manual'
    history.replaceState({ key: entry.current }, '')
    const onPop = (event: PopStateEvent) => {
      const url = new URL(location.href)
      positions.current.set(entry.current, scrollY)
      entry.current = event.state?.key ?? newKey()
      const y = positions.current.get(entry.current)
      if (!samePage(url, current.current)) return void show(url, { y: y ?? 0, hash: '' })
      // A hash change: the browser has already scrolled to a new anchor.
      if (!event.state) history.replaceState({ key: entry.current }, '')
      else if (y !== undefined) scrollTo(0, y)
    }
    const onLeave = () => {
      positions.current.set(entry.current, scrollY)
      store(scrollMark, JSON.stringify([...positions.current].slice(-50)))
    }
    addEventListener('popstate', onPop)
    addEventListener('pagehide', onLeave)
    return () => {
      removeEventListener('popstate', onPop)
      removeEventListener('pagehide', onLeave)
    }
  }, [show])

  // Also runs when the dev server changes the routes.
  useEffect(() => void show(current.current, wanted.current), [app, show])

  useEffect(() => {
    if (!view || view.pending) return
    applyHead(view.thrown === undefined ? metaOf(view.page, { data: view.data, params: view.params }) : {})
  }, [view])

  useLayoutEffect(() => {
    const target = scroll.current
    if (!view || !target) return
    scroll.current = null
    const anchor = target.hash && anchorFor(target.hash)
    if (anchor) anchor.scrollIntoView()
    else scrollTo(0, target.y)
  }, [view])

  const state = useMemo<RouterState | null>(
    () =>
      view && {
        url: view.url,
        params: view.params,
        navigate,
        refresh: () => void show(current.current),
        prefetch: (href) => {
          const url = new URL(href, location.href)
          if (url.origin === location.origin) preload(appRef.current, url)
        },
      },
    [view, navigate, show],
  )

  if (!view || !state) return null
  const { page, Loading, ErrorPage = DefaultError, NotFound = DefaultNotFound } = view
  const content =
    view.pending && Loading ? (
      <Loading />
    ) : (
      // A new navigation gets a fresh boundary, so an old error does not stick.
      <Boundary
        key={`${view.url.pathname} ${view.thrown ? view.id : ''}`}
        thrown={view.thrown}
        view={view.id}
        ErrorPage={ErrorPage}
        NotFound={NotFound}
        retry={state.refresh}
        redirect={redirect}
      >
        {page && <page.default params={view.params} data={view.data} />}
      </Boundary>
    )
  return (
    <Context value={state}>
      {view.layouts.reduceRight<ReactNode>((child, Layout, depth) => <Layout key={depth}>{child}</Layout>, content)}
    </Context>
  )
}

export function start(app: AppManifest) {
  // The dev server runs the entry again when routes change.
  const page = window as { synjsRoot?: Root }
  page.synjsRoot ??= createRoot(document.getElementById('root')!)
  page.synjsRoot.render(<Router app={app} />)
}

export type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string
  replace?: boolean
  prefetch?: boolean
}

export function Link({ href, replace, prefetch = true, onClick, onPointerEnter, onFocus, ...rest }: LinkProps) {
  const router = useRouterState()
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
        if (url.origin !== location.origin || (url.hash && samePage(url, router.url))) return
        event.preventDefault()
        router.navigate(url.href, { replace })
      }}
    />
  )
}

export function useRouter() {
  const { navigate, refresh } = useRouterState()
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

export const usePathname = () => useRouterState().url.pathname
export const useParams = <T extends Params = Params>() => useRouterState().params as T

export function useSearchParams() {
  const { search } = useRouterState().url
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
