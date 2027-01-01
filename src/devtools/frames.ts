import { codeFrameColumns } from '@babel/code-frame'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import { SourceMap } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { publicPath } from '../paths.ts'
import type { Frame, Traced, TracedFrame } from '../runtime/devtools/stack.ts'

export type Dirs = { rootDir: string; projectDir: string; outDir: string }

const inside = (dir: string, file: string) => file.startsWith(dir + path.sep)
const framework = path.resolve(import.meta.dirname, '..')

// The chunk a frame's address is of, and the line in it.
async function written({ file = '', line = 1 }: Frame, outDir: string) {
  const url = URL.parse(file)
  if (!url?.pathname.startsWith(publicPath)) return
  // Without a slash at its end.
  const dir = path.resolve(outDir)
  const chunk = path.join(dir, decodeURIComponent(url.pathname.slice(publicPath.length)))
  if (!inside(dir, chunk)) return
  // A hot-updated module has lines of its own. The chunk was written again with it, so they are found there.
  const id = url.searchParams.get('id')
  if (id === null) return { chunk, line }
  const header = `${JSON.stringify(decodeURIComponent(id))},(`
  const start = (await fsp.readFile(chunk, 'utf8')).split('\n').findIndex((text) => /^(\}\),)?"/.test(text) && text.includes(header))
  return start < 0 ? undefined : { chunk, line: start + line }
}

// The bundler writes sources from the project's folder, although their paths start at the root's.
export function sourceFile(source: string, { rootDir, projectDir }: Pick<Dirs, 'rootDir' | 'projectDir'>) {
  if (!source.startsWith('file:')) return
  const file = fileURLToPath(source)
  if (inside(projectDir, file)) {
    const fromRoot = path.join(rootDir, path.relative(projectDir, file))
    if (fs.existsSync(fromRoot)) return fromRoot
  }
  return fs.existsSync(file) ? file : undefined
}

// A file a request names, if it is one of the project's.
export function ownFile(name: string, rootDir: string) {
  const file = path.resolve(rootDir, name)
  if (!inside(rootDir, file) || file.includes(`${path.sep}node_modules${path.sep}`)) return
  // Not through a link to somewhere else.
  const real = fs.existsSync(file) ? fs.realpathSync(file) : undefined
  return real && inside(fs.realpathSync(rootDir), real) && fs.statSync(real).isFile() ? file : undefined
}

function codeAround(file: string, line: number, column: number) {
  const source = fs.readFileSync(file, 'utf8')
  // A minified file has nothing to show.
  if (source.length > 1_000_000) return
  return codeFrameColumns(source, { start: { line, column } }, { linesAbove: 3, linesBelow: 3, forceColor: true })
}

// The maps are large, so they are read when an error is shown, one at a time, and not kept.
export async function traceFrames(frames: Frame[], dirs: Dirs): Promise<Traced> {
  const maps = new Map<string, SourceMap | undefined>()
  const mapOf = async (chunk: string) => {
    if (!maps.has(chunk))
      maps.set(chunk, await fsp.readFile(`${chunk}.map`, 'utf8').then((text) => new SourceMap(JSON.parse(text)), () => undefined))
    return maps.get(chunk)
  }
  async function trace(frame: Frame): Promise<TracedFrame> {
    const lost = { ...frame, ignored: Boolean(frame.file), own: false }
    const at = await written(frame, dirs.outDir).catch(() => undefined)
    const map = at && (await mapOf(at.chunk))
    if (!at || !map) return lost
    const found = map.findEntry(at.line - 1, Math.max(0, (frame.column ?? 1) - 1))
    // The closest entry before is given, also when it is of an earlier line.
    if (!('originalSource' in found) || !found.originalSource || found.generatedLine !== at.line - 1) return lost
    const place = { name: frame.name, line: found.originalLine + 1, column: found.originalColumn + 1 }
    const file = sourceFile(found.originalSource, dirs)
    if (!file) return { ...place, file: found.originalSource.replace(/^\w+:\/+/, ''), ignored: true, own: false }
    const own = !inside(framework, file) && ownFile(file, dirs.rootDir) !== undefined
    return { ...place, file: path.relative(dirs.projectDir, file).split(path.sep).join('/'), ignored: !own, own }
  }
  const traced: TracedFrame[] = []
  for (const frame of frames.slice(0, 50)) traced.push(await trace(frame))
  // `Array.map`, say, belongs to what called it.
  for (let i = traced.length - 2; i >= 0; i--) if (!traced[i]!.file) traced[i]!.ignored = traced[i + 1]!.ignored
  const at = traced.findIndex((frame) => frame.own)
  if (at < 0) return { frames: traced }
  const { file, line, column } = traced[at]!
  return { frames: traced, at, code: codeAround(path.resolve(dirs.projectDir, file!), line!, column!) }
}
