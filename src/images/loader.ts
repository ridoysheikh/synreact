import path from 'node:path'
import sharp from 'sharp'

type Loader = { resourcePath: string; resourceFragment?: string; async(): (error: unknown, code?: string) => void }

// An imported image becomes its address and size.
export default function image(this: Loader) {
  const done = this.async()
  const name = path.basename(this.resourcePath) + (this.resourceFragment ?? '')
  const file = JSON.stringify(`./${name}?synreact-asset`)
  const exported = (more: string) => done(null, `import src from ${file}\nexport default { src${more} }\n`)
  sharp(this.resourcePath, { limitInputPixels: false })
    .metadata()
    .then(
      ({ autoOrient: { width, height }, pages = 1 }) =>
        exported(`, width: ${width}, height: ${height}${pages > 1 ? ', unoptimized: true' : ''}`),
      // What cannot be read, such as an SVG sprite, has no size, and `<Image>` asks for one.
      () => exported(''),
    )
}
