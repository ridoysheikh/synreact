import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import v8 from 'node:v8'
import { moduleName, type Stats } from './assets.ts'
import { findRoot, imageSettings, isProxyFile, readStats, writeEntry } from './build.ts'
import { entryFile, serveBundle } from './bundler.ts'
import { loadConfig, publicPath, type Platform } from './config.ts'
import { htmlPage, shells } from './html.ts'
import { imageHandler, imageLimits } from './images/resize.ts'
import { devHandlers } from './devtools/handlers.ts'
import { logRequest } from './requests.ts'
import { loadServer } from './load-server.ts'
import type { Visit } from './render/register.ts'
import { specifierFor } from './routes/generate.ts'
import { matchRoute } from './routes/match.ts'
import {
  headers, loadTimeout, renderedPage, requestHeaders, requestURL, within,
} from './serve.ts'
import { startServer } from './server.ts'
import { securityHeaders, siteSettings } from './settings.ts'
import { ownVersion } from './title.ts'

// Else V8 keeps every server bundle it has compiled.
v8.setFlagsFromString('--no-compilation-cache')

// How long a request waits for its page to be built.
const buildLimit = 5000

// Reads a build output again only after it was written.
function latest<T>(file: string, read: () => T) {
  let stamp = ''
  let value: T | undefined
  return () => {
    try {
      const { mtimeMs, size } = fs.statSync(file)
      if (stamp !== `${mtimeMs} ${size}`) {
        value = read()
        stamp = `${mtimeMs} ${size}`
      }
    } catch {
      // Not written yet, half written, or broken. The last one still works.
    }
    return value
  }
}

// The bundler's updates leave out the code of any chunk it has built, lazy ones too, as if the
// page had it. A page without them reloads when another one comes to import that code.
function devScripts({ entrypoints, chunks }: Stats) {
  const initial = entrypoints.client.chunks
  // The other entries are workers. The script named after one starts it, and in a page it would run there.
  const starts = (f: string) => f.slice(0, -'.js'.length) in entrypoints
  const lazy = chunks.flatMap((c) => c.files).filter((f) => f.endsWith('.js') && !initial.includes(f) && !starts(f))
  return [...initial, ...new Set(lazy)]
}

