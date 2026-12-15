import { build, serve } from '@utoo/pack'
import { publicPath, type Platform } from './config.ts'

export type BundleOptions = {
  projectDir: string
  rootDir: string
  outDir: string
  platform?: Platform
  apiBase?: string
  dev?: boolean
  // Where to write the server bundle, if there is to be one.
  serverDir?: string
}

// Apart, so that a build does not overwrite the entry of a running dev server.
export const entryFile = (dev = false, side: 'browser' | 'server' = 'browser') =>
  `.synjs/${dev ? 'dev/' : ''}${side === 'server' ? 'server' : 'entry'}.tsx`

// In dev Node loads React itself, once, so it is not built and loaded again at every change.
const nodeModules = ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/server']

function options({ outDir, platform = 'web', apiBase = '', dev = false, serverDir }: BundleOptions) {
  return {
    dev,
    config: {
      mode: dev ? ('development' as const) : ('production' as const),
      entry: [{ name: 'client', import: `./${entryFile(dev)}` }],
      ...(serverDir && {
        server: {
          entry: [{ name: 'server', import: `./${entryFile(dev, 'server')}` }],
          output: { path: serverDir },
          ...(dev && { externals: Object.fromEntries(nodeModules.map((name) => [name, `commonjs ${name}`])) }),
        },
      }),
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
