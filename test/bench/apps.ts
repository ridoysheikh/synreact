import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { buildPackage } from '../../scripts/package.ts'
import { writeJson } from '../../src/json.ts'

export const names = ['synreact', 'next'] as const
export type Name = (typeof names)[number]
export type Size = 'small' | 'large'

export const work = process.env.SYNREACT_BENCH_DIR ?? path.join(os.homedir(), '.cache/synreact-bench')
export const sections = 60

export const versions = {
  next: '16.5.3',
  react: '19.3.1',
  tailwind: '4.3.5',
  typescript: '5.9.3',
}

// Every route, with the heading it shows. Both apps have the same.
export function routes(size: Size): [url: string, heading: string][] {
  const small: [string, string][] = [['/', 'Shop home'], ['/products', 'Products'], ['/products/7', 'Product 7'], ['/about', 'About']]
  if (size === 'small') return small
  return [...small, ...Array.from({ length: sections }, (_, i): [string, string] => [`/s/${i + 1}`, `Section ${i + 1}`])]
}

// One pixel. With a picture to resize, both carry sharp to the server.
const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpcJwAAAABJRU5ErkJggg==', 'base64')

const shared: Record<string, string | Buffer> = {
  'public/pixel.png': picture,
  'postcss.config.json': '{ "plugins": { "@tailwindcss/postcss": {} } }\n',
  'app/globals.css': "@import 'tailwindcss';\n",
  'lib/products.ts': `export type Product = { id: string; name: string; price: number; about: string }

export const products: Product[] = Array.from({ length: 50 }, (_, i) => ({
  id: String(i + 1),
  name: 'Product ' + (i + 1),
  price: 5 + i,
  about: 'A thing worth having, number ' + (i + 1) + ' of the shelf.',
}))

export const findProduct = (id: string) => products.find((p) => p.id === id)
`,
  'components/counter.tsx': `'use client'

import { useState } from 'react'

export function Counter() {
  const [count, setCount] = useState(0)
  return (
    <button className="rounded border px-3 py-1" onClick={() => setCount(count + 1)}>
      Added {count}
    </button>
  )
}
`,
  'components/card.module.css': '.card {\n  border: 1px solid #ddd;\n  border-radius: 8px;\n  padding: 12px;\n}\n',
  'components/card.tsx': `import type { ReactNode } from 'react'
import styles from './card.module.css'

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <article className={styles.card}>
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </article>
  )
}
`,
  'app/page.tsx': `import { Counter } from '../components/counter'

export default function Home() {
  return (
    <>
      <h1 className="text-3xl font-bold">Shop home</h1>
      <p>Tea, coffee and the things that go with them.</p>
      <Counter />
    </>
  )
}
`,
  'app/about/page.tsx': `export default function About() {
  return (
    <>
      <h1 className="text-3xl font-bold">About</h1>
      {Array.from({ length: 8 }, (_, i) => (
        <p key={i} className="py-1">We have sold good things since year {2000 + i}, and plan to go on.</p>
      ))}
    </>
  )
}
`,
}

function section(n: number) {
  return `import { Card } from '../../../components/card'
import { Counter } from '../../../components/counter'

const notes = Array.from({ length: 12 }, (_, i) => 'Note ' + (i + 1) + ' of section ${n}')

export default function Section() {
  return (
    <>
      <h1 className="text-3xl font-bold">Section ${n}</h1>
      <div className="grid grid-cols-3 gap-4">
        {notes.map((note) => (
          <Card key={note} title={note}>
            <p className="text-sm text-gray-600">Filed under ${n}.</p>
          </Card>
        ))}
      </div>
      <Counter />
    </>
  )
}
`
}

const nav = `<nav className="flex gap-4 p-4">
        <Link href="/">Home</Link>
        <Link href="/products">Products</Link>
        <Link href="/about">About</Link>
      </nav>
      <main className="p-4">{children}</main>`

const list = (link: string) => `${link}
import { Card } from '../../components/card'
import { products } from '../../lib/products'

export default function Products() {
  return (
    <>
      <h1 className="text-3xl font-bold">Products</h1>
      <div className="grid grid-cols-3 gap-4">
        {products.map((p) => (
          <Card key={p.id} title={p.name}>
            <p>{p.about}</p>
            <Link href={'/products/' + p.id}>See it for {p.price}</Link>
          </Card>
        ))}
      </div>
    </>
  )
}
`

const detail = `<>
      <h1 className="text-3xl font-bold">{product.name}</h1>
      <p>{product.about}</p>
      <p>Price: {product.price}</p>
      <Counter />
    </>`

