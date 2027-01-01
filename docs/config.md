# Config

`synreact.config.ts` beside `app/`. Every field is optional, and so is the file.
`dev` reads it when it starts.

```ts title="synreact.config.ts"
import { defineConfig } from 'synreact/config'

export default defineConfig({
  // For `<html lang>`, on every page that does not say another.
  lang: 'en',
  // Needed for apps, see Apps. The id is a domain that is yours, written backwards.
  app: { id: 'com.example.shop', name: 'Shop', entry: '/home' },
  // Where `fetch('/items')` in `load` goes when the server renders.
  apiBase: 'https://api.example.test',
  images: { remoteHosts: ['images.example.test'], quality: 75 },
  // Lets an export go on although proxy.ts exists, which it leaves out.
  export: { ignoreProxy: true },
})
```

| Field | Meaning |
|---|---|
| `lang` | The language of the pages, for `<html lang>`. `en` if not set. A layout or page can set another in its [`meta`](data.md#meta) |
| `app.id`, `app.name` | The app's id, and its name on the device, used when `synreact add` makes the app. See [Apps](apps.md) |
| `app.entry` | The page an app opens on, when `/` is not one of its pages |
| `apiBase` | The address `fetch('/path')` in `load` goes to. The browser asks the same address |
| `images.remoteHosts` | Hosts whose pictures may be resized. By host name: any port, and plain http |
| `images.quality` | WebP quality, 1 to 100 |
| `securityHeaders` | `false` leaves out the [security headers](headers.md#security-headers) every answer has |
| `browserToTerminal` | What `synreact dev` prints of the page's console: `'warn'` for warnings and errors, which is the default, `'error'` for errors only, `true` for everything, `false` for nothing |
| `export.ignoreProxy` | Exports although `proxy.ts` exists, which an export leaves out |

## Files

| File | Purpose |
|---|---|
| `app/**/page.tsx` | Pages |
| `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `loader.tsx` | See [Routing](routing.md) |
| `proxy.ts` | See [Proxy](proxy.md) |
| `public/` | Files served as they are. `index.html` and `_synreact` are reserved, and so are `404.html` and `_shell.html` in a static build |
| `postcss.config.json` | PostCSS plugins, such as Tailwind |
