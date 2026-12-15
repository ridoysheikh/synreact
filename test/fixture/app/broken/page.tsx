export const render = 'browser'

export async function load() {
  // Fails once, so that retry has something to succeed at.
  const tries = Object.assign(window, { tries: ((window as { tries?: number }).tries ?? 0) + 1 }).tries
  if (tries === 1) throw new Error('boom')
}

export default function Broken() {
  return <h1>Recovered</h1>
}
