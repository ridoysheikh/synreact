import { useSearchParams } from 'synreact'

export const render = 'browser'

export const load = () => {
  const loads = window as unknown as { addressLoads?: number }
  loads.addressLoads = (loads.addressLoads ?? 0) + 1
}

export default function Address() {
  const room = useSearchParams().get('room')
  return (
    <>
      <h1 id="room">Room {room ?? 'none'}</h1>
      <button id="replace" onClick={() => history.replaceState(null, '', '?room=2')}>Replace</button>
      <button id="push" onClick={() => history.pushState(null, '', '?room=3')}>Push</button>
    </>
  )
}
