import { createContext, useContext, useEffect, useId } from 'react'
import { escapeHtml } from '../escape.ts'
import { builtSite } from '../settings.ts'
import type { Meta, MetaContext, MetaExport } from './manifest.ts'

type Tag = { name: 'title' | 'meta' | 'link' | 'script'; attributes?: Record<string, string>; text?: string; raw?: boolean }
type Resolved = Omit<Meta, 'title'> & { title?: string }

const marker = 'data-synreact'

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const listOf = (value: unknown) => (value === undefined ? [] : Array.isArray(value) ? value : [value])

// A mistake in one `meta` leaves the others.
export function evaluate(source: MetaExport | undefined, context: MetaContext): Meta {
  try {
    return (typeof source === 'function' ? source(context) : source) ?? {}
  } catch (error) {
    console.error(error)
    return {}
  }
}

// Root first: what is deeper wins.
export function mergeMeta(list: Meta[]): Resolved {
  const merged: Record<string, unknown> = {}
  let title: string | undefined
  let fallback: string | undefined
  let template: string | undefined
  for (const { title: own, ...rest } of list) {
    if (typeof own === 'string') title = template ? template.replace('%s', () => own) : own
    else if (own) {
      template = own.template ?? template
      fallback = own.default ?? fallback
    }
    for (const [key, value] of Object.entries(rest)) {
      const before = merged[key]
      if (value === undefined) continue
      if (key === 'jsonLd') merged[key] = [...listOf(before), ...listOf(value)]
      else merged[key] = isObject(before) && isObject(value) ? { ...before, ...value } : value
    }
  }
  return { ...merged, title: title ?? fallback }
}

// One list for the HTML the server writes and for the tags the browser updates.
function tags(source: Meta) {
  const { title, description, image, canonical, robots, keywords, themeColor, icons, openGraph, twitter, alternates, jsonLd } =
    mergeMeta([source])
  const list: Tag[] = []
  const meta = (key: 'name' | 'property', name: string, content?: string) =>
    content && list.push({ name: 'meta', attributes: { [key]: name, content } })
  const link = (rel: string, href?: string, more: Record<string, string> = {}) =>
    href && list.push({ name: 'link', attributes: { rel, href, ...more } })
  if (title) list.push({ name: 'title', text: title })
  meta('name', 'description', description)
  const directives = typeof robots === 'object' ? [
    robots.index === undefined ? '' : robots.index ? 'index' : 'noindex',
    robots.follow === undefined ? '' : robots.follow ? 'follow' : 'nofollow',
  ].filter(Boolean).join(',') : robots
  meta('name', 'robots', directives)
  meta('name', 'keywords', keywords?.join(','))
  meta('name', 'theme-color', themeColor)
  meta('property', 'og:title', title)
  meta('property', 'og:description', description)
  meta('property', 'og:image', image)
  meta('property', 'og:type', openGraph?.type)
  meta('property', 'og:site_name', openGraph?.siteName)
  meta('property', 'og:locale', openGraph?.locale)
  meta('property', 'og:url', openGraph?.url)
  const card = twitter?.card ?? (image ? 'summary_large_image' : undefined)
  if (card) {
    meta('name', 'twitter:card', card)
    meta('name', 'twitter:title', title)
    meta('name', 'twitter:description', description)
    meta('name', 'twitter:image', image)
  }
  meta('name', 'twitter:site', twitter?.site)
  meta('name', 'twitter:creator', twitter?.creator)
  link('canonical', canonical)
  link('icon', icons?.icon)
  link('apple-touch-icon', icons?.apple)
  for (const [hreflang, href] of Object.entries(alternates ?? {})) link('alternate', href, { hreflang })
  for (const data of listOf(jsonLd))
    // `<` would end the script early.
    list.push({ name: 'script', attributes: { type: 'application/ld+json' }, text: JSON.stringify(data).replaceAll('<', '\\u003c'), raw: true })
  return list
}

export const langOf = (meta: Meta) => meta.lang || builtSite().lang

export const headTags = (meta: Meta) =>
  tags(meta)
    .map(({ name, attributes = {}, text, raw }) => {
      const written = Object.entries(attributes).map(([key, value]) => ` ${key}="${escapeHtml(value)}"`).join('')
      return `<${name} ${marker}${written}>${text === undefined ? '' : `${raw ? text : escapeHtml(text)}</${name}>`}`
    })
    .join('')

export function applyHead(meta: Meta) {
  const lang = langOf(meta)
  if (document.documentElement.lang !== lang) document.documentElement.lang = lang
  // A tag that is right stays: replacing an icon fetches it again.
  const old = [...document.head.querySelectorAll(`[${marker}]`)]
  for (const { name, attributes = {}, text = '' } of tags(meta)) {
    const element = document.createElement(name)
    element.setAttribute(marker, '')
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
    element.textContent = text
    const same = old.findIndex((other) => other.isEqualNode(element))
    if (same === -1) document.head.append(element)
    else old.splice(same, 1)
  }
  old.forEach((element) => element.remove())
}

// What the page and its layouts say, and what components say as they render.
export class MetaSink {
  // Of the page and its layouts, root first.
  base: Meta[] = []
  entries = new Map<string, Meta>()
  private queued = false
  all = () => mergeMeta([...this.base, ...this.entries.values()])
  // Once per tick, whatever the number of changes in it.
  flush() {
    if (this.queued) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      applyHead(this.all())
    })
  }
}

export const SinkContext = createContext<MetaSink | null>(null)

// The server reads what rendering gathered. The browser applies it from effects, deeper last.
export function useMeta(meta: Meta) {
  const sink = useContext(SinkContext)
  const id = useId()
  sink?.entries.set(id, meta)
  useEffect(() => {
    sink?.entries.set(id, meta)
    return () => {
      sink?.entries.delete(id)
      sink?.flush()
    }
  }, [sink, id])
  const key = JSON.stringify(meta)
  useEffect(() => sink?.flush(), [sink, key])
}

export function Head(meta: Meta) {
  useMeta(meta)
  return null
}
