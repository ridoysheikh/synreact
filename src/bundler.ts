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

export const entryFile = '.synjs/entry.tsx'

function options({ outDir, platform = 'web', apiBase = '', dev = false }: BundleOptions) {
  return {
    dev,
    config: {
      mode: dev ? ('development' as const) : ('production' as const),
      entry: [{ name: 'client', import: `./${entryFile}` }],
      output: { path: outDir, publicPath, clean: true },
      define: {
        'process.env.SYNJS_PLATFORM': JSON.stringify(platform),
        'process.env.SYNJS_API_BASE': JSON.stringify(apiBase),
      },
      sourceMaps: dev,
      stats: true,
      devServer: { hot: true, lazyDynamicImports: true },
    },
  }
}

export const buildBundle = (o: BundleOptions) => build(options(o), o.projectDir, o.rootDir)

export const serveBundle = (o: BundleOptions, onBuild?: () => void) =>
  serve(options({ ...o, dev: true }), o.projectDir, o.rootDir, {
    port: 0,
    returnHandle: true,
    handleSignals: false,
    logServerInfo: false,
    onBuild,
  })
