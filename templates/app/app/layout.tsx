import type { ReactNode } from 'react'
import { Link } from 'synreact'
import './globals.css'

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <main>
      <nav>
        <Link href="/">Home</Link>
        <Link href="/products/1">Product 1</Link>
        <Link href="/products/2">Product 2</Link>
      </nav>
      {children}
    </main>
  )
}
