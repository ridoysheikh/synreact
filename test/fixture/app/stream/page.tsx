import { cookies, notFound, redirect, type LoadContext, type PageProps } from 'synreact'
import { basket } from './basket'

export const render = 'stream'

export async function load({ search, signal }: LoadContext) {
  const inBrowser = typeof window !== 'undefined'
  if (inBrowser) Object.assign(window, { streamLoads: ((window as { streamLoads?: number }).streamLoads ?? 0) + 1 })
  else signal.addEventListener('abort', () => console.log('STREAM ABORTED'))
  await new Promise((resolve) => setTimeout(resolve, inBrowser ? 0 : 700))
  if (search.has('gone')) notFound()
  if (search.has('away')) redirect('/server')
  if (search.has('fail') && !inBrowser) throw new Error('SECRET_STREAM')
  if (search.has('hang') && !inBrowser) await new Promise(() => {})
  if (search.has('cookie')) cookies().set('late', 'yes')
  if (search.has('basket')) basket.set('full')
  return inBrowser ? 'from the browser' : 'from the server </script>'
}

export const meta = ({ data }: { data: string }) => ({ title: `Stream ${data.slice(0, 15)}` })

export default function Stream({ data }: PageProps<string>) {
  return <h1>Stream {data}</h1>
}
