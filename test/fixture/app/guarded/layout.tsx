import { redirect, type LoadContext } from 'synreact'
import type { ReactNode } from 'react'

export function load({ search }: LoadContext) {
  if (search.has('deny')) redirect('/server')
  return 'LAYOUT_DATA'
}

export default function Guarded({ children, data }: { children: ReactNode; data: string }) {
  return <section id="guard">{data}: {children}</section>
}
