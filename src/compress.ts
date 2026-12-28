import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { pipeline, Readable, type Transform } from 'node:stream'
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

// One gzip stream of parts that are each compressed whole. An encoder kept open for every answer that waits for its
// next part doubled the memory at the peak.
async function* gzipParts(parts: AsyncIterable<string>) {
  let sum = 0
  let size = 0
  let header = Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 3])
  for await (const part of parts) {
    const data = Buffer.from(part)
    sum = zlib.crc32(data, sum)
    size += data.length
    yield Buffer.concat([header, zlib.deflateRawSync(data, { finishFlush: zlib.constants.Z_SYNC_FLUSH })])
    header = Buffer.alloc(0)
  }
  const trailer = Buffer.alloc(8)
  trailer.writeUInt32LE(sum)
  trailer.writeUInt32LE(size % 2 ** 32, 4)
  yield Buffer.concat([header, zlib.deflateRawSync(''), trailer])
}

// A page whose parts come one by one: each goes out as it comes.
export function sendParts(req: http.IncomingMessage, res: http.ServerResponse, parts: AsyncIterable<string>) {
  pipeline(Readable.from(asGzip(req, res) ? gzipParts(parts) : parts), res, () => {})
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
