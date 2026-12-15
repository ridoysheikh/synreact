# Config

`synjs.config.ts` beside `app/`. Every field is optional, and so is the file.

```ts title="synjs.config.ts"
import { defineConfig } from 'synjs/config'

export default defineConfig({
  // Needed for apps, see Apps. The id is a domain that is yours, written backwards.
  app: { id: 'com.example.shop', name: 'Shop' },
  // Where `fetch('/items')` in `load` goes when the server renders.
  apiBase: 'https://api.example.test',
  images: { remoteHosts: ['images.example.test'], quality: 75 },
  // Lets a static build go on although proxy.server.ts exists, which it leaves out.
  static: { ignoreServerProxy: true },
})
```

| Field | Meaning |
|---|---|
| `app.id`, `app.name` | The app's id, and its name on the device, used when `synjs add` makes the app. See [Apps](apps.md) |
| `apiBase` | The address `fetch('/path')` in `load` goes to. The browser asks the same address |
| `images.remoteHosts` | Hosts whose pictures may be resized. By host name: any port, and plain http |
| `images.quality` | WebP quality, 1 to 100 |
| `static.ignoreServerProxy` | Builds without a server although `proxy.server.ts` exists |

## Files

| File | Purpose |
|---|---|
| `app/**/page.tsx` | Pages |
| `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx` | See [Routing](routing.md) |
| `proxy.ts`, `proxy.server.ts` | See [Proxy](proxy.md) |
| `public/` | Files served as they are. `index.html` and `_synjs` are reserved, and so are `404.html` and `_shell.html` in a static build |
| `postcss.config.json` | PostCSS plugins, such as Tailwind |
