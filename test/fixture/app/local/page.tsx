export const render = 'browser'

export default function Local() {
  return <h1>Local: {localStorage.getItem('name') ?? 'nobody'}</h1>
}
