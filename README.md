# SynJS

A React framework for the frontend. Pages are files, they render on the server
for SEO and in the browser after that, and the same app builds to a Node server,
to plain static files, or to the web files of a native app.

- Built on Turbopack, so `dev` compiles a page only when it is visited.
- File routes, `load` for data, `proxy.ts` for redirects and rewrites.
- Built-in image optimizer.
- The same pages as an Android, iOS or Windows app, through Tauri.
- Static builds handle dynamic routes with ids that are not known when you build.
- Very little to configure. Written in TypeScript.

Built with SynJS: [synlor.com](https://synlor.com).

## Start

```sh
npx synjs create my-app
cd my-app
npm install
npx synjs dev
```

Open <http://localhost:3000>. Edit `app/page.tsx` and save.

| Command | What it does |
|---|---|
| `synjs dev [--port 3000] [--app android\|ios\|windows]` | Dev server. Build errors show over the page. With `--app`, in the app on a device (reopen the app to see edits). |
| `synjs build` | A Node server in `dist/server`. Run it with `synjs start`. |
| `synjs build --static` | Plain files in `dist/static`, for any file host. |
| `synjs add android\|ios\|windows` | The project an app is made from, in `src-tauri/`. |
| `synjs build --app android\|ios\|windows` | The web files in `dist/app`, then the app. |
| `synjs preview [--port 4000]` | Serves `dist/static` to look at it. |

SynJS is not published to npm yet, so `npx synjs` works after its first release.
It needs Node 22.18 or newer (not 23.0 to 23.5).

## Guide

1. [Start](docs/start.md): a project, and what is in it
2. [Routing](docs/routing.md): pages, layouts, loading, errors
3. [Data](docs/data.md): `load`, `meta` and `staticParams`
4. [Proxy](docs/proxy.md): redirects and rewrites
5. [Images](docs/images.md): the `Image` component and the optimizer
6. [Builds](docs/builds.md): server, static and app
7. [Apps](docs/apps.md): Android, iOS and Windows
8. [Config](docs/config.md): `synjs.config.ts`

The code in the guide is in [test/docs-app](test/docs-app), and a test keeps the two the same.
