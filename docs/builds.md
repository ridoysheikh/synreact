# Builds

One app, two modes: **standalone** (`synreact build`) and **export** (`synreact export`). They write to `dist/`.

## Server: `synreact build`

`dist/server` holds a Node server that renders `server` pages on request, keeps `static` pages once rendered (see [Caching](caching.md)), resizes images,
and runs `proxy.ts`. Start it with `synreact start`, or `node dist/server/index.js`. It is
a folder to copy: sharp, which it needs for images, is inside it.

Set `PORT` (default 3000) and `HOST` (default 0.0.0.0).

`proxy.ts` and `load` have 10 seconds to answer a request, and `SYNREACT_LOAD_TIMEOUT` sets another time, in
milliseconds. After that the visitor gets an empty page with status 500, and the browser runs the page itself.

On `SIGTERM` or `SIGINT`, as from `docker stop`, it takes no new requests, answers those it has, and exits.

It prints a line for each request, once the answer is sent, with its status and the time it took. The query is left
out, as it can carry tokens:

```
 GET /products/1 200 in 12ms
```

It sends text compressed to a browser that takes it: the built scripts and styles as brotli or gzip, made by the
build, and pages and the text files of `public/` as gzip. A proxy in front of it can pass that on, and need not
compress again. An export is not compressed: its host does that.

Built files are cached for good, as their names change with their content. The browser asks about a file of `public/`
each time, and gets it again only once it has changed. Video, sound and other files that are not text are sent in
parts when a browser asks, so a player can skip ahead.

## Export to the web: `synreact export`

`dist/static` holds plain files for any file host. Every page with a known address is
rendered to HTML, with its `load` data in it. The dynamic pages:

- an address in `staticParams` gets its own HTML file,
- any other address gets the app, and the browser runs `load` and shows the page.

A page left to the browser gets a file too, if its address has no parameter: the app, with the code of that page named
so that the browser fetches it at once.

A host must send that app for addresses it has no file for. SynReact writes no config for any host.
It writes `dist/routes.json`, beside the folder so that it is not served, and a host's rules are
made from it:

```
{
  "shell": "/_shell.html",
  "notFound": "/404.html",
  "assets": "/_synreact/",
  "headers": { "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", "x-frame-options": "SAMEORIGIN" },
  "routes": [{ "pattern": "/products/[id]", "headers": { "x-frame-options": "DENY" } }]
}
```

For a URL, a host answers the file of that name, then the same name with `.html`. If neither
exists and a route's `pattern` matches the URL, it answers `shell` with status 200. Any other URL gets
`notFound` with status 404, and so does a missing file under `assets`. The patterns are in priority
order, and are written as the folders of `app/` are, so `[id]` is one segment and `[...slug]` is
the rest. The host sends the top `headers` with every answer (see
[Security headers](headers.md#security-headers)). Those of a route are its fixed headers, and win over the same
name at the top, in upper or lower case.
`404.html` is the app too, and works where a host only has a 404 page.

`synreact preview` serves the folder, to look at it first.

Only `static` pages are rendered at build time, as an export has no server. A `server` page is
left to the browser, and `synreact export` lists each route with its mode. A `static` page whose
`load` fetches a path such as `/items` needs `apiBase` to be a full URL, or the build stops.
See [Render modes](data.md#render-modes).

## Export to an app: `synreact export --target android|ios|windows`

`dist/app` holds the web files for a native shell, with `platform` set to the target. Its
pages all render in the browser. It has no server, so `proxy.ts` stops it, as in any export.
Beside a Tauri project (`synreact add`), `export --target` goes on to make the installable app. See [Apps](apps.md).
