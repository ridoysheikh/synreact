# Caching

What a server keeps, and how to turn it off. `synreact dev` keeps no pages, so what you change shows at once.

| Kept | Set in | If you set nothing |
|---|---|---|
| [`static` pages](#pages) | `pages` in the config, `revalidate` in a page | 200 at most, until the server restarts |
| [Data](#data) | `cached()` where you load it | not kept |
| [Resized pictures](#images) | `images` in the config | 500 MB on disk, remote ones fresh for a day |
| Built JavaScript, CSS and imported files | nothing to set | a year, as their names change with them |

The config is [`synreact.config.ts`](config.md). To keep nothing of one page, say [`'no cache'`](#no-cache).

## Pages

A server makes a [`static`](data.md#render-modes) page once and sends that one to everyone. A page that reads a
cookie or sets a store is one visitor's own, and is never kept.

- `pages: { revalidate: 60 }` in the config makes every kept page again after 60 seconds.
- `export const revalidate = 60` in a page or a layout does it for those pages, and wins over the config. The shortest
  of a page's and its layouts' counts.
- Once the time is up, the page is still sent at once, and made again behind the visitor. One that is then not found,
  or redirects, is dropped; one that fails is kept. If its `load` also uses `cached()`, give a time to one of the two,
  or the page can be two times behind.
- `pages: { max: 500 }` is how many pages are kept in memory. The one kept longest goes first. `0` keeps none.

## Data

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

## Images

Resized pictures are kept on the server's disk.

- `images: { cacheMB: 500 }` in the config is the most they take. The oldest go first.
- A picture of your own is made again only when its file changes.
- `images: { revalidate: 3600 }` is how many seconds a picture from another host is fresh. After that the server
  sends the saved one and fetches it again meanwhile. It keeps it while the host fails, and drops it once the host
  says it is not there.

## No cache

`'no cache'` at the top of a page, like `'use client'`, means that nothing keeps it:

```tsx title="app/balance/page.tsx"
'no cache'

import type { LoadContext, PageProps } from 'synreact'

export async function load({ fetch, signal }: LoadContext) {
  const response = await fetch('/balance', { signal })
  return (await response.json()) as number
}

export default function Balance({ data }: PageProps<number>) {
  return <p>Your balance is {data}.</p>
}
```

- A server renders it on each request, also when it has no `load`.
- It is sent with `Cache-Control: no-store`. A `headers` export or `proxy.ts` that sets `cache-control` wins.
- In a layout, it covers every page under it.
- It cannot be `render = 'static'`.
- An export has no server, so the browser renders such a page and the build writes nothing of it.
- `cached()` still keeps what you give it.

Other pages are sent with `Cache-Control: no-cache`, so a browser asks before it uses its copy.
