import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, serve } from './pack/cjs/index.js'
import { publicPath, type Platform } from './config.ts'
import type { ImageSettings } from './images/url.ts'
import type { SiteSettings } from './settings.ts'

export type BundleOptions = {
  projectDir: string
  rootDir: string
  outDir: string
  platform?: Platform
  apiBase?: string
  images: ImageSettings
  site: SiteSettings
  dev?: boolean
  // Dev only, for the dev tools in the page.
  devtools?: { log: 'warn' | 'error' | boolean; version: string }
  // Where to write the server bundle, if there is to be one.
  serverDir?: string
}

// Apart, so that a build does not overwrite the entry of a running dev server.
export const entryFile = (dev = false, side: 'browser' | 'server' = 'browser') =>
  `.synreact/${dev ? 'dev/' : ''}${side === 'server' ? 'server' : 'entry'}.tsx`

// In dev Node loads React itself, once, so it is not built and loaded again at every change.
const nodeModules = ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/server']

// Importing an image gives its address and size. Packages, `url()` in CSS and `?url` keep the address.
const imageRules = {
  '*.{png,jpg,jpeg,gif,webp,avif,svg}': {
    loaders: [fileURLToPath(new URL(`./images/loader${path.extname(import.meta.filename)}`, import.meta.url))],
    as: '*.js',
    condition: { all: [{ not: 'foreign' as const }, { not: { query: /^\?(synreact-asset|url)$/ } }] },
  },
}

function options({ outDir, platform = 'web', apiBase = '', images, site, dev = false, serverDir, devtools }: BundleOptions) {
  return {
    dev,
    config: {
      mode: dev ? ('development' as const) : ('production' as const),
      entry: [{ name: 'client', import: `./${entryFile(dev)}` }],
      ...(serverDir && {
        server: {
          entry: [{ name: 'server', import: `./${entryFile(dev, 'server')}` }],
          output: { path: serverDir },
          // sharp is native code, which cannot be bundled.
          externals: Object.fromEntries(['sharp', ...(dev ? nodeModules : [])].map((name) => [name, `commonjs ${name}`])),
        },
      }),
      output: { path: outDir, publicPath, clean: true },
      module: { rules: imageRules },
      define: {
        'process.env.SYNREACT_PLATFORM': JSON.stringify(platform),
        'process.env.SYNREACT_API_BASE': JSON.stringify(apiBase),
        'process.env.SYNREACT_SITE': JSON.stringify(JSON.stringify(site)),
        'process.env.SYNREACT_IMAGE_MODE': JSON.stringify(images.mode),
        'process.env.SYNREACT_IMAGE_HOSTS': JSON.stringify(JSON.stringify(images.hosts)),
        'process.env.SYNREACT_IMAGES': JSON.stringify(JSON.stringify(images.files)),
        'process.env.SYNREACT_IMAGE_QUALITY': JSON.stringify(String(images.quality ?? '')),
        ...(devtools && { 'process.env.SYNREACT_DEVTOOLS': JSON.stringify(JSON.stringify(devtools)) }),
      },
      sourceMaps: dev,
      stats: true,
      devServer: { hot: true },
      persistentCaching: dev,
    },
  }
}

export const buildBundle = (o: BundleOptions) => build(options(o), o.projectDir, o.rootDir)

// The bundler warns when the port it is given is taken, and 0 always is.
const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = net.createServer().once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as net.AddressInfo
      probe.close(() => resolve(port))
    })
  })

// `tracing: false` keeps the bundler's own progress lines out of the terminal.
export const serveBundle = async (o: BundleOptions) =>
  serve({ ...options({ ...o, dev: true }), tracing: false }, o.projectDir, o.rootDir, {
    port: await freePort(),
    returnHandle: true,
    handleSignals: false,
    logServerInfo: false,
  })
