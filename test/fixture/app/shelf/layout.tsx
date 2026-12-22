import type { ReactNode } from 'react'
import { Link } from 'synreact'

export const render = 'browser'

export const load = () => ({ name: 'SHELF_LAYOUT' })

export default function Shelf({ children, data: { name } }: { children: ReactNode; data: { name: string } }) {
  return (
    <section>
      <h2 id="shelf">{name}</h2>
      <Link href="/shelf/next">Next shelf</Link> <Link href="/shelf/broken">Broken shelf</Link>
      {children}
    </section>
  )
}
