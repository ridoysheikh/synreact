import { defineConfig } from 'synreact/config'

export default defineConfig({
  // For `<html lang>`, on every page that does not say another.
  lang: 'en',
  // Needed for apps, see Apps. The id is a domain that is yours, written backwards.
  app: { id: 'com.example.shop', name: 'Shop', entry: '/home' },
  // Where `fetch('/items')` in `load` goes when the server renders.
  apiBase: 'https://api.example.test',
  images: { remoteHosts: ['images.example.test'], quality: 75, revalidate: 3600, cacheMB: 200 },
  // How long a server keeps a `static` page, and how many.
  pages: { revalidate: 60, max: 500 },
  // Lets an export go on although proxy.ts exists, which it leaves out.
  export: { ignoreProxy: true },
})
