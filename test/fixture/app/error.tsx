import type { ErrorProps } from 'synjs'

export default function ErrorPage({ error, retry }: ErrorProps) {
  return (
    <>
      <h1>Failed: {error.message}</h1>
      <button id="retry" onClick={retry}>
        Retry
      </button>
    </>
  )
}
