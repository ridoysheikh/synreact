import { createStore, useLocalStorage, useMediaQuery } from 'synreact'

const picks = createStore('picks', [] as string[])

export function load() {
  picks.set(['from the server'])
  return 1
}

export default function State() {
  const [who] = useLocalStorage('who', 'nobody')
  const wide = useMediaQuery('(min-width: 1px)')
  return (
    <>
      <p id="picks">{picks.use().join(',')}</p>
      <p id="who">{who}</p>
      <p id="wide">{String(wide)}</p>
    </>
  )
}
