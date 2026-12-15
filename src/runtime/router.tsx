import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, createContext, useContext,
  type AnchorHTMLAttributes, type ComponentType, type ReactNode,
} from 'react'
import { createRoot } from 'react-dom/client'
import { matchRoute, type Params } from '../routes/match.ts'
import type { AppManifest } from './manifest.ts'

type View = { url: URL; params: Params; layouts: ComponentType<any>[]; Page: ComponentType<any> }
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

const NotFound = () => <h1>Not found</h1>
const newKey = () => Math.random().toString(36).slice(2)
const samePage = (a: URL, b: URL) => a.pathname === b.pathname && a.search === b.search

function find(app: AppManifest, url: URL) {
  const match = matchRoute(app.routes.map((r) => r.pattern), url.pathname)
  return match && { route: app.routes[match.index]!, params: match.params }
}

async function load(app: AppManifest, url: URL): Promise<View> {
  const found = find(app, url)
  if (!found) return { url, params: {}, layouts: [], Page: NotFound }
  const { route, params } = found
  const [page, ...layouts] = await Promise.all([route.page(), ...route.layouts.map((l) => l())])
  return { url, params, layouts: layouts.map((l) => l!.default), Page: page!.default }
}

function Router({ app }: { app: AppManifest }) {
  const [view, setView] = useState<View | null>(null)
  const current = useRef(new URL(location.href))
  const appRef = useRef(app)
  appRef.current = app
  const request = useRef<AbortController>(null)
  const positions = useRef(new Map<string, number>())
  const entry = useRef<string>(history.state?.key ?? newKey())
  const scroll = useRef<Scroll>(null)

  const show = useCallback(async (url: URL, position?: Scroll) => {
    request.current?.abort()
    const controller = (request.current = new AbortController())
    current.current = url
    const next = await load(appRef.current, url)
    if (controller.signal.aborted) return
    scroll.current = position ?? null
    setView(next)
  }, [])

  const navigate = useCallback(
    (href: string, { replace }: Navigate = {}) => {
      const url = new URL(href, location.href)
      if (url.origin !== location.origin) return location.assign(url)
      positions.current.set(entry.current, scrollY)
      if (!replace) entry.current = newKey()
      history[replace ? 'replaceState' : 'pushState']({ key: entry.current }, '', url)
      void show(url, { y: 0, hash: url.hash })
    },
    [show],
  )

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
    addEventListener('popstate', onPop)
    void show(current.current)
    return () => removeEventListener('popstate', onPop)
  }, [show])

  useLayoutEffect(() => {
    const target = scroll.current
    if (!view || !target) return
    scroll.current = null
    const anchor = target.hash && document.getElementById(target.hash.slice(1))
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
          const found = url.origin === location.origin && find(appRef.current, url)
          // A failed preload is left for the navigation to report.
          if (found) void Promise.all([found.route.page(), ...found.route.layouts.map((l) => l())]).catch(() => {})
        },
      },
    [view, navigate, show],
  )

  if (!view || !state) return null
  return (
    <Context value={state}>
      {view.layouts.reduceRight<ReactNode>(
        (child, Layout, depth) => <Layout key={depth}>{child}</Layout>,
        <view.Page key={view.url.pathname} params={view.params} />,
      )}
    </Context>
  )
}

export function start(app: AppManifest) {
  createRoot(document.getElementById('root')!).render(<Router app={app} />)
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
