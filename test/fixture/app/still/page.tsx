import { useState } from 'react'
import { Link, useRouter, useSearchParams } from 'synreact'

function rendered(name: string) {
  if (typeof window === 'undefined') return
  const seen = window as unknown as { renders?: Record<string, number> }
  seen.renders ??= {}
  seen.renders[name] = (seen.renders[name] ?? 0) + 1
}

function Mover() {
  rendered('mover')
  const { push } = useRouter()
  return <button onClick={() => push('/')}>Leave</button>
}

function Filter() {
  return <p id="filter">Filter {useSearchParams().get('q') ?? 'none'}</p>
}

export default function Still() {
  rendered('page')
  const [count, setCount] = useState(0)
  return (
    <>
      <h1>Still</h1>
      <button id="clicks" onClick={() => setCount(count + 1)}>Clicks {count}</button>
      <Link href="/">Home</Link>
      <Mover />
      <Filter />
    </>
  )
}
