import { redirect, type LoadContext } from 'synreact'
import type { ReactNode } from 'react'

type Member = { name: string }

// A layout can load too. A redirect here guards every page under it, on the server and in the browser.
export async function load({ fetch, signal }: LoadContext) {
  const response = await fetch('/me', { signal })
  if (!response.ok) redirect('/')
  return (await response.json()) as Member
}

export default function Members({ children, data }: { children: ReactNode; data: Member }) {
  return (
    <>
      <p>Signed in as {data.name}</p>
      {children}
    </>
  )
}
