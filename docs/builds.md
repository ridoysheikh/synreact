# Builds

One app, two modes: **standalone** (`synjs build`) and **export** (`synjs export`). They write to `dist/`.

## Server: `synjs build`

`dist/server` holds a Node server that renders `server` pages on request, keeps `static` pages once rendered, resizes images, and runs
`proxy.server.ts`. Start it with `synjs start`, or `node dist/server/index.js`. It is
a folder to copy: sharp, which it needs for images, is inside it.

Set `PORT` (default 3000) and `HOST` (default 0.0.0.0).

## Export to the web: `synjs export`

`dist/static` holds plain files for any file host. Every page with a known address is
rendered to HTML, with its `load` data in it. The dynamic pages:

- an address in `staticParams` gets its own HTML file,
- any other address gets the app, and the browser runs `load` and shows the page.

A host must send that app for addresses it has no file for. The build writes what hosts
ask for: `_redirects` (Netlify and Cloudflare Pages), and `dist/nginx.conf` for nginx.
`404.html` is the app too, and works where a host only has a 404 page.

`synjs preview` serves the folder, to look at it first.

Only `static` pages are rendered at build time, as an export has no server. A `server` page is
left to the browser, and `synjs export` lists each route with its mode. A `static` page whose
`load` fetches a path such as `/items` needs `apiBase` to be a full URL, or the build stops.
See [Render modes](data.md#render-modes).

## Export to an app: `synjs export --target android|ios|windows`

`dist/app` holds the web files for a native shell, with `platform` set to the target. Its
pages all render in the browser. It has no server, so `proxy.server.ts` stops it, as in a static build.
Beside a Tauri project (`synjs add`), `export --target` goes on to make the installable app. See [Apps](apps.md).
