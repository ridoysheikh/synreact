import { useState, type ReactNode } from 'react'
import { Link, platform, usePathname } from 'synreact'
import './globals.css'

export default function Layout({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0)
  return (
    <main className="mx-auto max-w-xl p-8">
      <nav className="mb-4 flex gap-4">
        <Link href="/">Home</Link>
        <Link href="/products/7">Product 7</Link>
        <Link href="https://example.com/">External</Link>
        <Link href="/slow">Slow</Link>
        <Link href="/data">Data</Link>
        <Link href="/shelf">Shelf</Link>
        <Link href="/broken">Broken</Link>
        <Link href="/old">Old</Link>
        <Link href="/nope">Nope</Link>
      </nav>
      <button id="count" onClick={() => setCount(count + 1)}>
        Layout count {count}
      </button>
      <p id="path">{usePathname()}</p>
      <p id="platform">{platform}</p>
      {children}
    </main>
  )
}
