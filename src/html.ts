import { publicPath } from './paths.ts'

// What goes before and after the content of the root element.
export function htmlParts(files: string[], head = '', data = ''): [string, string] {
  const tags = (ext: string, tag: (url: string) => string) =>
    files.filter((f) => f.endsWith(ext)).map((f) => tag(publicPath + f)).join('')
  return [
    '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      head +
      tags('.css', (u) => `<link rel="stylesheet" href="${u}">`) +
      '</head><body><div id="root">',
    '</div>' + data + tags('.js', (u) => `<script src="${u}" defer></script>`) + '</body></html>',
  ]
}

export const htmlPage = (files: string[]) => htmlParts(files).join('')
