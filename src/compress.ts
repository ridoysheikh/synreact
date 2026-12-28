import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { pipeline, type Readable, type Transform } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { promisify } from 'node:util'
import zlib from 'node:zlib'
import { compressible, typeOf } from './content-types.ts'
import { queue } from './queue.ts'

// Less than this gains nothing.
const least = 1024
// By size, smallest first.
const endings = { br: '.br', gzip: '.gz' }
type Coding = keyof typeof endings

const sizeOf = (file: string) => fs.statSync(file, { throwIfNoEntry: false })?.size

function accepts({ headers }: http.IncomingMessage, coding: Coding) {
  return String(headers['accept-encoding'] ?? '').toLowerCase().split(',').some((part) => {
    const [name, ...rules] = part.split(';').map((text) => text.trim())
    return name === coding && !rules.some((rule) => /^q=0(\.0*)?$/.test(rule))
  })
}

// Says in the answer, once it has its other headers, whether its text goes as gzip.
function asGzip(req: http.IncomingMessage, res: http.ServerResponse) {
  res.appendHeader('vary', 'accept-encoding')
  if (res.hasHeader('content-encoding') || !accepts(req, 'gzip')) return false
  res.setHeader('content-encoding', 'gzip')
  return true
}

// A page is all in memory by now, and takes far longer to render than to compress. Compressing it in a stream
// or on another thread took a third more memory at the peak.
export async function sendPage(req: http.IncomingMessage, res: http.ServerResponse, page: Readable) {
  if (!asGzip(req, res)) return pipeline(page, res, () => {})
  res.end(zlib.gzipSync(await buffer(page)))
}

// The file to send in place of `file`, and what to send it through. `built` files were made ready by the build.
export function compressed(req: http.IncomingMessage, res: http.ServerResponse, file: string, built: boolean) {
  const as = (name: string, through: Transform[] = []) => ({ file: name, through })
  if (!compressible(typeOf(file)) || (sizeOf(file) ?? 0) < least) return as(file)
  if (!built) return as(file, asGzip(req, res) ? [zlib.createGzip()] : [])
  res.appendHeader('vary', 'accept-encoding')
  const coding = (['br', 'gzip'] as const).find((name) => accepts(req, name) && sizeOf(file + endings[name]) !== undefined)
  if (!coding) return as(file)
  res.setHeader('content-encoding', coding)
  return as(file + endings[coding])
}

const brotli = promisify<zlib.InputType, zlib.BrotliOptions, Buffer>(zlib.brotliCompress)
const gzip = promisify<zlib.InputType, zlib.ZlibOptions, Buffer>(zlib.gzip)

// Puts a `.br` and a `.gz` beside each text file.
export async function precompress(dir: string) {
  const files = fs
    .readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((name) => path.join(dir, name))
    .filter((file) => compressible(typeOf(file)) && sizeOf(file)! >= least)
  // Two at a time: each holds a file and the encoder's memory.
  const limited = queue(2, Infinity)
  await Promise.all(
    files.map((file) =>
      limited(async () => {
        const data = fs.readFileSync(file)
        // The best quality takes twice the time of this one, for 2 percent.
        const params = { [zlib.constants.BROTLI_PARAM_QUALITY]: 10, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length }
        fs.writeFileSync(file + endings.br, await brotli(data, { params }))
        fs.writeFileSync(file + endings.gzip, await gzip(data, { level: 9 }))
      }),
    ),
  )
}
