# Browser code and state

A page renders on the server first, so code that reads `window`, storage or cookies has to cope with there
being none. These hooks do, and give the same first value on the server and in the browser, so the page
hydrates without a mismatch. The real value follows once the page has loaded.

```tsx title="app/settings/page.tsx"
import { useCookie, useLocalStorage, useMediaQuery, useOnline } from 'synreact'

// These render on the server too: there they give the first value, and the real one comes after the page loads.
export default function Settings() {
  const [theme, setTheme] = useCookie('theme')
  const [name, setName] = useLocalStorage('name', 'guest')
  const wide = useMediaQuery('(min-width: 800px)')
  const online = useOnline()
  return (
    <>
      <p>Theme {theme ?? 'light'}, {name}, {wide ? 'wide' : 'narrow'}, {online ? 'online' : 'offline'}</p>
      <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>Switch theme</button>
      <button onClick={() => setName('Ann')}>Be Ann</button>
    </>
  )
}
```

| Hook | Gives |
|---|---|
| `useLocalStorage(key, initial)`, `useSessionStorage(key, initial)` | `[value, set, remove]`, kept as JSON. `initial` on the server |
| `useCookie(name)` | `[value, set(value, options), remove]`. On the server, the request's cookie |
| `useMediaQuery(query, fallback)` | Whether the query matches. `fallback` (`false`) on the server |
| `useOnline()` | Whether the browser is online. `true` on the server |
| `useMounted()`, `<ClientOnly>` | Whether the page has mounted, and what to show only after |

React's own hooks work as they do anywhere: `useEffect` and `useLayoutEffect` do not run on the server.

## A store

`createStore(name, initial, { persist })` is state that components share. On a server it belongs to the request,
never to the process, so one visitor cannot see another's. What a `load` or `proxy.ts` sets on the server
goes into the page, and the browser starts from it. `persist` keeps it between visits, in a `'cookie'`
(about 4 KB, and the server sees it), or in `'local'` or `'session'` storage.

```tsx title="app/basket/page.tsx"
import { createStore } from 'synreact'

// On a server the state belongs to the request, and the page hands it to the browser.
// `persist` keeps it between visits: in a cookie, so that the server knows it too.
const basket = createStore('basket', { items: [] as string[] }, { persist: 'cookie' })

export default function Basket() {
  const { items } = basket.use()
  return (
    <>
      <p>{items.length} in the basket</p>
      <button onClick={() => basket.set((current) => ({ items: [...current.items, 'tea'] }))}>Add tea</button>
    </>
  )
}
```

`get()` and `set()` work outside components. A store cannot be set while a build renders a page,
as there is no request.

## Other libraries

React libraries work as they do in any server-rendered app: they are bundled with the page, and
need no setting. Zustand, Redux Toolkit, Radix UI and TanStack Query are tested here, in a server
build and in an app.

What to watch for is a state kept in a variable of the module. A server runs one process for every visitor,
so a store made once at the top of a file is shared by all of them if the server ever writes to it. Writing
from event handlers in the browser is safe. If `load` or a component writes to the state while the server
renders, make the store for each page view, in a layout:

```tsx title="app/redux/layout.tsx"
import { configureStore, createSlice } from '@reduxjs/toolkit'
import { useState, type ReactNode } from 'react'
import { Provider } from 'react-redux'

const counter = createSlice({ name: 'counter', initialState: 0, reducers: { add: (state) => state + 1 } })

export default function ReduxLayout({ children }: { children: ReactNode }) {
  // Made for each page view, not once for the process: on a server one process answers every visitor.
  const [store] = useState(() => configureStore({ reducer: { counter: counter.reducer } }))
  return <Provider store={store}>{children}</Provider>
}
```

The same goes for a TanStack Query `QueryClient`: make it with `useState` in a layout. A library that
touches `window` when it is imported cannot be imported by a page the server renders. Give that page
`export const render = 'browser'`. See [Data](data.md#render-modes).
