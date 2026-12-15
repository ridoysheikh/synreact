// An app has no web origin of its own, so API paths need a base. The server has none either,
// and is told of each address it cannot resolve.
export function createFetch(apiBase?: string, unresolved?: (address: string) => void): typeof fetch {
  const base = apiBase?.replace(/\/$/, '')
  return (input, init) => {
    const isPath = typeof input === 'string' && input.startsWith('/') && !input.startsWith('//')
    const address = base && isPath ? base + input : input
    if (typeof address === 'string' && !URL.canParse(address)) unresolved?.(address)
    return fetch(address, init)
  }
}
