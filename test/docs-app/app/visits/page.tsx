import { cookies } from 'synreact'

// On the server this reads the request and sets the response. In the browser it uses document.cookie.
export function load() {
  const visits = Number(cookies().get('visits') ?? 0) + 1
  cookies().set('visits', String(visits), { maxAge: 60 * 60 * 24 * 365 })
  return visits
}

export default function Visits({ data }: { data: number }) {
  return <p>Visit number {data}</p>
}
