# Data

A page can export three helpers beside its component.

```tsx title="app/products/[id]/page.tsx"
import { notFound, type LoadContext, type PageProps } from 'synjs'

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

## Render modes

`export const render = 'static' | 'server' | 'browser'` says where a page is rendered.
The line has to be written exactly so, as it is read from the file.

| Mode | Standalone (`synjs build`) | Export (`synjs export`) |
|---|---|---|
| `static` | rendered once, kept in memory | rendered at build time, with its `load` data |
| `server` | rendered on each request | left to the browser |
| `browser` | left to the browser | left to the browser |

- A page with no `load` is `static`. A page with a `load` is `server`. Write `static` to bake one.
- A layout has a mode too, and it sets the lowest mode of every page under it. A page or layout
  cannot be less dynamic than a layout above it (`static`, then `server`, then `browser`).
  The build says which files clash.
- A `static` page whose `load` cannot run at build time stops the export. For example, it fetches a
  path and `apiBase` is not a full URL. Make the page `server` or `browser`, or set `apiBase`.
- `static` data is as old as the build. Use `server` or `browser` for data that changes.
- `synjs export` lists each route and its mode, and shows which `server` pages became `browser`.

A page that uses `window` when it renders must be `browser`:

```tsx title="app/shop/page.tsx"
import type { LoadContext, PageProps } from 'synjs'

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

## `meta`

`meta({ data, params })` gives `title`, `description`, `image` and `canonical`. They are in the HTML
the server sends and change as the visitor moves.

## `staticParams`

Only for an export. It lists the addresses of a dynamic page that get their own HTML file.
Any other address still works: the host sends the app, and the browser runs `load`.
See [Builds](builds.md).
