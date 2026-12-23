import { useEffect } from 'react'
import type { HeadersContext } from 'synreact'

export const headers = ({ url }: HeadersContext): Record<string, string> =>
  url.searchParams.has('open') ? { 'content-security-policy': 'frame-ancestors *' } : {}

export default function Framed() {
  useEffect(() => parent.postMessage('shown', '*'), [])
  return <h1>Framed</h1>
}
