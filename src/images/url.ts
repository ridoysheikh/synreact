import type { CSSProperties, ImgHTMLAttributes } from 'react'
import { publicPath } from '../paths.ts'

export const widths = [96, 256, 384, 640, 828, 1080, 1280, 1920, 2560, 3840]
export const widest = widths.at(-1)!
export const defaultQuality = 75

// Where a server resizes, and where a build puts what it has resized.
export const imagePath = `${publicPath}image`
export const variantPath = `${publicPath}img/`

export type Size = number | 'full'
// An imported image. `unoptimized` is one that resizing would harm, such as an animation.
export type StaticImage = { src: string; width: number; height: number; unoptimized?: true }
export type ImageLoader = (image: { src: string; width: number; quality: number }) => string
export type ImageSettings = {
  mode: 'server' | 'static'
  // Remote hosts a server may resize from.
  hosts: string[]
  // Static builds: each public/ image's width and content hash.
  files: Record<string, [width: number, hash: string]>
  quality?: number
}

export type ImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'srcSet' | 'alt' | 'width' | 'height'> & {
  src: string | StaticImage
  alt: string
  width?: number
  height?: number
  // Covers its positioned parent.
  fill?: boolean
  priority?: boolean
  // Makes the URLs, for an image CDN.
  loader?: ImageLoader
}

export const isRemote = (src: string) => /^([a-z][a-z\d+.-]*:)?\/\//i.test(src)
export const resizable = (src: string) => /\.(png|jpe?g|webp|avif)$/i.test(src.split('?')[0]!)
// The path as it appears in a URL, which is also how `files` names it.
export const urlPath = (src: string) => new URL(src, 'http://localhost').pathname

export const variantFile = (src: string, size: Size, hash?: string) =>
  `${variantPath}${size}/${hash ? `${hash}/` : ''}${urlPath(src).slice(1)}.webp`

// The sizes of an image `own` pixels wide, or of one of unknown width. None is larger than it.
export function candidates(own?: number): { size: Size; width: number }[] {
  const below = widths.filter((w) => w < Math.min(own ?? Infinity, widest)).map((w) => ({ size: w, width: w }))
  if (own === undefined) return [...below, { size: widest, width: widest }]
  return [...below, own <= widest ? { size: 'full', width: own } : { size: widest, width: widest }]
}

// What the build was told, the same in the server and browser bundles.
export const builtSettings = (): ImageSettings => ({
  mode: process.env.SYNREACT_IMAGE_MODE === 'static' ? 'static' : 'server',
  hosts: JSON.parse(process.env.SYNREACT_IMAGE_HOSTS || '[]'),
  files: JSON.parse(process.env.SYNREACT_IMAGES || '{}'),
  quality: Number(process.env.SYNREACT_IMAGE_QUALITY) || undefined,
})

const warned = new Set<string>()

// Where each size of `src` is, or nothing if it can only be served as it is.
function variants(src: string, own: number | undefined, { mode, hosts, files }: ImageSettings) {
  if (!resizable(src)) return
  const remote = isRemote(src)
  if (!remote && !src.startsWith('/')) return
  const asked = (size: Size) => `${imagePath}?url=${encodeURIComponent(src)}&w=${size}`
  if (mode === 'server') {
    if (!remote) return { own, at: asked }
    const host = new URL(src, 'https://localhost').hostname
    if (hosts.includes(host)) return { own, at: asked }
    if (process.env.NODE_ENV !== 'production' && !warned.has(host)) {
      warned.add(host)
      console.warn(`Images from ${host} are not resized. Add it to images.remoteHosts in synreact.config.ts.`)
    }
    return
  }
  if (remote) return
  // A built file without a width has no sizes that are known to exist.
  if (src.startsWith(publicPath)) return own ? { own, at: (size: Size) => variantFile(src, size) } : undefined
  const known = files[urlPath(src)]
  return known && { own: known[0], at: (size: Size) => variantFile(src, size, known[1]) }
}

function sources(src: string, file: StaticImage | undefined, width: number | undefined, sizes: string | undefined, loader: ImageLoader | undefined, settings: ImageSettings) {
  if (file?.unoptimized) return { src }
  const own = file?.width
  const quality = settings.quality ?? defaultQuality
  const found = loader ? undefined : variants(src, own, settings)
  if (!loader && !found) return { src }
  const list = candidates(found ? found.own : own)
  const url = (c: (typeof list)[number]) => (loader ? loader({ src, width: c.width, quality }) : found!.at(c.size))
  if (!sizes && width) {
    const atLeast = (wanted: number) => list.find((c) => c.width >= wanted) ?? list.at(-1)!
    const [one, two] = [atLeast(width), atLeast(width * 2)]
    return { srcSet: one === two ? `${url(one)} 1x` : `${url(one)} 1x, ${url(two)} 2x`, src: url(two) }
  }
  return { sizes: sizes ?? '100vw', srcSet: list.map((c) => `${url(c)} ${c.width}w`).join(', '), src: url(list.at(-1)!) }
}

const covering: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' }

// What `<Image>` puts on its `<img>`.
export function imageAttributes(props: ImageProps, settings: ImageSettings): ImgHTMLAttributes<HTMLImageElement> {
  const { src: from, width, height, fill, priority, loader, sizes, style, ...rest } = props
  const file = typeof from === 'string' ? undefined : from
  const src = file ? file.src : (from as string)
  const scale = (given: number | undefined, part: number, whole: number) =>
    given === undefined ? undefined : Math.round((given * part) / whole)
  const wide = fill ? undefined : (width ?? (file && (scale(height, file.width, file.height) ?? file.width)))
  const high = fill ? undefined : (height ?? (file && (scale(width, file.height, file.width) ?? file.height)))
  if (!fill && !(wide && high)) throw new Error(`<Image src="${src}"> needs width and height, or fill`)
  return {
    loading: priority ? 'eager' : 'lazy',
    decoding: 'async',
    fetchPriority: priority ? 'high' : undefined,
    ...rest,
    width: wide,
    height: high,
    style: fill ? { ...covering, ...style } : style,
    // In this order, so that the browser knows the sizes before it has an address to fetch.
    ...sources(src, file, wide, sizes, loader, settings),
  }
}
