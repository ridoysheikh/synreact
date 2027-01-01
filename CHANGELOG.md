# Changelog

All notable changes, newest first. Written by scripts/release.sh from the commits.

## 1.0.1 - 2027-01-01

### Features

- give the starter app a favicon (`bca309b`)

## 1.0.0 - 2027-01-01

### Features

- set page and image cache limits in the config (`e203ec6`)
- add 'no cache' for pages and layouts (`747f946`)
- send a saved remote image while it is fetched again (`cb72e2a`)
- renew a kept page after its revalidate time (`37c665b`)
- keep what load fetches with cached() (`0d6e28f`)
- open dev to the local network (`57d8f8b`)
- say when a config change needs dev restarted (`2e659a0`)
- give the starter app a title (`ca67db8`)
- send part of a file when asked (`96164d2`)

### Fixes

- keep a limited number of scroll positions (`9a666e2`)
- answer open requests before the server stops (`d546c3b`)
- read no cookie that was not sent (`4bd86eb`)
- skip meta for a page that is not found (`108535d`)
- keep the build cache out of the package (`90619a9`)
- keep dev up when the first build has an error (`6e7b2ca`)
- refuse the dev reload socket to other sites (`4a76e56`)
- block javascript: addresses in the router (`9540a95`)

### Performance

- hold less memory in dev (`3397d83`)
- start the bundler at the first visit in dev (`d1b6148`)
- depend on fewer packages (`1d30c9c`)
- read dev stack traces with node's source maps (`b18f945`)
- serve dev from one server (`9142cdb`)

## 0.7.0 - 2026-12-31

### Features

- log each request in production (`04ecee6`)

## 0.6.1 - 2026-12-28

### Fixes

- keep worker code out of the page in dev (`5cef7d5`)

## 0.6.0 - 2026-12-28

### Features

- add a render mode that streams the data (`ea4cad2`)

### Performance

- preload the code of pages the browser renders (`dd51d1c`)
- send public files again only when they change (`92d38f9`)

## 0.5.0 - 2026-12-28

### Features

- compress what start sends (`d86e393`)

### Performance

- hydrate in slices (`2da6276`)
- render only the hooks when code sets the address (`f2e67c2`)
- keep head tags that are already right (`95a4306`)
- preload the scripts of a page (`b3fcf39`)

## 0.4.3 - 2026-12-26

### Fixes

- stop an open tab reloading in dev as another page is built (`01d27f5`)
- keep dev up when a browser leaves before a file arrives (`e31228e`)

## 0.4.2 - 2026-12-26

### Fixes

- show an error page when a layout throws (`4b4eba0`)

## 0.4.1 - 2026-12-26

### Fixes

- say in the log when a page is sent before it is built (`3a3a75c`)
- log page requests that the browser cancels (`be4a8ce`)
- reload an open tab after dev restarts (`ac691eb`)
- wait for a running build before rendering a page in dev (`71a5af1`)
- recover from a damaged build cache in dev (`10f44f1`)
- keep the scroll position when an app sets history state (`3baa0ac`)
- keep a redirect to a path with two slashes on the site (`c8a1078`)
- read the cookie of the closest path (`1d83c56`)
- keep dollar signs in a page title (`a43515d`)
- run the proxy once for a page in dev (`d45c47f`)
- render a page that reads a cookie for each visitor (`2c13096`)
- end a script that is cut short in dev (`fe08686`)
- stop dev from mixing old and new scripts (`92df882`)

## 0.4.0 - 2026-12-23

### Features

- print page requests in dev (`4efd09c`)
- add a movable badge and error overlay to dev (`15f95a1`)
- trace errors of the page to their source in dev (`2026ace`)

### Fixes

- print each build error once (`7e0c9d6`)

## 0.3.0 - 2026-12-23

### Features

- send security headers by default (`43e89bf`)
- set the language of the page (`449e4f9`)
- show a notice while dev compiles (`44281b7`)
- let the dev button be hidden (`436886f`)

### Fixes

- close the dev server while a build runs (`2c4c157`)

## 0.2.4 - 2026-12-23

### Fixes

- serve xml and media files with their types (`44d616d`)

## 0.2.3 - 2026-12-23

### Fixes

- name the process before the bundler starts (`2789d6b`)

## 0.2.2 - 2026-12-22

### Fixes

- follow history.pushState and replaceState in the router hooks (`ed5bb63`)

## 0.2.1 - 2026-12-22

### Fixes

- keep the bundler's progress lines and name out of dev (`ec5d7e5`)

## 0.2.0 - 2026-12-22

### Features

- add a dev indicator with the route, load time and errors (`de0b076`)

### Fixes

- draw layouts with their data while a page loads or fails (`67e055f`)

## 0.1.1 - 2026-12-16

No user-facing changes.

## 0.1.0 - 2026-12-16

First release.

### Features

- **Routing.** Pages are files under `app/`: `page.tsx`, nested `layout.tsx`, dynamic `[id]`, catch-all `[...slug]` and optional `[[...slug]]` folders, `(group)` folders, and `loading`, `error` and `not-found` pages. `Link`, `useRouter`, `useParams`, `usePathname` and `useSearchParams` for moving around.
- **Data.** `load` on a page or a layout gets the data, on the server for a first load and in the browser after that. `staticParams` names the addresses of a dynamic route to render at build time.
- **Render modes.** A page or layout is `static`, `server` or `browser`.
- **Two kinds of build.** `synreact build` makes a Node server that renders pages for SEO. `synreact export` makes plain files for any file host, with `dist/routes.json` listing the routes and headers for a host to use.
- **Android, iOS and Windows apps** from the same pages, through Tauri 2: `synreact add`, `synreact export --target` and `synreact dev --app`.
- **Metadata and headers.** `meta`, `<Head>` and `useMeta` for titles and tags, and `headers` for response headers, on pages and layouts, passed down to the routes below.
- **`proxy.ts`** for redirects, rewrites and headers on the server.
- **Cookies and state.** `cookies()` on the server and in the browser, hooks that are safe to render on the server (`useLocalStorage`, `useSessionStorage`, `useCookie`, `useMediaQuery`, `useOnline`, `useMounted`), `ClientOnly`, and `createStore` for state shared by components. zustand, Redux Toolkit, Radix UI and TanStack Query work.
- **Images.** An `Image` component, and an optimizer that resizes at build time and on request. An imported image knows its width and height.
- **CSS.** Plain CSS, CSS modules and Tailwind.
- **Dev server** on Turbopack that compiles a page only when it is visited, and shows build errors over the page.
- **`synreact create`** starts a new app.
