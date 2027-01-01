'no cache'

import type { LoadContext, PageProps } from 'synreact'

export async function load({ fetch, signal }: LoadContext) {
  const response = await fetch('/balance', { signal })
  return (await response.json()) as number
}

export default function Balance({ data }: PageProps<number>) {
  return <p>Your balance is {data}.</p>
}
