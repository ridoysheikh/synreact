<p align="center"><img src="assets/logo.svg" width="96" height="96" alt="SynReact"></p>

# SynReact

A React framework for the frontend. Pages are files, they render on the server
for SEO and in the browser after that, and the same app builds to a Node server,
to plain static files, or to the web files of a native app.

- Built on Turbopack, so `dev` compiles a page only when it is visited.
- File routes, `load` for data, `proxy.ts` for redirects and rewrites.
- Built-in image optimizer.
- Keeps static pages, fetched data and resized images, and `'no cache'` turns that off for a page.
- The same pages as an Android, iOS or Windows app, through Tauri.
- Static builds handle dynamic routes with ids that are not known when you build.
- Very little to configure. Written in TypeScript.

Built with SynReact: [synlor.com](https://synlor.com).

## Start

```sh
npx synreact create my-app
cd my-app
npm install
npx synreact dev
```

Open <http://localhost:3000>. Edit `app/page.tsx` and save.

| Command | What it does |
|---|---|
| `synreact dev [--port 3000] [--app android\|ios\|windows]` | Dev server, on your network too. Build errors show over the page. With `--app`, in the app on a device (reopen the app to see edits). |
| `synreact build` | A Node server in `dist/server`. Run it with `synreact start`. |
| `synreact export` | Plain files in `dist/static`, for any file host. |
| `synreact add android\|ios\|windows` | The project an app is made from, in `src-tauri/`. |
| `synreact export --target android\|ios\|windows` | The web files in `dist/app`, then the app. |
| `synreact preview [--port 4000]` | Serves `dist/static` to look at it. |

SynReact is on npm as [`synreact`](https://www.npmjs.com/package/synreact).
It needs Node 22.18 or newer (not 23.0 to 23.5).

## Guide

1. [Start](docs/start.md): a project, and what is in it
2. [Routing](docs/routing.md): pages, layouts, loading, errors
3. [Data](docs/data.md): `load`, render modes, `meta` and `staticParams`
4. [Caching](docs/caching.md): pages, `cached()`, images and `'no cache'`
5. [Headers and cookies](docs/headers.md): `headers` and `cookies()`
6. [Browser code and state](docs/state.md): hooks, `createStore` and other libraries
7. [Proxy](docs/proxy.md): redirects and rewrites
8. [Images](docs/images.md): the `Image` component and the optimizer
9. [Builds](docs/builds.md): standalone and export
10. [Apps](docs/apps.md): Android, iOS and Windows
11. [Config](docs/config.md): `synreact.config.ts`

The code in the guide is in [test/docs-app](test/docs-app), and a test keeps the two the same.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for how to set up, what a change has to follow, and how a release is made. Changes by version are in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)
