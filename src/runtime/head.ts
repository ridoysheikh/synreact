import type { Meta, PageModule } from './manifest.ts'
import type { Params } from '../routes/match.ts'

type Tag = { name: 'title' | 'meta' | 'link'; attributes?: Record<string, string>; text?: string }

const marker = 'data-synjs'

export function metaOf(page: PageModule | undefined, context: { data: unknown; params: Params }): Meta {
  try {
    return page?.meta?.(context) ?? {}
  } catch (error) {
    console.error(error)
    return {}
  }
}

// One list for the HTML the server writes and for the tags the browser updates.
function tags({ title, description, image, canonical }: Meta) {
  const list: Tag[] = []
  const meta = (key: 'name' | 'property', name: string, content?: string) =>
    content && list.push({ name: 'meta', attributes: { [key]: name, content } })
  if (title) list.push({ name: 'title', text: title })
  meta('name', 'description', description)
  meta('property', 'og:title', title)
  meta('property', 'og:description', description)
  meta('property', 'og:image', image)
  if (canonical) list.push({ name: 'link', attributes: { rel: 'canonical', href: canonical } })
  return list
}

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => entities[c]!)

export const headTags = (meta: Meta) =>
  tags(meta)
    .map(({ name, attributes = {}, text }) => {
      const written = Object.entries(attributes).map(([key, value]) => ` ${key}="${escape(value)}"`).join('')
      return `<${name} ${marker}${written}>${text === undefined ? '' : `${escape(text)}</${name}>`}`
    })
    .join('')

export function applyHead(meta: Meta) {
  document.head.querySelectorAll(`[${marker}]`).forEach((element) => element.remove())
  for (const { name, attributes = {}, text = '' } of tags(meta)) {
    const element = document.createElement(name)
    element.setAttribute(marker, '')
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
    element.textContent = text
    document.head.append(element)
  }
}
