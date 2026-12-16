import type { LoadContext, PageProps } from 'synreact'

// No leading slash, so apiBase is not added, and only the browser can resolve it.
export async function load({ fetch }: LoadContext) {
  return (await fetch('files/readme.txt')).text()
}

export default function Relative({ data }: PageProps<string>) {
  return <h1>Relative: {data}</h1>
}
