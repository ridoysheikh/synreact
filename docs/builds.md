# Builds

One app, three kinds of build. They write to `dist/`.

## Server: `synjs build`

`dist/server` holds a Node server that renders pages on request, resizes images, and runs
`proxy.server.ts`. Start it with `synjs start`, or `node dist/server/index.js`. It is
a folder to copy: sharp, which it needs for images, is inside it.

Set `PORT` (default 3000) and `HOST` (default 0.0.0.0).

## Static: `synjs build --static`

`dist/static` holds plain files for any file host. Every page with a known address is
rendered to HTML, with its `load` data in it. The dynamic pages:

- an address in `staticParams` gets its own HTML file,
- any other address gets the app, and the browser runs `load` and shows the page.

A host must send that app for addresses it has no file for. The build writes what hosts
ask for: `_redirects` (Netlify and Cloudflare Pages), and `dist/nginx.conf` for nginx.
`404.html` is the app too, and works where a host only has a 404 page.

`synjs preview` serves the folder, to look at it first.

A `load` that fetches a path such as `/items` can run at build time, and on a server, only when
`apiBase` is a full URL. Without one, that page is left to the browser.

## App: `synjs build --app android|ios|windows`

`dist/app` holds the web files for a native shell, with `platform` set to the target. Its
pages all render in the browser. It has no server, so `proxy.server.ts` stops it, as in a static build.
Beside a Tauri project (`synjs add`), `build --app` goes on to make the installable app. See [Apps](apps.md).
