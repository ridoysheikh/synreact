import { escapeHtml } from './escape.ts'
import { loaderId } from './render/payload.ts'
import { publicPath } from './paths.ts'

// Last in the page and of low priority, so that styles and images come first.
export const preloadTags = (scripts: string[] = []) =>
  scripts.map((file) => `<link rel="preload" as="script" fetchpriority="low" href="${publicPath}${file}">`).join('')

// What goes before and after the content of the root element.
export function htmlParts(files: string[], lang: string, head = '', data = '', loader = ''): [string, string] {
  const tags = (ext: string, tag: (url: string) => string) =>
    files.filter((f) => f.endsWith(ext)).map((f) => tag(publicPath + f)).join('')
  return [
    `<!doctype html><html lang="${escapeHtml(lang)}"><head><meta charset="utf-8">` +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      head +
      tags('.css', (u) => `<link rel="stylesheet" href="${u}">`) +
      '</head><body><div id="root">',
    '</div>' + (loader && `<div id="${loaderId}">${loader}</div>`) + data + tags('.js', (u) => `<script src="${u}" defer></script>`) + '</body></html>',
  ]
}

// A page with no content yet, which the browser fills. `loader` shows until it does.
export const htmlPage = (files: string[], lang: string, loader = '') => htmlParts(files, lang, '', '', loader).join('')
