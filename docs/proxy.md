# Proxy

A proxy decides what happens to an address before a page does: send the visitor
elsewhere, or show another page at the same address.

## `proxy.ts`

Beside `app/`. It runs on the server for a first load, and in the browser for
each move between pages.

```ts title="proxy.ts"
import { redirect, rewrite, type ProxyContext } from 'synjs'

// Runs on the server for a first load and in the browser for each navigation.
export default function proxy({ url }: ProxyContext) {
  if (url.pathname === '/old-shop') redirect('/shop')
  if (url.pathname === '/tea') rewrite('/products/1')
}
```

- `redirect(address)` sends the visitor there, with status 307 from a server.
- `rewrite(address)` shows that page, and the address in the bar stays.
- Returning nothing lets the request go on.

In a server build, `proxy.ts` also runs on the server, so do not rely there on
anything only the browser has, such as `localStorage`.

## `proxy.server.ts`

For what only a server knows. It runs in `dev` and in server builds, before `proxy.ts`.

```ts title="proxy.server.ts"
import { redirect, type ServerProxyContext } from 'synjs'

// Only where there is a server: `dev` and `synjs build`. Runs before proxy.ts.
export default function proxy({ url, cookies, responseHeaders }: ServerProxyContext) {
  responseHeaders.set('x-app', 'docs')
  if (url.pathname.startsWith('/account') && !cookies.session) redirect('/')
}
```

It also gets `headers` of the request. It may be `async`.

When the visitor moves between pages, the browser asks the server what this proxy says,
with one request. Keep it quick.

## Limits

- Static builds have no server. A static build stops if `proxy.server.ts` exists, unless the
  config says `static: { ignoreServerProxy: true }`, which leaves it out.
- Proxies do not run for files in `public/`.
- A rewrite is not checked again by the proxy that already ran.
