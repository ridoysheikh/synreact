export const render = 'browser'

export default function Flaky() {
  if (!(window as unknown as { allow?: boolean }).allow) throw new Error('not yet')
  return <h1>Flaky page</h1>
}
