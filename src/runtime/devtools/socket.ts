type Message = { action?: string; errors?: { message: string }[] }

// That a build has begun, or the errors of one that ended. Nothing for any other message.
export function buildState(data: string): 'building' | string[] | undefined {
  let message: Message
  try {
    message = JSON.parse(data)
  } catch {
    return undefined
  }
  if (message.action === 'building') return 'building'
  if (message.action !== 'built' && message.action !== 'sync') return undefined
  return (message.errors ?? []).map((error) => error.message.trim())
}

// Longer waits while the server is away, so that a stopped server is not asked every 2 seconds for ever.
export const retryDelay = (attempt: number) => Math.min(2000 * 2 ** attempt, 30000)

type Listener = { building(): void; built(errors: string[]): void; lost(): void }

// The bundler's own socket. It sends the current errors on connecting, and again after each build.
export function watchBuilds(listener: Listener, attempt = 0) {
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/turbopack-hmr`)
  socket.onopen = () => (attempt = 0)
  socket.onmessage = (event) => {
    const state = buildState(String(event.data))
    if (state === 'building') listener.building()
    else if (state) listener.built(state)
  }
  socket.onclose = () => {
    // The end of the build would never be heard.
    listener.lost()
    setTimeout(() => watchBuilds(listener, attempt + 1), retryDelay(attempt))
  }
}
