import type { LoadContext, PageProps } from 'synreact'

export async function load({ signal }: LoadContext) {
  signal.addEventListener('abort', () => Object.assign(window, { slowAborted: true }))
  await new Promise((resolve) => setTimeout(resolve, 800))
  return 'slow data'
}

export default function Slow({ data }: PageProps<string>) {
  return <h1>Slow: {data}</h1>
}
