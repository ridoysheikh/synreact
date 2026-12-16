import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { cookies, type CookieOptions } from './cookies.ts'

// For same-tab changes, which the `storage` event does not report.
const changed = 'synreact:changed'
const listen = (events: string[]) => (notify: () => void) => {
  for (const event of events) addEventListener(event, notify)
  return () => events.forEach((event) => removeEventListener(event, notify))
}

type Area = 'localStorage' | 'sessionStorage'

// Browsers that block site data throw on any use of storage.
function read(area: Area, key: string) {
  try {
    return window[area].getItem(key)
  } catch {
    return null
  }
}

function write(area: Area, key: string, value: string | null) {
  try {
    if (value === null) window[area].removeItem(key)
    else window[area].setItem(key, value)
  } catch {
    // Nothing is kept, and the page goes on.
  }
  dispatchEvent(new Event(changed))
}

function useStored<T>(area: Area, key: string, initial: T) {
  const subscribe = useMemo(() => listen(['storage', changed]), [])
  // The server, and the first browser render, have no storage: they show `initial`.
  const raw = useSyncExternalStore(subscribe, () => read(area, key), () => null)
  const parse = (text: string | null): T => {
    try {
      return text === null ? initial : JSON.parse(text)
    } catch {
      return initial
    }
  }
  const value = useMemo(() => parse(raw), [raw])
  const set = useCallback(
    (next: T | ((current: T) => T)) => {
      const current = parse(read(area, key))
      write(area, key, JSON.stringify(typeof next === 'function' ? (next as (current: T) => T)(current) : next))
    },
    [area, key],
  )
  const remove = useCallback(() => write(area, key, null), [area, key])
  return [value, set, remove] as const
}

// The value is kept as JSON. It is `initial` on the server and in the first browser render.
export const useLocalStorage = <T>(key: string, initial: T) => useStored('localStorage', key, initial)
export const useSessionStorage = <T>(key: string, initial: T) => useStored('sessionStorage', key, initial)

// A cookie, read on the server from the request and in the browser from the page.
export function useCookie(name: string) {
  const subscribe = useMemo(() => listen([changed]), [])
  const value = useSyncExternalStore(subscribe, () => cookies().get(name), () => cookies().get(name))
  const set = useCallback(
    (next: string, options?: CookieOptions) => {
      cookies().set(name, next, options)
      dispatchEvent(new Event(changed))
    },
    [name],
  )
  const remove = useCallback(() => {
    cookies().delete(name)
    dispatchEvent(new Event(changed))
  }, [name])
  return [value, set, remove] as const
}

// `fallback` is what the server and the first browser render take it to be.
export function useMediaQuery(query: string, fallback = false) {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = matchMedia(query)
      list.addEventListener('change', notify)
      return () => list.removeEventListener('change', notify)
    },
    [query],
  )
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches, () => fallback)
}

const onlineEvents = listen(['online', 'offline'])
export const useOnline = () => useSyncExternalStore(onlineEvents, () => navigator.onLine, () => true)
