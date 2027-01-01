import { cached, cookies, type PageProps } from 'synreact'

// Would show one visitor's name to all.
export const load = () => cached('name', 60, () => cookies().get('name') ?? 'nobody')

export default function Mistake({ data }: PageProps<string>) {
  return <h1>{data}</h1>
}
