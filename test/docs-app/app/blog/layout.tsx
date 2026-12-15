import type { ReactNode } from 'react'

// A layout's meta applies to every page under it. A page's own meta wins.
export const meta = {
  title: { template: '%s | The Blog', default: 'The Blog' },
  description: 'Notes on tea.',
  openGraph: { siteName: 'The Blog' },
}

export default function BlogLayout({ children }: { children: ReactNode }) {
  return <main>{children}</main>
}
