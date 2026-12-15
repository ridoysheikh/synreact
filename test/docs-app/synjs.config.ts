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
