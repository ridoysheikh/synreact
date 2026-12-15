import path from 'node:path'
import sharp from 'sharp'

type Loader = { resourcePath: string; async(): (error: unknown, code?: string) => void }

// An imported image becomes its address and size.
export default function image(this: Loader) {
  const done = this.async()
  const file = JSON.stringify(`./${path.basename(this.resourcePath)}?synjs-asset`)
  sharp(this.resourcePath)
    .metadata()
    .then(({ autoOrient: { width, height } }) => {
      done(null, `import src from ${file}\nexport default { src, width: ${width}, height: ${height} }\n`)
    }, done)
}
