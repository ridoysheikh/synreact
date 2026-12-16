import { useSearchParams } from 'synreact'

// Needs the browser only with ?wide, so that the static build can render the rest.
export default function Measure() {
  const wide = useSearchParams().has('wide')
  return <h1>Width {!wide || window.innerWidth > 0 ? 'ok' : 'none'}</h1>
}
