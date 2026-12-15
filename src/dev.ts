import fs from 'node:fs'
import path from 'node:path'
import { clientFiles, findRoot, writeEntry } from './build.ts'
import { serveBundle } from './bundler.ts'
import { loadConfig, publicPath } from './config.ts'
import { htmlPage } from './html.ts'
import { startServer } from './server.ts'

export async function startDev(projectDir: string, port = 0) {
  const outDir = path.join(projectDir, '.synjs/dev', publicPath)
  // Files the browser has asked for. Only these are compiled.
  const seen = new Set<string>()
  const patternsNow = () => writeEntry(projectDir, { seen }).routes.map((r) => r.pattern)
  let patterns = patternsNow()
  const { apiBase } = await loadConfig(projectDir)
  const bundler = await serveBundle({ projectDir, rootDir: findRoot(projectDir), outDir, apiBase })

  let html = ''
  function page() {
    try {
      html = htmlPage(clientFiles(outDir))
    } catch {
      // The bundler is rewriting its stats; the last page still works.
    }
    return html
  }

  let timer: NodeJS.Timeout | undefined
  // Waits a little, so that files asked for or saved together make one rebuild.
  function refresh() {
    clearTimeout(timer)
    timer = setTimeout(() => {
      try {
        patterns = patternsNow()
      } catch (error) {
        console.error((error as Error).message)
      }
    }, 50)
  }
  function compile(file: string) {
    seen.add(file)
    refresh()
  }

  const server = await startServer({
    dir: path.join(projectDir, 'public'),
    patterns: () => patterns,
    port,
    dev: { upstream: bundler.port, html: page, compile },
  }).catch(async (error) => {
    await bundler.close()
    throw error
  })

  const watcher = fs.watch(path.join(projectDir, 'app'), { recursive: true }, refresh)

  async function close() {
    clearTimeout(timer)
    watcher.close()
    server.close()
    await bundler.close()
  }
  return { port: server.port, close }
}
