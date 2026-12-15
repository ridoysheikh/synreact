import { publicPath } from './config.ts'

export function htmlPage(files: string[]) {
  const tags = (ext: string, tag: (url: string) => string) =>
    files.filter((f) => f.endsWith(ext)).map((f) => tag(publicPath + f)).join('')
  return (
    '<!doctype html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    tags('.css', (u) => `<link rel="stylesheet" href="${u}">`) +
    '</head><body><div id="root"></div>' +
    tags('.js', (u) => `<script src="${u}" defer></script>`) +
    '</body></html>'
  )
}
