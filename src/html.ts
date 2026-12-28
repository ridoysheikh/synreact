import type { Assets } from './assets.ts'
import { escapeHtml } from './escape.ts'
import { loaderId } from './render/payload.ts'
import { publicPath } from './paths.ts'

const linkTags = (files: string[], ext: string, tag: (url: string) => string) =>
  files.filter((f) => f.endsWith(ext)).map((f) => tag(publicPath + f)).join('')

// Last in the page, and scripts of low priority, so that the page's own styles and images come first.
export const preloadTags = (files: string[] = []) =>
  linkTags(files, '.css', (u) => `<link rel="preload" as="style" href="${u}">`) +
  linkTags(files, '.js', (u) => `<link rel="preload" as="script" fetchpriority="low" href="${u}">`)

export type Parts = { before: string; after: string; end: string }

// What goes before and after the content of the root element. `defer` scripts wait for the end of the document,
// `async` ones do not.
export function htmlParts(files: string[], lang: string, head = '', data = '', loader = '', scripts: 'defer' | 'async' = 'defer'): Parts {
  return {
    before:
      `<!doctype html><html lang="${escapeHtml(lang)}"><head><meta charset="utf-8">` +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      head +
      linkTags(files, '.css', (u) => `<link rel="stylesheet" href="${u}">`) +
      '</head><body><div id="root">',
    after:
      '</div>' + (loader && `<div id="${loaderId}">${loader}</div>`) + data + linkTags(files, '.js', (u) => `<script src="${u}" ${scripts}></script>`),
    end: '</body></html>',
  }
}

// A page with no content yet, which the browser fills. `loader` shows until it does, and `preloads` is what it will ask for.
export function htmlPage(files: string[], lang: string, loader = '', preloads?: string[]) {
  const { before, after, end } = htmlParts(files, lang, '', preloadTags(preloads), loader)
  return before + after + end
}

// The shell of each route by its pattern, or without one a shell for any.
export const shells = ({ scripts, styles, preloads }: Assets, lang: string, loader?: string) => (pattern?: string) =>
  htmlPage(scripts, lang, loader, pattern === undefined ? [] : [...(styles[pattern] ?? []), ...(preloads[pattern] ?? [])])
