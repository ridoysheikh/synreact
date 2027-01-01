type Entry = { value?: unknown; at?: number; asked?: Promise<unknown> }

// Few, as each may hold a whole list.
const limit = 200
const entries = new Map<string, Entry>()

// The server runs `get` apart from the request that happened to ask, as what it returns is for everyone.
let apart = <T>(work: () => T): T => work()
export const provideApart = (run: typeof apart) => void (apart = run)

function ask(key: string, entry: Entry, get: () => unknown) {
  entry.asked = new Promise((resolve) => resolve(apart(get))).then(
    (value) => {
      Object.assign(entry, { value, at: Date.now(), asked: undefined })
      return value
    },
    (error) => {
      entry.asked = undefined
      if (entry.at === undefined && entries.get(key) === entry) entries.delete(key)
      throw error
    },
  )
  return entry.asked
}

// What `get` returned for `key` within the last `seconds`. An older value is given at once, and renewed meanwhile.
export function cached<T>(key: string, seconds: number, get: () => T | Promise<T>): Promise<T> {
  const entry = entries.get(key) ?? {}
  // Put back last, so that the first is the one longest unasked for.
  entries.delete(key)
  entries.set(key, entry)
  if (entries.size > limit) entries.delete(entries.keys().next().value!)
  if (entry.at === undefined) return (entry.asked ?? ask(key, entry, get)) as Promise<T>
  if (!entry.asked && Date.now() - entry.at >= seconds * 1000)
    ask(key, entry, get).catch((error) => {
      // Tried again once as much time has passed, not at every call.
      entry.at = Date.now()
      console.error(`cached(${key}):`, error)
    })
  return Promise.resolve(entry.value as T)
}

export const invalidate = (key?: string) => void (key === undefined ? entries.clear() : entries.delete(key))
