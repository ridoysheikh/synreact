import type { LoadContext, PageProps } from 'synreact'

export async function load({ search, signal }: LoadContext) {
  if (search.has('fail')) throw new Error('SECRET_DETAIL')
  if (search.has('hang')) await new Promise(() => signal.addEventListener('abort', () => console.log('HANG ABORTED')))
  const browser = globalThis as { loads?: number; window?: unknown }
  if (browser.window) browser.loads = (browser.loads ?? 0) + 1
  return 'server data'
}

export default function Server({ data }: PageProps<string>) {
  return <h1>Server: {data}</h1>
}
