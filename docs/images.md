# Images

```tsx title="app/gallery/page.tsx"
import { Image } from 'synreact'
import photo from './photo.png'

export default function Gallery() {
  return (
    <>
      <h1>Gallery</h1>
      {/* An imported image brings its own width and height. */}
      <Image src={photo} alt="A photo" width={300} priority />
      {/* One from public/ needs them. */}
      <Image src="/hero.jpg" alt="The hero" width={400} height={225} />
    </>
  )
}
```

`Image` makes WebP files in several sizes, and sends the browser the one it needs
with `srcset`. The width and height keep the page from jumping while the image loads.

| Prop | Meaning |
|---|---|
| `src` | An imported file, a path in `public/`, or a URL |
| `alt` | Required |
| `width`, `height` | Needed, except for an imported image, which brings its own |
| `fill` | Covers the positioned parent, in place of a width and height |
| `sizes` | What the browser may assume about the width. Use it with `fill` |
| `priority` | Loads now, not when scrolled near. For the largest image on the page |
| `loader` | Makes the addresses yourself, for an image service |

## Where the sizes are made

- **Server build and dev:** on request, at `/_synreact/image`, then kept in a cache on disk
  (500 MB). Two at a time at most, and up to 100 more wait, so a rush of visitors does not
  fill the memory. Past that, the server answers 503. Needs [sharp](https://sharp.pixelplumbing.com), which is installed with SynReact.
- **Static and app builds:** at build time, for every image in the imports and in `public/`.
  There is nothing to run afterwards. Pictures from other hosts are not resized there.

A picture from another host is resized only when the host is in `images.remoteHosts`
in the [config](config.md). Others are shown as they are.
A server fetches such a picture again once its copy is a day old. It sends the saved one meanwhile, and keeps it while
the host fails; it drops it once the host says the picture is not there.

## Limits

- PNG, JPEG, WebP and AVIF are resized. SVG and GIF are shown as they are, and so is an
  animated WebP.
- A server shows a file over 50 megapixels as it is. A build resizes your own files of any size.
- `new URL('./photo.png', import.meta.url)` does not give the image's address. Use
  `import url from './photo.png?url'` for a plain address.
- A static build makes sizes for all of `public/`'s images, used or not.
