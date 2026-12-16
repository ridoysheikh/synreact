import { useCookie, useLocalStorage, useMediaQuery, useOnline } from 'synreact'

// These render on the server too: there they give the first value, and the real one comes after the page loads.
export default function Settings() {
  const [theme, setTheme] = useCookie('theme')
  const [name, setName] = useLocalStorage('name', 'guest')
  const wide = useMediaQuery('(min-width: 800px)')
  const online = useOnline()
  return (
    <>
      <p>Theme {theme ?? 'light'}, {name}, {wide ? 'wide' : 'narrow'}, {online ? 'online' : 'offline'}</p>
      <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>Switch theme</button>
      <button onClick={() => setName('Ann')}>Be Ann</button>
    </>
  )
}
