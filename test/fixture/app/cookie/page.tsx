import { cookies } from 'synreact'

export function load() {
  const visits = Number(cookies().get('visits') ?? 0) + 1
  cookies().set('visits', String(visits), { maxAge: 3600 })
  return visits
}

export default function Cookie({ data }: { data: number }) {
  return <h1>Visits {data}</h1>
}
