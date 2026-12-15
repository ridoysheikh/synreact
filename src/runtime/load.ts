// An app has no web origin of its own, so API paths need a base.
export function createFetch(apiBase?: string): typeof fetch {
  const base = apiBase?.replace(/\/$/, '')
  return (input, init) => {
    const isPath = typeof input === 'string' && input.startsWith('/') && !input.startsWith('//')
    return fetch(base && isPath ? base + input : input, init)
  }
}
