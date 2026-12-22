import type { PageProps } from 'synreact'

export const load = async () => (await new Promise((done) => setTimeout(done, 400)), 'ROOT')

export default function Shelf({ data }: PageProps<string>) {
  return <h1>Shelf {data}</h1>
}
