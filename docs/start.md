# Start

```sh
npx synreact create my-app
```

makes a folder with a working app. Then `npm install` and `npx synreact dev`.

## What is in it

```
my-app/
  app/                 pages and layouts
    layout.tsx
    globals.css
    page.tsx
    error.tsx
    not-found.tsx
    products/[id]/     a dynamic route, with load and a loading page
    gallery/           pictures with Image
  public/              files served as they are
    favicon.ico        the icon of the tab
  proxy.ts             optional, see Proxy
  synreact.config.ts      optional, see Config
  env.d.ts             types for images and CSS
  package.json, tsconfig.json, .gitignore, README.md
```

Every folder under `app/` is an address, and a `page.tsx` in it is the page.
The layout wraps all pages below it:

```tsx title="app/layout.tsx"
import type { ReactNode } from 'react'
import { Link } from 'synreact'
import './globals.css'

// A page's own `meta` can replace it.
export const meta = { title: 'My app' }

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <main>
      <nav>
        <Link href="/">Home</Link>
        <Link href="/products/1">Product 1</Link>
        <Link href="/products/2">Product 2</Link>
      </nav>
      {children}
    </main>
  )
}
```

`Link` moves between pages without loading the site again. A plain `<a>`
works too, and loads the page.

## Icon

`public/favicon.ico` is the icon of the tab. Browsers ask for it by themselves, so every page has it, in dev, on a
server and in an export. Put your own in its place.

For a file of another name, or the icon of an iPhone's home screen, a layout or a page says so in its
[`meta`](data.md#meta): `export const meta = { icons: { icon: '/icon.svg', apple: '/apple.png' } }`. A page left
to the browser has these tags only once its JavaScript runs, so keep the `favicon.ico` too.

## CSS

Import a `.css` file, or a `.module.css` file for names that stay in the file
that imports it. For Tailwind, install `tailwindcss` and `@tailwindcss/postcss`,
put `{ "plugins": { "@tailwindcss/postcss": {} } }` in `postcss.config.json`, and start
a CSS file with `@import 'tailwindcss';`.

## Dev

`synreact dev` also answers on your network, and prints that address, so a phone on the same router can open the
page. Anyone there can read what dev serves. `HOST=localhost synreact dev` keeps it to your computer.

`synreact dev` compiles a page when it is first visited, so a big app starts fast
and stays small in memory. The bundler itself starts with the first visit, so what stops it, such as a mistake
in the build, is said then. A badge in a corner of the page is there only in dev. Drag it to
the corner you like. Click it for the route on screen, how it renders, its params and how long
its `load` took, and for the preferences: theme, corner, size, and a shortcut that shows and
hides it. While a build takes a moment, it says "Compiling…".

**Errors.** The badge counts what goes wrong in the page: uncaught errors, rejected promises,
`console.error`, and pages the browser rendered differently from the server. Click the count
to see each one, with the lines of your source it came from and the call stack, where frames
of libraries are folded. **Open in Editor** opens the file at that line, in the editor that is
running or the one `LAUNCH_EDITOR` names. The same error again is counted once, and an edit
clears those from before it.

Two kinds open by themselves: a mistake that stops the build, and an error no `error.tsx` of
yours shows. A build error covers every page until it is fixed, as the build is the same for
all of them. Escape puts it away.

**Terminal.** Warnings and errors of the page are printed by `synreact dev` as well, with
their place in the source, so you need not have the browser's console open:

```
[browser] Uncaught TypeError: Click failed
    at boom (app/page.tsx:2:9)
```

[`browserToTerminal`](config.md) in the config makes that errors only, everything, or nothing.

## Hooks

`useRouter`, `usePathname`, `useParams`, `useSearchParams`, `useMounted`,
`ClientOnly` and `platform` (`'web'`, `'android'`, `'ios'` or `'windows'`) come
from `'synreact'`. Code that needs the browser belongs in an effect, or inside
`ClientOnly`, as the page may first render on the server.
