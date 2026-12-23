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

## CSS

Import a `.css` file, or a `.module.css` file for names that stay in the file
that imports it. For Tailwind, install `tailwindcss` and `@tailwindcss/postcss`,
put `{ "plugins": { "@tailwindcss/postcss": {} } }` in `postcss.config.json`, and start
a CSS file with `@import 'tailwindcss';`.

## Dev

`synreact dev` compiles a page when it is first visited, so a big app starts fast
and stays small in memory. A mistake in a file shows over the page, with the
file and line, and goes away when you fix it. It covers every page until then,
as the build is the same for all of them. Escape puts it away.

While it compiles, a small "Compiling…" notice shows at the bottom left. A build that is
done at once shows none.

A round button at the bottom left of the page opens a panel with the route, how it
renders, its params and how long its `load` took, and can run that `load` again. A red
number on it counts build errors, uncaught errors and a `load` that threw. **Hide** in the
panel puts the button away until the tab is closed. It is only there in dev.

## Hooks

`useRouter`, `usePathname`, `useParams`, `useSearchParams`, `useMounted`,
`ClientOnly` and `platform` (`'web'`, `'android'`, `'ios'` or `'windows'`) come
from `'synreact'`. Code that needs the browser belongs in an effect, or inside
`ClientOnly`, as the page may first render on the server.
