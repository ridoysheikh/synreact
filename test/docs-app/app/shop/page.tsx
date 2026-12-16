import type { LoadContext, PageProps } from 'synreact'

// Needs the browser, so the server leaves this page to it.
export const render = 'browser'

export async function load({ fetch, signal }: LoadContext) {
  const response = await fetch('/items', { signal })
  return (await response.json()) as string[]
}

export default function Shop({ data }: PageProps<string[]>) {
  return (
    <ul>
      {data.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}