// Where the two differ: each as its own guide writes it.
const own: Record<Name, Record<string, string>> = {
  synreact: {
    'app/layout.tsx': `import type { ReactNode } from 'react'
import { Link } from 'synreact'
import './globals.css'

export const meta = { title: 'Shop' }

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      ${nav}
    </>
  )
}
`,
    'app/products/page.tsx': list("import { Link } from 'synreact'"),
    'app/products/[id]/page.tsx': `import { notFound, type LoadContext, type PageProps } from 'synreact'
import { Counter } from '../../../components/counter'
import { findProduct, type Product } from '../../../lib/products'

export const load = ({ params }: LoadContext) => findProduct(String(params.id)) ?? notFound()

export const meta = ({ data }: { data: Product }) => ({ title: data.name })

export default function ProductPage({ data: product }: PageProps<Product>) {
  return (
    ${detail}
  )
}
`,
  },
  next: {
    'next.config.mjs': `export default {
  output: 'standalone',
  outputFileTracingRoot: import.meta.dirname,
  turbopack: { root: import.meta.dirname },
  typescript: { ignoreBuildErrors: true },
}
`,
    'app/layout.tsx': `import type { ReactNode } from 'react'
import Link from 'next/link'
import './globals.css'

export const metadata = { title: 'Shop' }

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
      ${nav}
      </body>
    </html>
  )
}
`,
    'app/products/page.tsx': list("import Link from 'next/link'"),
    'app/products/[id]/page.tsx': `import { notFound } from 'next/navigation'
import { Counter } from '../../../components/counter'
import { findProduct } from '../../../lib/products'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ id: string }> }

export async function generateMetadata({ params }: Props) {
  return { title: findProduct((await params).id)?.name }
}

export default async function ProductPage({ params }: Props) {
  const product = findProduct((await params).id) ?? notFound()
  return (
    ${detail}
  )
}
`,
  },
}

export const appDir = (name: Name, size: Size) => path.join(work, `${name}-${size}`)

function writeSources(name: Name, size: Size) {
  const dir = appDir(name, size)
  for (const folder of ['app', 'components', 'lib', 'public']) fs.rmSync(path.join(dir, folder), { recursive: true, force: true })
  const files = { ...shared, ...own[name] }
  for (const [url] of routes(size)) {
    const n = url.match(/^\/s\/(\d+)$/)?.[1]
    if (n) files[`app/s/${n}/page.tsx`] = section(Number(n))
  }
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
    fs.writeFileSync(path.join(dir, file), content)
  }
}

const npm = (cwd: string, ...args: string[]) =>
  execFileSync('npm', [...args, '--no-audit', '--no-fund', '--loglevel=error'], { cwd, stdio: ['ignore', 'ignore', 'inherit'] })

// SynReact as a user gets it, not linked to this repository.
function pack() {
  const out = buildPackage(path.join(work, 'package'))
  const file = execFileSync('npm', ['pack', '--pack-destination', work, '--loglevel=error'], { cwd: out }).toString().trim()
  return path.join(work, file)
}

function manifest(name: Name, tarball: string) {
  const react = { react: versions.react, 'react-dom': versions.react }
  return {
    name: `bench-${name}`,
    private: true,
    type: 'module',
    dependencies: name === 'next' ? { next: versions.next, ...react } : { synreact: `file:${tarball}`, ...react },
  }
}

const tools = {
  tailwindcss: versions.tailwind,
  '@tailwindcss/postcss': versions.tailwind,
  '@types/react': '19.3.4',
  '@types/node': '24.19.5',
}

// A new tarball under an old name would be taken from the lock file.
function install(dir: string, info: object, ...args: string[]) {
  fs.mkdirSync(dir, { recursive: true })
  writeJson(path.join(dir, 'package.json'), info)
  for (const old of ['package-lock.json', 'node_modules/synreact']) fs.rmSync(path.join(dir, old), { recursive: true, force: true })
  npm(dir, 'install', ...args)
}

// Only what the framework itself needs, installed from nothing.
export const footprintDir = (name: Name) => path.join(work, `footprint-${name}`)

export function prepare() {
  fs.mkdirSync(work, { recursive: true })
  const tarball = pack()
  for (const name of names) {
    fs.rmSync(footprintDir(name), { recursive: true, force: true })
    install(footprintDir(name), manifest(name, tarball), '--omit=dev')
    for (const size of ['small', 'large'] as const) {
      const extra = name === 'next' ? { ...tools, typescript: versions.typescript } : tools
      install(appDir(name, size), { ...manifest(name, tarball), devDependencies: extra })
      writeSources(name, size)
    }
  }
}
