import { notFound } from 'synreact'

export async function load() {
  notFound()
}

// Reads data there never is, as a page's `meta` may.
export const meta = ({ data }: { data: { name: string } }) => ({ title: data.name })

export default function Missing() {
  return null
}
