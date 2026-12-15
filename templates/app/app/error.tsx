import type { ErrorProps } from 'synjs'

export default function ErrorPage({ error, retry }: ErrorProps) {
  return (
    <>
      <h1>Something went wrong</h1>
      <p>{error.message}</p>
      <button onClick={retry}>Try again</button>
    </>
  )
}
