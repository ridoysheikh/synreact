import { notFound, type PageProps } from 'synreact'

export const render = 'static'
export const revalidate = 1

let made = 0

// Made twice, then fails once, then is gone.
export const load = () => {
  made++
  if (made === 3) throw new Error('RENEWAL_FAILS')
  if (made > 3) notFound()
  return made
}

export default function Renewed({ data }: PageProps<number>) {
  return <h1>Made {data}</h1>
}
