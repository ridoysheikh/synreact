import assert from 'node:assert/strict'
import { test } from 'node:test'
import { routeAssets } from '../src/assets.ts'

const scan = {
  routes: [
    { pattern: '/', page: '/p/app/page.tsx', layouts: ['/p/app/layout.tsx'], layoutErrors: [], mode: 'static' as const },
    { pattern: '/a', page: '/p/app/a/page.tsx', layouts: ['/p/app/layout.tsx'], layoutErrors: [], mode: 'static' as const },
    { pattern: '/lost', page: '/p/app/lost/page.tsx', layouts: [], layoutErrors: [], mode: 'static' as const },
  ],
  layouts: ['/p/app/layout.tsx'],
  layoutErrors: [],
  notFound: '/p/app/not-found.tsx',
}
const module = (name: string, chunk: string) => ({ name, chunks: [chunk] })
const stats = {
  entrypoints: { client: { chunks: ['entry.js'] } },
  chunks: [],
  modules: [
    module('app/layout.tsx', 'l.js'),
    module('app/layout.tsx', 'entry.js'),
    module('app/page.tsx', 'h.js'),
    module('app/a/page.tsx', 'a.js'),
    module('app/not-found.tsx', 'n.js'),
    module('app/lost/page.tsx', 'gone.js'),
  ],
}
const code = 'x(["g.css","l.js"]) y(["h.js"]) z(["a.css","shared.js","a.js"]) w(["n.css","n.js"])'

test('finds the styles and scripts of each route in the chunk load lists', () => {
  assert.deepEqual(routeAssets(stats, [code], scan, '/p'), {
    scripts: ['entry.js'],
    styles: { '/': ['g.css'], '/a': ['g.css', 'a.css'], '/lost': ['g.css', 'a.css', 'n.css'], '': ['g.css', 'n.css'] },
    // What is not in the lists is not guessed at.
    preloads: { '/': ['l.js', 'h.js'], '/a': ['l.js', 'shared.js', 'a.js'], '/lost': [], '': ['l.js', 'n.js'] },
  })
})
