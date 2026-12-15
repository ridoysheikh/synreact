import { imageAttributes, type ImageProps, type ImageSettings } from './url.ts'

// Set by the build, and the same in the server and browser bundles.
let settings: ImageSettings | undefined
const built = (): ImageSettings => ({
  mode: process.env.SYNJS_IMAGE_MODE === 'static' ? 'static' : 'server',
  hosts: JSON.parse(process.env.SYNJS_IMAGE_HOSTS || '[]'),
  files: JSON.parse(process.env.SYNJS_IMAGES || '{}'),
  quality: Number(process.env.SYNJS_IMAGE_QUALITY) || undefined,
})

export function Image(props: ImageProps) {
  return <img {...imageAttributes(props, (settings ??= built()))} />
}
