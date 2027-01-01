import { createHash } from 'node:crypto'
import fs from 'node:fs'
import type http from 'node:http'
import path from 'node:path'
import { publicPath } from '../paths.ts'
import { queue, Refused } from '../queue.ts'
import { fileIn } from '../server.ts'
import { siteSettings, type SiteSettings } from '../settings.ts'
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
  // The most bytes kept, and how long a remote picture is fresh, in ms.
  cacheLimit?: number
  maxAge?: number
  // The most pixels it will decode for a request.
  maxPixels?: number
}

const largest = 20 * 1024 * 1024
const pixels = 50_000_000
const redirects = 3

export const imageLimits = ({ revalidate, cacheMB }: SiteSettings['images']) => ({
  maxAge: revalidate * 1000,
  cacheLimit: cacheMB * 1024 * 1024,
})
const defaults = imageLimits(siteSettings({}).images)

// An image that cannot be resized, which the browser is left to load as it is.
class Unsupported extends Error {}

// Loaded at the first image, so that a site without any pays nothing.
let loaded: Promise<typeof import('sharp').default> | undefined
const loadSharp = () =>
  (loaded ??= import('sharp').then(({ default: sharp }) => {
    sharp.cache(false)
    sharp.concurrency(1)
    return sharp
  }))

// Pixels are limited for what visitors can make us read, not for the project's own files.
async function open(input: string | Buffer, limit: number | false = pixels) {
  const sharp = await loadSharp()
  return sharp(input, { limitInputPixels: limit })
}

async function toWebp(input: string | Buffer, size: Size, quality = defaultQuality, limit?: number | false) {
  const image = await open(input, limit)
  if (((await image.metadata()).pages ?? 1) > 1) throw new Unsupported('animated, and resizing would keep one frame')
  return image
    .autoOrient()
    .resize({ width: size === 'full' ? widest : size, withoutEnlargement: true })
    .webp({ quality })
    .toBuffer()
}

