import assert from 'node:assert/strict'
import { test } from 'node:test'
import { imageAttributes, type ImageSettings } from '../src/images/url.ts'

const server: ImageSettings = { mode: 'server', hosts: ['cdn.test'], files: {} }
const built: ImageSettings = { mode: 'static', hosts: ['cdn.test'], files: { '/my%20hero.jpg': [900, 'abc123'] } }
const photo = { src: '/_synreact/photo.1a2b.png', width: 900, height: 600 }
const of = (props: Omit<Parameters<typeof imageAttributes>[0], 'alt'>, settings = server) => imageAttributes({ alt: '', ...props }, settings)

test('takes width and height from an imported file, and asks for one and two times its size', () => {
  const a = of({ src: photo, width: 300 })
  assert.equal(a.height, 200)
  assert.equal(
    a.srcSet,
    '/_synreact/image?url=%2F_synreact%2Fphoto.1a2b.png&w=384 1x, /_synreact/image?url=%2F_synreact%2Fphoto.1a2b.png&w=640 2x',
  )
  assert.equal(a.src, '/_synreact/image?url=%2F_synreact%2Fphoto.1a2b.png&w=640')
  assert.deepEqual([of({ src: photo }).width, of({ src: photo }).height], [900, 600])
  assert.equal(of({ src: photo, height: 300 }).width, 450)
})

test('with sizes it lists every width up to the image itself', () => {
  const a = of({ src: photo, fill: true, sizes: '50vw' }, built)
  assert.deepEqual(
    a.srcSet!.split(', '),
    [96, 256, 384, 640, 828].map((w) => `/_synreact/img/${w}/_synreact/photo.1a2b.png.webp ${w}w`)
      .concat('/_synreact/img/full/_synreact/photo.1a2b.png.webp 900w'),
  )
  assert.equal(a.sizes, '50vw')
  assert.deepEqual([a.width, a.height], [undefined, undefined])
  assert.equal(a.style!.position, 'absolute')
})

test('a public image is named by its content where there is no server', () => {
  const a = of({ src: '/my hero.jpg', width: 900, height: 600 }, built)
  assert.equal(a.src, '/_synreact/img/full/abc123/my%20hero.jpg.webp')
  // Unknown to the build, so served as it is rather than as a file that is not there.
  const other = of({ src: '/uploaded.jpg', width: 10, height: 10 }, built)
  assert.deepEqual([other.src, other.srcSet], ['/uploaded.jpg', undefined])
})

test('a remote image is resized only by a server, and only from an allowed host', () => {
  const size = { width: 50, height: 50 }
  assert.match(of({ src: 'https://cdn.test/a.jpg', ...size }).src!, /^\/_synreact\/image\?url=https%3A%2F%2Fcdn\.test%2Fa\.jpg&w=/)
  assert.equal(of({ src: 'https://other.test/a.jpg', ...size }).src, 'https://other.test/a.jpg')
  assert.equal(of({ src: 'https://cdn.test/a.jpg', ...size }, built).src, 'https://cdn.test/a.jpg')
})

test('leaves alone what cannot be resized', () => {
  for (const src of ['/logo.svg', '/spin.gif', 'data:image/png;base64,AAAA', 'relative.png'])
    assert.equal(of({ src, width: 10, height: 10 }).src, src)
})

test('a loader makes the URLs, in either kind of build', () => {
  const loader = ({ src, width, quality }: { src: string; width: number; quality: number }) => `https://i.test${src}?w=${width}&q=${quality}`
  const a = of({ src: '/a.jpg', width: 96, height: 96, loader }, built)
  assert.equal(a.srcSet, 'https://i.test/a.jpg?w=96&q=75 1x, https://i.test/a.jpg?w=256&q=75 2x')
})

test('loads lazily unless it has priority', () => {
  assert.deepEqual([of({ src: photo }).loading, of({ src: photo }).fetchPriority], ['lazy', undefined])
  assert.deepEqual([of({ src: photo, priority: true }).loading, of({ src: photo, priority: true }).fetchPriority], ['eager', 'high'])
})

test('a path without a size is a mistake', () => {
  assert.throws(() => of({ src: '/a.jpg' }), /width and height, or fill/)
  assert.throws(() => of({ src: '/a.jpg', width: 10 }), /width and height, or fill/)
})

test('without a server, a built file of unknown width is served as it is', () => {
  // As a package's image, which keeps a plain address: there is no knowing which sizes were made.
  const a = of({ src: '/_synreact/pin.9f9f.png', width: 10, height: 10 }, built)
  assert.deepEqual([a.src, a.srcSet], ['/_synreact/pin.9f9f.png', undefined])
})
