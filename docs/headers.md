# Headers and cookies

## `headers`

`export const headers` on a layout or a page sets response headers. A layout's headers go with every page
under it. It is an object, or a function of `{ data, params, url }`. Layouts come first, so a deeper
`headers` wins for the same name.

```tsx title="app/dashboard/layout.tsx"
import type { ReactNode } from 'react'

// Sent with every page under this layout. A page's own headers win.
export const headers = {
  'cache-control': 'private, no-store',
  'x-frame-options': 'DENY',
}

export default function Dashboard({ children }: { children: ReactNode }) {
  return <main>{children}</main>
}
```

```tsx title="app/dashboard/page.tsx"
import type { HeadersContext } from 'synreact'

// A function gets what the page loaded. A host cannot run it, so an export leaves it out.
export const headers = ({ params }: HeadersContext) => ({ 'x-page': params.id ?? 'dashboard' })

export default function DashboardPage() {
  return <h1>Dashboard</h1>
}
```

- A standalone server sends them with the page. [`proxy.ts`](proxy.md) runs first, and its headers win.
- An export has no server. The fixed headers of each route go in `dist/routes.json` (see
  [Builds](builds.md#export-to-the-web-synreact-export)), for a host to send, and the build says which functions it left out.
- A page that renders in the browser has no headers of its own, as the server never loads it. Its layouts' headers apply.

## Security headers

`synreact dev`, `start` and `preview` send these with every answer, files and images included:

| Header | What it does |
|---|---|
| `x-content-type-options: nosniff` | A file is only used as the type it is sent as |
| `referrer-policy: strict-origin-when-cross-origin` | Other sites learn which site a visitor came from, not which page |
| `x-frame-options: SAMEORIGIN` | Other sites cannot show a page in a frame, where a visitor can be tricked into clicking |

A page's or layout's `headers`, and `proxy.ts`, win for the same name. For a page that other sites may frame, set
`'content-security-policy': 'frame-ancestors *'`, or name the sites in place of `*`. Browsers then ignore `x-frame-options`.
`securityHeaders: false` in [`synreact.config.ts`](config.md) leaves all three out.

An export lists them in `dist/routes.json`, for the host to send.

Two are left to you, as a wrong value breaks a site: `content-security-policy`, which says where scripts and pictures may
come from, and `strict-transport-security`, which holds a domain to https. Set them in the root layout's `headers`.

## `cookies()`

`cookies()` reads and sets cookies where the code runs. It works in `load`, `headers`, [`proxy.ts`](proxy.md)
and while a page renders:

```tsx title="app/visits/page.tsx"
import { cookies } from 'synreact'

// On the server this reads the request and sets the response. In the browser it uses document.cookie.
export function load() {
  const visits = Number(cookies().get('visits') ?? 0) + 1
  cookies().set('visits', String(visits), { maxAge: 60 * 60 * 24 * 365 })
  return visits
}

export default function Visits({ data }: { data: number }) {
  return <p>Visit number {data}</p>
}
```

- `get(name)`, `all()`, `set(name, value, options)` and `delete(name)`.
- Options: `path` (default `/`), `domain`, `maxAge`, `expires`, `sameSite`, `secure` and `httpOnly`.
  Only a server can set `httpOnly`.
- On a server it reads the request's cookies, and what it sets goes back as `Set-Cookie`.
- In the browser it uses `document.cookie`, so it cannot read an `httpOnly` cookie.
- While a build renders a page, there is no request: it reads nothing and cannot set.
- A `static` page that reads or sets a cookie while it renders is rendered for each request, as it differs by visitor.
