import path from 'node:path'
import type { Scan } from './scan.ts'

export function generateEntry(scan: Scan, entryDir: string) {
  const load = (file: string) => {
    const relative = path.relative(entryDir, file).split(path.sep).join('/')
    return `() => import(${JSON.stringify(relative.startsWith('.') ? relative : `./${relative}`)})`
  }
  const field = (name: string, file?: string) => (file ? `, ${name}: ${load(file)}` : '')
  const routes = scan.routes.map(
    (r) =>
      `    { pattern: ${JSON.stringify(r.pattern)}, page: ${load(r.page)}, layouts: [${r.layouts.map(load).join(', ')}]` +
      `${field('loading', r.loading)}${field('error', r.error)}${field('notFound', r.notFound)} },`,
  )
  return `import { start } from 'synjs'

start({
  routes: [
${routes.join('\n')}
  ]${field('notFound', scan.notFound)},
})
`
}
