import type { PageProps } from 'synjs'

export default function File({ params }: PageProps) {
  return <h1>File {params.name}</h1>
}
