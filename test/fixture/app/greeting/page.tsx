import { createStore, useCookie } from 'synreact'

const bag = createStore('bag', [] as string[], { persist: 'cookie' })

export default function Greeting() {
  const [name] = useCookie('name')
  return (
    <h1>
      Hello {name ?? 'stranger'}: {bag.use().join(',')}
    </h1>
  )
}
