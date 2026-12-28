import { useSyncExternalStore } from 'react'
import { cookies, currentJar } from './cookies.ts'

export type StoreOptions = {
  // Where the state is kept between visits. A cookie also reaches the server, but holds about 4 KB.
  persist?: 'cookie' | 'local' | 'session'
}
export type Store<T> = {
  get(): T
  set(next: T | ((current: T) => T)): void
  subscribe(listener: () => void): () => void
  use(): T
}

// What the server's stores held, as its page said.
const seeds = new Map<string, unknown>()
// How to tell a store that is in use, as when a page's data comes after the page.
const live = new Map<string, (state: unknown) => void>()
export const seedStores = (stores: Record<string, unknown>) =>
  Object.entries(stores).forEach(([name, state]) => {
    seeds.set(name, state)
    live.get(name)?.(state)
  })

const isServer = typeof window === 'undefined'

// State shared by components. On a server it belongs to the request, never to the process, so that
// one visitor cannot see another's. The page tells the browser what it held.
export function createStore<T>(name: string, initial: T, { persist }: StoreOptions = {}): Store<T> {
  const listeners = new Set<() => void>()
  let state: T
  let ready = false

  const stored = (): T | undefined => {
    try {
      const raw =
        persist === 'cookie' ? cookies().get(name) : persist === 'local' ? localStorage.getItem(name) : persist === 'session' ? sessionStorage.getItem(name) : undefined
      return raw === undefined || raw === null ? undefined : JSON.parse(raw)
    } catch {
      return undefined
    }
  }
  const save = (value: T) => {
    const text = JSON.stringify(value)
    try {
      if (persist === 'cookie') cookies().set(name, text, { maxAge: 60 * 60 * 24 * 365 })
      else if (persist === 'local') localStorage.setItem(name, text)
      else if (persist === 'session') sessionStorage.setItem(name, text)
    } catch {
      // Nothing is kept, and the page goes on.
    }
  }

  // What the server rendered: also what the browser's first render must be.
  const forServer = (): T => {
    const jar = currentJar()
    if (jar?.state.has(name)) return jar.state.get(name) as T
    if (!isServer && seeds.has(name)) return seeds.get(name) as T
    return (persist === 'cookie' ? stored() : undefined) ?? initial
  }
  const get = () => {
    if (isServer) return forServer()
    if (!ready) {
      state = (seeds.has(name) ? (seeds.get(name) as T) : stored()) ?? initial
      ready = true
    }
    return state
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }
  const put = (value: T) => {
    state = value
    ready = true
    listeners.forEach((listener) => listener())
  }
  if (!isServer) live.set(name, (state) => put(state as T))
  function set(next: T | ((current: T) => T)) {
    const value = typeof next === 'function' ? (next as (current: T) => T)(get()) : next
    if (isServer) {
      const jar = currentJar()
      if (!jar) throw new Error(`Cannot set the store "${name}" here: there is no request, as in a build.`)
      jar.state.set(name, value)
    }
    save(value)
    if (!isServer) put(value)
  }
  return { get, set, subscribe, use: () => useSyncExternalStore(subscribe, get, forServer) }
}
