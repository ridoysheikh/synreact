import fs from 'node:fs'
import path from 'node:path'
import type { Assets } from './assets.ts'
import { publicPath } from './paths.ts'
import type { Params } from './routes/match.ts'
import { loadTimeout, needsOrigin, pageParts, renderWithin, type ServerBundle } from './serve.ts'

function urlParts(pattern: string, params: Params) {
  return pattern.split('/').filter(Boolean).flatMap((segment) => {
    if (!segment.startsWith('[')) return [segment]
    const name = segment.replace(/^\[+(\.\.\.)?|\]+$/g, '')
    const value = params[name] ?? (segment.startsWith('[[') ? [] : undefined)
    const rest = segment.includes('...')
    const parts = rest ? value : [value]
    const usable =
      Array.isArray(parts) &&
      (rest ? parts.length > 0 || segment.startsWith('[[') : true) &&
      parts.every((p) => typeof p === 'string' && !['', '.', '..'].includes(p) && !/[/\\]/.test(p))
    if (!usable) throw new Error(`${pattern}: staticParams gave ${JSON.stringify(params[name])} for ${name}`)
    return parts as string[]
  })
}

export function outputFile(pattern: string, params: Params) {
  const parts = urlParts(pattern, params)
  if (!parts.length) return 'index.html'
  const file = `${parts.join('/')}.html`
  const taken = ['index.html', '_shell.html', '404.html'].includes(file) || parts[0] === publicPath.replaceAll('/', '')
  if (taken) throw new Error(`${pattern}: staticParams gave a URL the build needs for itself: ${file}`)
  return file
}

// Writes each known URL's page, and returns the fixed routes that got one.
export async function prerender(bundle: ServerBundle, out: string, assets: Assets) {
  const jobs = (await bundle.urls()).map(({ pattern, params }) => ({
    pattern,
    file: outputFile(pattern, params),
    url: new URL(`http://localhost/${urlParts(pattern, params).map((p) => p.replace(/[%?#]/g, encodeURIComponent)).join('/')}`),
  }))
  // Before anything is written.
  const taken = new Set<string>()
  for (const { file } of jobs) {
    if (taken.has(file) || fs.existsSync(path.join(out, file)))
      throw new Error(`${file} would be written twice: by two URLs, or over a file in public/`)
    taken.add(file)
  }

  const written = new Set<string>()
  async function write({ pattern, file, url }: (typeof jobs)[number]) {
    const result = await renderWithin(bundle.render, url, loadTimeout())
    if (result.kind === 'redirect') return console.log(`${url.pathname}: redirects, left to the browser`)
    if (result.kind === 'shell') {
      if (result.needs !== undefined) console.log(`${url.pathname}: ${needsOrigin(result.needs)}`)
      if (!result.error) return
      const error = result.error as Error
      const why = error.cause instanceof Error ? `${error.message}: ${error.cause.message}` : error.message
      throw new Error(`${url.pathname}: ${why}. If the page needs the browser, add \`export const render = 'browser'\``, {
        cause: error,
      })
    }
    if (result.status !== 200) return console.log(`${url.pathname}: not found, no page written`)
    const [before, after] = pageParts(result, assets)
    const target = path.join(out, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, before + (await new Response(result.body).text()) + after)
    if (!pattern.includes('[')) written.add(pattern)
  }

  // A few at a time, so that a large site is not all in memory at once.
  let next = 0
  let failure: unknown
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (!failure && next < jobs.length) await write(jobs[next++]!).catch((error) => (failure ??= error))
    }),
  )
  if (failure) throw failure
  return written
}
