import type { LoadContext, PageProps } from 'synjs'

export async function load({ fetch, signal }: LoadContext) {
  const response = await fetch('/items', { signal })
  return (await response.json()) as string
}

export default function Data({ data }: PageProps<string>) {
  return <h1>Data: {data}</h1>
}
