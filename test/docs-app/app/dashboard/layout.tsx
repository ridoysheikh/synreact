import type { ReactNode } from 'react'

// Sent with every page under this layout. A page's own headers win.
export const headers = {
  'cache-control': 'private, no-store',
  'x-frame-options': 'DENY',
}

export default function Dashboard({ children }: { children: ReactNode }) {
  return <main>{children}</main>
}
