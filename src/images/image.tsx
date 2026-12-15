import { builtSettings, imageAttributes, type ImageProps, type ImageSettings } from './url.ts'

let settings: ImageSettings | undefined

export function Image(props: ImageProps) {
  return <img {...imageAttributes(props, (settings ??= builtSettings()))} />
}
