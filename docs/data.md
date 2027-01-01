# Data

A page can export three helpers beside its component.

```tsx title="app/products/[id]/page.tsx"
import { notFound, type LoadContext, type PageProps } from 'synreact'

type Product = { id: string; name: string }

const products: Product[] = [
  { id: '1', name: 'Tea' },
  { id: '2', name: 'Coffee' },
]

// A page with a `load` is rendered by a server. `static` renders it in a build, too.
export const render = 'static'

// The export writes a page for each of these. Any other id is loaded in the browser.
export const staticParams = () => products.map(({ id }) => ({ id }))

// Runs on the server or the build machine first, and in the browser after that.
// Fetch your API here instead: `fetch('https://api.example.com/products/' + params.id)`.
export const load = ({ params }: LoadContext) => products.find(({ id }) => id === params.id) ?? notFound()

export const meta = ({ data }: { data: Product }) => ({ title: data.name })

export default function ProductPage({ data }: PageProps<Product>) {
  return <h1>{data.name}</h1>
}
```

## `load`

`load({ params, search, fetch, signal })` returns the data the page gets as `data`.

- On the first visit the server runs it and puts the answer in the HTML, so
  there is no loading flash and search engines see the page.
- When you move to the page by a link, the browser runs it, and shows `loading.tsx` meanwhile.
- `signal` is aborted when the visitor moves on. Pass it to `fetch`.
- `fetch('/path')` with a path goes to `apiBase` from the config. A full URL goes where it says.
- The data must survive `JSON.stringify`: no dates, maps or functions.
- Call `notFound()` or `redirect('/somewhere')` to stop with a 404 or send the visitor on.
- Whatever else it throws shows `error.tsx`.

## Layouts load too

A layout can export `load` as well. It gets the same context, and its data is the `data` prop of the layout.
All the loads of a page and its layouts run together. If more than one stops, the outermost wins.
A layout's `load` is the place to guard a part of the app, as it runs for a first load on the server and for
each move in the browser:

```tsx title="app/members/layout.tsx"
import { redirect, type LoadContext } from 'synreact'
import type { ReactNode } from 'react'

type Member = { name: string }

// A layout can load too. A redirect here guards every page under it, on the server and in the browser.
export async function load({ fetch, signal }: LoadContext) {
  const response = await fetch('/me', { signal })
  if (!response.ok) redirect('/')
  return (await response.json()) as Member
}

export default function Members({ children, data }: { children: ReactNode; data: Member }) {
  return (
    <>
      <p>Signed in as {data.name}</p>
      {children}
    </>
  )
}
```

## Keep what was loaded

`cached(key, seconds, get)` runs `get` and keeps what it returns for `seconds`:

```tsx title="app/offers/page.tsx"
import { cached, type LoadContext, type PageProps } from 'synreact'

export const load = ({ fetch }: LoadContext) =>
  cached('offers', 60, async () => {
    const response = await fetch('/offers')
    if (!response.ok) throw new Error(`Offers: ${response.status}`)
    return (await response.json()) as string[]
  })

export default function Offers({ data }: PageProps<string[]>) {
  return (
    <ul>
      {data.map((offer) => (
        <li key={offer}>{offer}</li>
      ))}
    </ul>
  )
}
```

- Once the time is up, the old value is still returned at once, and `get` runs again behind it. The next call has the
  new one. If `get` fails then, the old value stays.
- In a browser it is kept until the tab is closed or reloaded, so going back to a page needs no wait.
- On a server one value serves every visitor. Never keep what belongs to one of them there. `cookies()` and stores
  throw inside `get`, and whatever else differs must be part of the key.
- `invalidate('products')` drops it, for after your app changes something, and `invalidate()` drops all, as after
  signing out. In a browser that reaches its own tab; a server keeps its copy until the time is up.
- It holds the 200 keys asked for last. Do not change what it returns, and do not pass `load`'s `signal` to `get`,
  as others may be waiting for the same answer.
- A component can call it too, in an effect.

## Render modes

`export const render = 'static' | 'server' | 'stream' | 'browser'` says where a page is rendered.
The line has to be written exactly so, as it is read from the file.

| Mode | Standalone (`synreact build`) | Export (`synreact export`) |
|---|---|---|
| `static` | rendered once, kept in memory, unless it reads a cookie | rendered at build time, with its `load` data |
| `server` | rendered on each request | left to the browser |
| `stream` | layouts and `loading.tsx` at once, the data when `load` is done | left to the browser |
| `browser` | left to the browser | left to the browser |