export async function startDev(projectDir: string, port = 0, platform: Platform = 'web') {
  // Open to the network, to try a page on a phone. `HOST=localhost` keeps it to this machine.
  const host = process.env.HOST ?? '0.0.0.0'
  const rootDir = findRoot(projectDir)
  const devDir = path.join(projectDir, '.synreact/dev')
  const outDir = path.join(devDir, publicPath)
  const serverDir = path.join(devDir, 'server')
  const entryDir = path.dirname(path.join(projectDir, entryFile(true)))
  // Files that have been asked for. Only these are compiled.
  const seen = new Set<string>()
  const config = await loadConfig(projectDir)
  const entry = platform === 'web' ? undefined : config.app?.entry
  function writeEntries() {
    writeEntry(projectDir, { seen, side: 'server', platform, entry })
    return writeEntry(projectDir, { seen, platform, entry })
  }
  let scan = writeEntries()
  const site = siteSettings(config)
  const images = imageSettings(config, 'server')
  let bundler: Awaited<ReturnType<typeof serveBundle>> | undefined
  let starting: ReturnType<typeof serveBundle> | undefined

  const client = latest(path.join(outDir, 'stats.json'), () => {
    const stats = readStats(outDir)
    return { scripts: devScripts(stats), modules: new Set(stats.modules.map((m) => m.name)) }
  })
  const server = latest(path.join(serverDir, 'server.js'), () => loadServer(serverDir))

  let timer: NodeJS.Timeout | undefined
  // Waits a little, so that files asked for or saved together make one rebuild.
  function flush() {
    clearTimeout(timer)
    timer = undefined
    try {
      scan = writeEntries()
    } catch (error) {
      console.error((error as Error).message)
    }
  }
  function refresh() {
    clearTimeout(timer)
    timer = setTimeout(flush, 50)
  }
  // The engine starts when a page is first asked for. Until then dev is up at once, and holds little.
  function start() {
    if (starting) return starting
    // So that the first build has the page it was asked for.
    if (timer) flush()
    const devtools = { log: config.browserToTerminal ?? 'warn', version: ownVersion() }
    starting = serveBundle({ projectDir, rootDir, outDir, platform, apiBase: config.apiBase, images, site, serverDir, devtools })
    starting.then((handle) => (bundler = handle), () => (starting = undefined))
    return starting
  }
  // Until then, the files on disk are those of the build before the last change.
  const settling = () => timer !== undefined || !bundler || bundler.building()
  function compile(file: string) {
    if (seen.has(file)) return
    seen.add(file)
    refresh()
  }

  // The route and the files that the page at a path is made of.
  function routeAt(pathname: string) {
    const found = matchRoute(scan.routes.map((r) => r.pattern), pathname)
    const route = found && scan.routes[found.index]
    const files = (
      route
        ? [...route.layouts, ...route.layoutErrors, route.page, route.loading, route.error, route.notFound]
        : [...scan.layouts, ...scan.layoutErrors, scan.notFound]
    ).filter((file) => file !== undefined)
    const wanted = files.map((file) => specifierFor(entryDir, file))
    wanted.forEach(compile)
    return { route, files, wanted }
  }

  async function page(req: http.IncomingMessage, res: http.ServerResponse) {
    const log = logRequest(req, res)
    const url = requestURL(req)
    let { route } = routeAt(url.pathname)

    const asked = requestHeaders(req)
    let visit: Visit | undefined
    await start()
    // Both bundles, or the browser could not take over what the server rendered.
    for (const end = Date.now() + buildLimit; Date.now() < end && !res.destroyed; await sleep(50)) {
      if (settling()) continue
      const browser = client()
      const bundle = server()
      if (!browser || !bundle) continue
      // A rewrite may lead to a page that is not built yet.
      // It runs once, as a proxy may count, or use up a token.
      visit ??= await within(loadTimeout(), () => bundle.proxy(url, asked)).catch((error) => ({
        proxied: { target: url, stopped: { error }, headers: new Headers() },
      }))
      const there = routeAt(visit.proxied.target.pathname)
      route = there.route
      if (!there.files.every((file) => browser.modules.has(moduleName(rootDir, file)))) continue
      if (!there.wanted.every((file) => bundle.compiled.includes(file))) continue
      log.compiled()
      const assets = { scripts: browser.scripts, styles: {}, preloads: {} }
      const shell = shells(assets, site.lang, await bundle.loader().catch(() => ''))
      return renderedPage((to, signal, headers) => bundle.render(to, signal, headers, { visit }), assets, loadTimeout(), shell)(req, res)
    }
    log.unbuilt()
    const loader = await server()?.loader().catch(() => '')
    res.writeHead(route ? 200 : 404, headers).end(htmlPage(client()?.scripts ?? [], site.lang, loader))
  }

  const httpServer = await startServer({
    dir: path.join(projectDir, 'public'),
    page,
    headers: securityHeaders(site),
    // Imported images are among the built files.
    image: imageHandler({
      roots: [path.join(projectDir, 'public'), devDir],
      cacheDir: path.join(devDir, 'image-cache'),
      hosts: images.hosts,
      quality: images.quality,
      ...imageLimits(site.images),
    }),
    port,
    host,
    dev: {
      files: outDir,
      upgrade(req, socket, head) {
        // A tab left open by an earlier run asks for this before it asks for a page.
        void start().then((handle) => handle.upgrade(req, socket, head), (error) => {
          console.error(error)
          socket.destroy()
        })
      },
      post: {
        ...devHandlers({ rootDir, projectDir, outDir }),
        compile(req, res) {
          compile(requestURL(req).searchParams.get('file') ?? '')
          res.writeHead(204).end()
        },
      },
    },
  })

  let toldOfConfig = false
  const watchers = [
    fs.watch(path.join(projectDir, 'app'), { recursive: true }, refresh),
    fs.watch(projectDir, (_, name) => {
      if (isProxyFile(String(name))) refresh()
      // It is read once, when dev starts.
      if (name !== 'synreact.config.ts' || toldOfConfig) return
      toldOfConfig = true
      console.log(`${name} changed. Start \`synreact dev\` again to apply it.`)
    }),
  ]

  async function close() {
    clearTimeout(timer)
    watchers.forEach((watcher) => watcher.close())
    httpServer.close()
    await (await starting?.catch(() => undefined))?.close()
  }
  return { host, port: httpServer.port, close }
}
