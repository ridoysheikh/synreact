export const render = 'browser'

// Needs a browser as soon as it is imported, as many browser-only libraries do.
const storage = window.localStorage

export default function Local() {
  return <h1>Local: {storage.getItem('name') ?? 'nobody'}</h1>
}
