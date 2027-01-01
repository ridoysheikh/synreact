import { useRouter, useSearchParams } from 'synreact'

export const render = 'browser'

// Goes where the address says, as a sign-in page often does.
export default function Leave() {
  const router = useRouter()
  const to = useSearchParams().get('to') ?? '/'
  return (
    <button id="go" onClick={() => router.push(to)}>
      Go
    </button>
  )
}
