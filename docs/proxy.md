# Proxy

A proxy decides what happens to an address before a page does: send the visitor
elsewhere, or show another page at the same address. It is part of a standalone build, which has
a server for it to run on.

## `proxy.ts`

Beside `app/`. It runs on the server, in `dev` and in a build from `synreact build`, before the page.

```ts title="proxy.ts"
import { redirect, rewrite, type ProxyContext } from 'synreact'

// Runs on the server, before the page, for a first load. Moving between pages in the browser skips it.
export default function proxy({ url, cookies, responseHeaders }: ProxyContext) {
  responseHeaders.set('x-app', 'docs')
  if (url.pathname === '/old-shop') redirect('/shop')
  if (url.pathname === '/tea') rewrite('/products/1')
  if (url.pathname.startsWith('/account') && !cookies.session) redirect('/')
}
```

- `redirect(address)` sends the visitor there, with status 307.
- `rewrite(address)` shows that page, and the address in the bar stays. The page must be one the server renders:
  a rewrite to a `browser` page is an error.
- `responseHeaders` are sent with the response. Use `append('set-cookie', ...)` for a cookie.
- `headers` are the request's, and `cookies` are its cookies. The function may be `async`.
- Returning nothing lets the request go on.

## What it does not cover

- It runs for a request to the server. A link inside the app moves between pages in the browser,
  which does not ask the server, so the proxy does not run. To guard a part of the app, check in a
  layout's `load` and call `redirect()`. See [Data](data.md).
- An export has no server. It stops if `proxy.ts` exists, unless the config says
  `export: { ignoreProxy: true }`, which leaves it out.
- Proxies do not run for files in `public/`.
- A rewrite is not run through the proxy again.
