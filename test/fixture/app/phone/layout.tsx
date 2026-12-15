import type { ReactNode } from 'react'

export const platforms = ['android', 'ios']

export default function Phone({ children }: { children: ReactNode }) {
  return <div>{children}</div>
}
