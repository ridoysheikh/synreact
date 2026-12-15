export const render = 'static'

let renders = 0

export default function Once() {
  return <h1>Rendered {++renders} time</h1>
}
