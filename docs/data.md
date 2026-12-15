# Data

A page can export three helpers beside its component.

```tsx title="app/products/[id]/page.tsx"
import { notFound, type LoadContext, type PageProps } from 'synjs'

type Product = { id: string; name: string }

const products: Product[] = [
  { id: '1', name: 'Tea' },
  { id: '2', name: 'Coffee' },
]

// The static build writes a page for each of these. Any other id is loaded in the browser.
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

## Pages that need the browser

A page that uses `window` when it renders can say so:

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
so crawlers see none of it. The line has to be written
exactly as above, as it is read from the file.

## `meta`

`meta({ data, params })` gives `title`, `description`, `image` and `canonical`. They are in the HTML
the server sends and change as the visitor moves.

## `staticParams`

Only for a static build. It lists the addresses of a dynamic page that get their own HTML file.
Any other address still works: the host sends the app, and the browser runs `load`.
See [Builds](builds.md).
