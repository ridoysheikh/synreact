import type { PageProps } from 'synreact'

export default function File({ params }: PageProps) {
  return <h1>File {params.name}</h1>
}
