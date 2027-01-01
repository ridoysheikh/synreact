import { cached, invalidate, Link, useRouter, type PageProps } from 'synreact'

// Counts on the server for all visitors, and in a browser for its tab.
let gets = 0

export const load = () => cached('gets', 60, () => ++gets)

export default function Kept({ data }: PageProps<number>) {
  const router = useRouter()
  const drop = () => {
    invalidate('gets')
    router.replace('/kept')
  }
  return (
    <>
      <h1>Got {data}</h1>
      <Link href="/">Home</Link>
      <button id="drop" onClick={drop}>
        Drop
      </button>
    </>
  )
}