- A page with no `load` is `static`. A page with a `load` is `server`. Write `static` to bake one.
- A layout has a mode too, and it sets the lowest mode of every page under it. A page or layout
  cannot be less dynamic than a layout above it (`static`, `server`, `stream`, then `browser`).
  The build says which files clash.
- A `static` page whose `load` cannot run at build time stops the export. For example, it fetches a
  path and `apiBase` is not a full URL. Make the page `server` or `browser`, or set `apiBase`.
- In an export, `static` data is as old as the build. Use `server` or `browser` there for data that changes.
- A server keeps a `static` page until it restarts, unless the page or a layout says `export const revalidate = 60`.
  After that many seconds the page is still sent at once, and made again behind the visitor. One that is then not
  found, or redirects, is dropped; one that fails is kept. If its `load` also uses `cached()`, give a time to one of
  the two, or the page can be two times behind.
- `synreact export` lists each route and its mode, and shows which pages became `browser`.

A page that uses `window` when it renders must be `browser`:

```tsx title="app/shop/page.tsx"
import type { LoadContext, PageProps } from 'synreact'

// Needs the browser, so the server leaves this page to it.
export const render = 'browser'

export async function load({ fetch, signal }: LoadContext) {
  const response = await fetch('/items', { signal })
  return (await response.json()) as string[]
}

export default function Shop({ data }: PageProps<string[]>) {
  return (
    <ul>
      {data.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}
```

The server sends an empty page and the browser renders everything, layouts included,
so crawlers see none of it.

### A slow `load`

A `server` page is sent once its `load` is done, and until then the visitor sees nothing. With
`export const render = 'stream'` the server sends the layouts and `loading.tsx` at once, and the data follows in the
same answer. The visitor can use the layout meanwhile, and the browser does not run `load` again.

Use it for a page behind a sign-in, a dashboard or a search, and not for one that search engines should read:

- The answer has begun before `load` is done, so its status is always 200. `notFound()` and `redirect()` in `load`
  still work, but the browser follows them. What `proxy.ts` decides comes first, with its proper status.
- The content needs JavaScript. A crawler without it sees `loading.tsx`.
- A `meta` that is an object is in the HTML, and one that is a function is applied when the data is there. A `headers`
  function gets no `data`.
- `load` cannot set a cookie on the server. If it does, or if it fails, the browser runs it instead.
- A layout with a `load` of its own shows when all the data is there.

## `meta`

`export const meta` on a page or a layout is an object, or a function of `{ data, params }`.
The tags are in the HTML the server sends, and change as the visitor moves. Layouts come first,
so what is deeper wins:

```tsx title="app/blog/layout.tsx"
import type { ReactNode } from 'react'

// A layout's meta applies to every page under it. A page's own meta wins.
export const meta = {
  title: { template: '%s | The Blog', default: 'The Blog' },
  description: 'Notes on tea.',
  openGraph: { siteName: 'The Blog' },
}

export default function BlogLayout({ children }: { children: ReactNode }) {
  return <main>{children}</main>
}
```

A page that sets `title: 'Tea'` gets `Tea | The Blog`. A page that sets none gets the `default`.

The fields are `lang`, `title`, `description`, `canonical`, `image`, `robots` (a string, or `{ index, follow }`),
`keywords`, `themeColor`, `icons` (`icon`, `apple`), `openGraph` (`type`, `siteName`, `locale`, `url`),
`twitter` (`card`, `site`, `creator`), `alternates` (a URL for each language) and `jsonLd`.
Objects merge by key and `jsonLd` adds up. `lang` is for `<html lang>`, in place of the one in
[`synreact.config.ts`](config.md).

Any component can add to the head, for what only it knows. `<Head />` takes the same fields,
and `useMeta(meta)` is the hook. They are read in the order of rendering, so the deepest wins:

```tsx title="app/blog/page.tsx"
import { Head } from 'synreact'

export default function Blog() {
  return (
    <>
      {/* Any component can add to the head. The deepest one wins. */}
      <Head robots={{ index: true }} />
      <h1>Blog</h1>
    </>
  )
}
```

The server waits for the page to finish rendering before it writes the head. A page that renders in
the browser has its head made after the JS loads, as an export has no server to make it.

## `staticParams`

Only for an export. It lists the addresses of a dynamic page that get their own HTML file.
Any other address still works: the host sends the app, and the browser runs `load`.
See [Builds](builds.md).
