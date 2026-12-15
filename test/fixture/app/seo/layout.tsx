import type { ReactNode } from 'react'

export const meta = {
  title: { template: '%s | Seo Shop', default: 'Seo Shop' },
  description: 'From the layout',
  openGraph: { siteName: 'Seo Shop' },
}

export const headers = { 'x-seo': 'layout', 'x-both': 'layout' }

export default function Seo({ children }: { children: ReactNode }) {
  return <div id="seo">{children}</div>
}