// The decoder is only given the formats that are resized.
function isKnown(start: Buffer) {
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
    // Not there, unlike a source that is failing, which may answer again.
    if (response.status === 404 || response.status === 410) throw new Refused(404)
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

export function diskCache(dir: string, limit: number) {
  let held: number | undefined
  const sizes = () =>
    fs.readdirSync(dir).map((name) => {
      const file = path.join(dir, name)
      const { size, mtimeMs } = fs.statSync(file)
      return { file, size, mtimeMs }
    })
  return {
    // When it was made, if it is there and younger than `maxAge`.
    stat(name: string, maxAge: number) {
      const made = fs.statSync(path.join(dir, name), { throwIfNoEntry: false })?.mtimeMs
      return made !== undefined && Date.now() - made < maxAge ? made : undefined
    },
    read(name: string) {
      try {
        return fs.readFileSync(path.join(dir, name))
      } catch {
        return undefined
      }
    },
    write(name: string, data: Buffer) {
      fs.mkdirSync(dir, { recursive: true })
      held ??= sizes().reduce((sum, f) => sum + f.size, 0)
      const file = path.join(dir, name)
      const before = fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0
      // Whole or not there at all, also when the disk fills or another process reads.
      fs.writeFileSync(`${file}.${process.pid}.tmp`, data)
      fs.renameSync(`${file}.${process.pid}.tmp`, file)
      held += data.length - before
      if (held > limit) {
        // Down to four fifths, so that not every write has to look through the folder.
        for (const { file: old, size } of sizes().sort((a, b) => a.mtimeMs - b.mtimeMs)) {
          if (held <= limit * 0.8) break
          fs.rmSync(old, { force: true })
          held -= size
        }
      }
      return fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()
    },
    remove(name: string) {
      const file = path.join(dir, name)
      const size = fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0
      fs.rmSync(file, { force: true })
      if (held !== undefined) held -= size
    },
  }
}

const tagOf = (name: string, made: number) => `"${name.slice(0, 16)}-${Math.floor(made)}"`

export function imageHandler({
  roots, hosts, quality = defaultQuality, cacheDir, cacheLimit = defaults.cacheLimit, maxAge: fresh = defaults.maxAge, maxPixels = pixels,
}: ResizeOptions) {
  const cache = diskCache(cacheDir, cacheLimit)
  const limited = queue(2, 100)
  // Requests for the same thing at once make it once.
  const making = new Map<string, Promise<{ tag: string; data: Buffer }>>()
  // Images that were found to be beyond resizing, so that each is looked at once.
  const left = new Set<string>()
  // When fetching a picture again last failed.
  const failed = new Map<string, number>()
  let toldOfCache = false

  // What names one version of an image, and how to get it.
  function source(src: string) {
    if (isRemote(src)) {
      const url = URL.parse(src, 'https://localhost')
      if (!url || !/^https?:$/.test(url.protocol)) throw new Refused(400)
      if (!hosts.includes(url.hostname)) throw new Refused(403)
      return { key: src, built: false, maxAge: fresh, input: () => download(url, hosts) }
    }
    if (!src.startsWith('/') || !resizable(urlPath(src))) throw new Refused(400)
    const file = roots.map((root) => fileIn(path.resolve(root), urlPath(src))).find((f) => f !== undefined)
    if (!file) throw new Refused(404)
    const { mtimeMs, size } = fs.statSync(file)
    // By the file, so that no other way of writing its address makes it again.
    return { key: `${file} ${mtimeMs} ${size}`, built: urlPath(src).startsWith(publicPath), maxAge: Infinity, input: async () => file }
  }

  // `known` is the tag the browser holds, so that a copy that is still right is not sent again.
  async function resized({ key, maxAge, input }: ReturnType<typeof source>, size: Size, known?: string): Promise<{ tag: string; data?: Buffer }> {
    const name = `${createHash('sha256').update(JSON.stringify([key, size, quality])).digest('hex')}.webp`
    const kept = cache.stat(name, maxAge)
    if (kept !== undefined) {
      const tag = tagOf(name, kept)
      if (known?.includes(tag)) return { tag }
      const data = cache.read(name)
      if (data) return { tag, data }
    }
    // Past its time, a remote picture is sent as saved, and fetched again on the side.
    const old = maxAge === Infinity ? undefined : cache.stat(name, Infinity)
    const data = old === undefined ? undefined : cache.read(name)
    if (data) {
      // A source that has just failed is left alone for a minute.
      if (!making.has(name) && Date.now() - (failed.get(name) ?? 0) >= 60_000)
        make(name, size, input).then(
          () => failed.delete(name),
          (error: Error) => {
            if (error instanceof Refused && error.status === 404) return cache.remove(name)
            if (failed.size >= 1000) failed.clear()
            failed.set(name, Date.now())
            console.warn(`${key}: the saved copy is kept (${error.message})`)
          },
        )
      const tag = tagOf(name, old!)
      return known?.includes(tag) ? { tag } : { tag, data }
    }
    return make(name, size, input)
  }

  function make(name: string, size: Size, input: ReturnType<typeof source>['input']) {
    let made = making.get(name)
    if (!made) {
      made = limited(async () => {
        const image = await input()
        if (!isKnown(typeof image === 'string' ? startOf(image) : image.subarray(0, 16))) throw new Refused(415)
        const data = await toWebp(image, size, quality, maxPixels).catch((error) => {
          throw error instanceof Unsupported ? error : new Unsupported((error as Error).message)
        })
        let at = Date.now()
        try {
          at = cache.write(name, data)
        } catch (error) {
          if (!toldOfCache) console.error('Resized images are not kept:', (error as Error).message)
          toldOfCache = true
        }
        return { tag: tagOf(name, at), data }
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
    const asIs = () => res.writeHead(307, { location: isRemote(src!) ? src! : urlPath(src!), 'cache-control': 'no-cache' }).end()
    try {
      if (!src || !size) throw new Refused(400)
      const found = source(src)
      if (left.has(found.key)) return asIs()
      const { tag, data } = await resized(found, size, req.headers['if-none-match'])
      // A name under the public path changes with its content; any other is asked about each time.
      const kept = { etag: tag, 'cache-control': found.built ? 'public, max-age=31536000, immutable' : 'no-cache' }
      if (!data) return void res.writeHead(304, kept).end()
      res.writeHead(200, { ...kept, 'content-type': 'image/webp', 'content-length': data.length, 'x-content-type-options': 'nosniff' })
      res.end(data)
    } catch (error) {
      if (error instanceof Unsupported) {
        if (left.size >= 1000) left.clear()
        left.add(source(src!).key)
        console.warn(`${src}: not resized (${error.message}), left as it is`)
        return asIs()
      }
      if (!(error instanceof Refused)) throw error
      res.writeHead(error.status).end()
    }
  }
}

const imagesIn = (dir: string) =>
  fs.existsSync(dir)
    ? fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(resizable).map((f) => f.split(path.sep).join('/'))
    : []

// What a build needs to know of its own image, which is not limited in size.
async function inspect(file: string) {
  const { autoOrient, pages = 1 } = await (await open(file, false)).metadata()
  return { width: autoOrient.width, animated: pages > 1 }
}

// An address as it is in a URL, for any name a file may have.
const addressOf = (name: string) => urlPath(`/${name.replace(/[%?#]/g, encodeURIComponent)}`)

// Each image of public/, by its address, for a build that has no server to ask.
export async function publicImages(dir: string) {
  const files: ImageSettings['files'] = {}
  for (const name of imagesIn(dir)) {
    const file = path.join(dir, name)
    try {
      const { width, animated } = await inspect(file)
      if (animated) console.log(`public/${name}: animated, served as it is`)
      else files[addressOf(name)] = [width, createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 8)]
    } catch (error) {
      console.warn(`public/${name}: not resized (${(error as Error).message}), served as it is`)
    }
  }
  return files
}

// Makes every size a page of `site` may ask for, two at a time.
export async function buildVariants(site: string, { files, quality }: ImageSettings) {
  const imported = imagesIn(path.join(site, publicPath)).map((name) => ({
    file: path.join(site, publicPath, name),
    src: addressOf(`${publicPath.slice(1)}${name}`),
    hash: undefined,
  }))
  const published = Object.entries(files).map(([src, [, hash]]) => ({ file: path.join(site, decodeURIComponent(src)), src, hash }))
  const limited = queue(2, Infinity)
  await Promise.all(
    [...imported, ...published].map(({ file, src, hash }) =>
      limited(async () => {
        try {
          const { width, animated } = await inspect(file)
          if (animated) return
          for (const { size } of candidates(width)) {
            const target = path.join(site, decodeURIComponent(variantFile(src, size, hash)))
            fs.mkdirSync(path.dirname(target), { recursive: true })
            fs.writeFileSync(target, await toWebp(file, size, quality, false))
          }
        } catch (error) {
          console.warn(`${path.relative(site, file)}: no sizes made (${(error as Error).message}), served as it is`)
        }
      }),
    ),
  )
}
