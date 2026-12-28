import { useState, type ReactNode } from 'react'
import { basket } from './basket'

export const meta = { title: 'Streaming', description: 'Known at once' }

export default function StreamLayout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <section>
      <button id="open" onClick={() => setOpen(true)}>{open ? 'Open' : 'Closed'}</button>
      <p id="basket">{basket.use()}</p>
      {children}
    </section>
  )
}
