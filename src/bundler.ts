import { build, serve } from '@utoo/pack'
import { publicPath, type Platform } from './config.ts'

export type BundleOptions = {
  projectDir: string
  rootDir: string
  outDir: string
  platform?: Platform
  apiBase?: string
  dev?: boolean
}

// Apart, so that a build does not overwrite the entry of a running dev server.
export const entryFile = (dev = false) => (dev ? '.synjs/dev/entry.tsx' : '.synjs/entry.tsx')

function options({ outDir, platform = 'web', apiBase = '', dev = false }: BundleOptions) {
  return {
    dev,
    config: {
      mode: dev ? ('development' as const) : ('production' as const),
      entry: [{ name: 'client', import: `./${entryFile(dev)}` }],
      output: { path: outDir, publicPath, clean: true },
      define: {
        'process.env.SYNJS_PLATFORM': JSON.stringify(platform),
        'process.env.SYNJS_API_BASE': JSON.stringify(apiBase),
      },
      sourceMaps: dev,
      stats: true,
      devServer: { hot: true },
      persistentCaching: dev,
    },
  }
}

export const buildBundle = (o: BundleOptions) => build(options(o), o.projectDir, o.rootDir)

export const serveBundle = (o: BundleOptions) =>
  serve(options({ ...o, dev: true }), o.projectDir, o.rootDir, {
    port: 0,
    returnHandle: true,
    handleSignals: false,
    logServerInfo: false,
  })
