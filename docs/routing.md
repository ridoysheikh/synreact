# Routing

A page is a `page.tsx` under `app/`. Its folders are its address.

| File | Address |
|---|---|
| `app/page.tsx` | `/` |
| `app/about/page.tsx` | `/about` |
| `app/products/[id]/page.tsx` | `/products/1`, `/products/tea` |
| `app/docs/[...slug]/page.tsx` | `/docs/a`, `/docs/a/b` |
| `app/docs/[[...slug]]/page.tsx` | `/docs`, `/docs/a`, `/docs/a/b` |
| `app/(shop)/cart/page.tsx` | `/cart` |

A folder in parentheses groups files and is not in the address. A folder that starts with `_` is
not a route. When two pages could take an address, the more exact one wins.
A catch-all `[...slug]` must be the last segment, and gives `params.slug` as a list.

## Layouts

A `layout.tsx` wraps its folder's pages and everything below. It keeps its
state, such as a count in a menu, while you move between the pages inside it.

## The loader

`app/loader.tsx` is drawn at build time as plain HTML. It shows while a page that the browser renders is
on its way, such as one in an app or one left to the browser, and goes when the first page shows. A page
that the server or a build has already made does not have it, and neither does a move between pages
(that is what `loading.tsx` is for). Keep it light: inline styles, and no state.

```tsx title="app/loader.tsx"
// Plain HTML, drawn at build time. It shows until the first page does, and not at all
// where the server or the build has already made the page.
export default function Loader() {
  return <p style={{ font: '16px system-ui', padding: 24 }}>Starting…</p>
}
```

## Platforms

A page or layout can say which platforms have it. A layout's list covers everything under it. Without
a list, all of them have it. The names are `web`, `android`, `ios` and `windows`.

```tsx title="app/landing/page.tsx"
// Only these platforms have this page. An app leaves it out.
export const platforms = ['web']

export default function Landing() {
  return <h1>Welcome to the shop</h1>
}
```

An app that has no `/` page opens on `app.entry` from the config. See [Apps](apps.md).

## Loading, errors and not found

These files apply to their folder and below. A deeper one wins.

```tsx title="app/products/[id]/loading.tsx"
export default function Loading() {
  return <p>Loading the product…</p>
}
```

Shown while the next page's `load` is running.

```tsx title="app/error.tsx"
import type { ErrorProps } from 'synreact'

export default function ErrorPage({ error, retry }: ErrorProps) {
  return (
    <>
      <h1>Something went wrong</h1>
      <p>{error.message}</p>
      <button onClick={retry}>Try again</button>
    </>
  )
}
```

Shown when a page or its `load` throws. On a server, the visitor gets
status 500 and an empty page. The browser then runs the page again, so `error.tsx`
shows if that fails too, with the real message. The error is also in the server log.

It is drawn inside the layouts of its folder, so a menu around it stays. For the same reason it cannot stand
in for the `layout.tsx` beside it: when a layout itself throws, the `error.tsx` of the folder above shows.
The root layout has none above, so `app/error.tsx` shows for it, without the layout.

```tsx title="app/not-found.tsx"
export default function NotFound() {
  return <h1>Nothing here</h1>
}
```

Shown for an address with no page, and when `load` calls `notFound()`. The status is 404.

## Reading the address

`useParams()` gives the `[name]` parts, `usePathname()` the path, `useSearchParams()` the
query, and `useRouter()` has `push`, `replace`, `back` and `refresh`.

`router.push` and `router.replace` refuse a `javascript:` address, as where to go often comes from the address
bar, which anyone can write.

`router.push` and `router.replace` run the page's `load` again for the new address. To change
the address without that, for a filter or an open panel, call `history.replaceState` or
`history.pushState` yourself: the hooks above follow it, `load` does not run, and the page keeps its state.
