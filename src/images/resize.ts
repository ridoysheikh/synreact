import { createHash } from 'node:crypto'
import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { publicPath } from '../paths.ts'
import { fileIn } from '../server.ts'
import {
  candidates, defaultQuality, isRemote, resizable, urlPath, variantFile, widest, widths, type ImageSettings, type Size,
} from './url.ts'

export type ResizeOptions = {
  // Folders a local image may be read from.
  roots: string[]
  // Remote hosts that may be read from.
  hosts: string[]
  quality?: number
  cacheDir: string
  cacheLimit?: number
}

const largest = 20 * 1024 * 1024
const pixels = 50_000_000
const redirects = 3
const day = 24 * 60 * 60 * 1000

class Refused extends Error {
  status: number
  constructor(status: number) {
    super(`Refused with ${status}`)
    this.status = status
  }
}

// Runs `parallel` at once, lets `most` wait, and turns the rest away.
export function queue(parallel: number, most: number) {
  let running = 0
  const waiting: (() => void)[] = []
  return async <T>(work: () => Promise<T>) => {
    if (running < parallel) running++
    else if (waiting.length < most) await new Promise<void>((go) => waiting.push(go))
    else throw new Refused(503)
    try {
      return await work()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }
}

// Loaded at the first image, so that a site without any pays nothing.
let loaded: Promise<typeof import('sharp').default> | undefined
const loadSharp = () =>
  (loaded ??= import('sharp').then(({ default: sharp }) => {
    sharp.cache(false)
    sharp.concurrency(1)
    return sharp
  }))

async function open(input: string | Buffer) {
  const sharp = await loadSharp()
  return sharp(input, { limitInputPixels: pixels })
}

async function toWebp(input: string | Buffer, size: Size, quality = defaultQuality) {
  return (await open(input))
    .autoOrient()
    .resize({ width: size === 'full' ? widest : size, withoutEnlargement: true })
    .webp({ quality })
    .toBuffer()
}

// The decoder is only given the formats that are resized.
function known(start: Buffer) {
  const at = (from: number, text: string) => start.toString('latin1', from, from + text.length) === text
  return at(0, '\x89PNG') || at(0, '\xff\xd8\xff') || (at(0, 'RIFF') && at(8, 'WEBP')) || (at(4, 'ftyp') && at(8, 'avi'))
}

function startOf(file: string) {
  const start = Buffer.alloc(16)
  const handle = fs.openSync(file, 'r')
  try {
    fs.readSync(handle, start)
  } finally {
    fs.closeSync(handle)
  }
  return start
}

// Every step of the way must be an allowed host.
async function download(url: URL, hosts: string[]) {
  const signal = AbortSignal.timeout(10_000)
  for (let hop = 0; hop <= redirects; hop++) {
    if (!/^https?:$/.test(url.protocol) || !hosts.includes(url.hostname)) throw new Refused(403)
    const response = await fetch(url, { redirect: 'manual', signal }).catch(() => {
      throw new Refused(502)
    })
    const to = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && to) {
      await response.body?.cancel()
      url = new URL(to, url)
      continue
    }
    if (!response.ok || !response.body) throw new Refused(502)
    const chunks: Uint8Array[] = []
    let length = 0
    for await (const chunk of response.body) {
      if ((length += chunk.length) > largest) throw new Refused(413)
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }
  throw new Refused(502)
}

function diskCache(dir: string, limit: number) {
  let held: number | undefined
  const sizes = () =>
    fs.readdirSync(dir).map((name) => {
      const file = path.join(dir, name)
      const { size, mtimeMs } = fs.statSync(file)
      return { file, size, mtimeMs }
    })
  return {
    read(name: string, maxAge: number) {
      try {
        const file = path.join(dir, name)
        return Date.now() - fs.statSync(file).mtimeMs < maxAge ? fs.readFileSync(file) : undefined
      } catch {
        return undefined
      }
    },
    write(name: string, data: Buffer) {
      fs.mkdirSync(dir, { recursive: true })
      held ??= sizes().reduce((sum, f) => sum + f.size, 0)
      fs.writeFileSync(path.join(dir, name), data)
      held += data.length
      if (held <= limit) return
      // Down to four fifths, so that not every write has to look through the folder.
      for (const { file, size } of sizes().sort((a, b) => a.mtimeMs - b.mtimeMs)) {
        if (held <= limit * 0.8) break
        fs.rmSync(file, { force: true })
        held -= size
      }
    },
  }
}

export function imageHandler({ roots, hosts, quality = defaultQuality, cacheDir, cacheLimit = 500 * 1024 * 1024 }: ResizeOptions) {
  const cache = diskCache(cacheDir, cacheLimit)
  const limited = queue(2, 100)
  // Requests for the same thing at once make it once.
  const making = new Map<string, Promise<Buffer>>()
  let toldOfCache = false

  // What names one version of an image, and how to get it.
  function source(src: string) {
    if (isRemote(src)) {
      const url = URL.parse(src, 'https://localhost')
      if (!url || !/^https?:$/.test(url.protocol)) throw new Refused(400)
      if (!hosts.includes(url.hostname)) throw new Refused(403)
      return { key: src, built: false, maxAge: day, input: () => download(url, hosts) }
    }
    if (!src.startsWith('/') || !resizable(src)) throw new Refused(400)
    const file = roots.map((root) => fileIn(path.resolve(root), urlPath(src))).find((f) => f !== undefined)
    if (!file) throw new Refused(404)
    const { mtimeMs, size } = fs.statSync(file)
    // By the file, so that no other way of writing its address makes it again.
    return { key: `${file} ${mtimeMs} ${size}`, built: urlPath(src).startsWith(publicPath), maxAge: Infinity, input: async () => file }
  }

  async function resized({ key, maxAge, input }: ReturnType<typeof source>, size: Size) {
    const name = `${createHash('sha256').update(JSON.stringify([key, size, quality])).digest('hex')}.webp`
    const kept = cache.read(name, maxAge)
    if (kept) return kept
    let made = making.get(name)
    if (!made) {
      made = limited(async () => {
        const image = await input()
        if (!known(typeof image === 'string' ? startOf(image) : image.subarray(0, 16))) throw new Refused(415)
        const data = await toWebp(image, size, quality)
        try {
          cache.write(name, data)
        } catch (error) {
          if (!toldOfCache) console.error('Resized images are not kept:', (error as Error).message)
          toldOfCache = true
        }
        return data
      }).finally(() => making.delete(name))
      making.set(name, made)
    }
    return made
  }

  return async (req: http.IncomingMessage, res: http.ServerResponse) => {
    const query = new URL(req.url!, 'http://localhost').searchParams
    const src = query.get('url')
    const asked = query.get('w')
    const size: Size | undefined = asked === 'full' ? asked : widths.find((w) => String(w) === asked)
    try {
      if (!src || !size) throw new Refused(400)
      const found = source(src)
      const data = await resized(found, size)
      res.writeHead(200, {
        'content-type': 'image/webp',
        'content-length': data.length,
        // A name under the public path changes with its content.
        'cache-control': found.built ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
        'x-content-type-options': 'nosniff',
      })
      res.end(data)
    } catch (error) {
      if (!(error instanceof Refused)) throw error
      res.writeHead(error.status).end()
    }
  }
}

const imagesIn = (dir: string) =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(resizable).map((f) => f.split(path.sep).join('/'))
    : []

async function widthOf(file: string) {
  try {
    return (await (await open(file)).metadata()).autoOrient.width
  } catch (error) {
    throw new Error(`${file}: ${(error as Error).message}`)
  }
}

// Each image of public/, by its address, for a build that has no server to ask.
export async function publicImages(dir: string) {
  const files: ImageSettings['files'] = {}
  for (const name of imagesIn(dir)) {
    const file = path.join(dir, name)
    const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 8)
    files[urlPath(`/${name.replace(/[%?#]/g, encodeURIComponent)}`)] = [await widthOf(file), hash]
  }
  return files
}

// Makes every size a page of `site` may ask for, two at a time.
export async function buildVariants(site: string, { files, quality }: ImageSettings) {
  const imported = imagesIn(path.join(site, publicPath)).map((name) => ({ src: `${publicPath}${name}`, hash: undefined }))
  const published = Object.entries(files).map(([src, [, hash]]) => ({ src, hash }))
  const limited = queue(2, Infinity)
  const made = [...imported, ...published].map(({ src, hash }) =>
    limited(async () => {
      const file = path.join(site, decodeURIComponent(src))
      for (const { size } of candidates(await widthOf(file))) {
        const target = path.join(site, decodeURIComponent(variantFile(src, size, hash)))
        fs.mkdirSync(path.dirname(target), { recursive: true })
        fs.writeFileSync(target, await toWebp(file, size, quality))
      }
    }),
  )
  const failed = (await Promise.allSettled(made)).find((r) => r.status === 'rejected')
  if (failed) throw failed.reason
}
