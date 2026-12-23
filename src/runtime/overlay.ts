import { buildEvent, compilingEvent } from './devtools.ts'
import './indicator.ts'

type Frame = { action?: string; errors?: { message: string }[] }

const colours = /\u001b\[[0-9;]*m/g

// That a build has begun, or the errors of one that ended. Nothing for any other message.
export function buildState(data: string): 'building' | string[] | undefined {
  let frame: Frame
  try {
    frame = JSON.parse(data)
  } catch {
    return undefined
  }
  if (frame.action === 'building') return 'building'
  if (frame.action !== 'built' && frame.action !== 'sync') return undefined
  return (frame.errors ?? []).map((error) => error.message.replace(colours, '').trim())
}

// Longer waits while the server is away, so that a stopped server is not asked every 2 seconds for ever.
export const retryDelay = (attempt: number) => Math.min(2000 * 2 ** attempt, 30000)

const compiling = (running: boolean) => dispatchEvent(new CustomEvent(compilingEvent, { detail: running }))
const remove = () => document.getElementById('synreact-overlay')?.remove()

function show(errors: string[]) {
  dispatchEvent(new CustomEvent(buildEvent, { detail: errors }))
  remove()
  if (!errors.length) return
  const box = document.createElement('div')
  box.id = 'synreact-overlay'
  box.setAttribute('role', 'alert')
  box.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;overflow:auto;padding:24px;background:rgba(20,0,0,.92);color:#fff;font:14px/1.5 ui-monospace,monospace'
  const title = document.createElement('h2')
  title.textContent = errors.length > 1 ? `${errors.length} build errors` : 'Build error'
  title.style.cssText = 'margin:0 0 16px;color:#ff6b6b;font:inherit;font-weight:700'
  box.append(title)
  for (const message of errors) {
    const item = document.createElement('pre')
    item.textContent = message
    item.style.cssText = 'margin:0 0 16px;white-space:pre-wrap'
    box.append(item)
  }
  document.body.append(box)
}

// The bundler's own socket. It sends the current errors on connecting, and again after each build.
function watch(attempt = 0) {
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/turbopack-hmr`)
  socket.onopen = () => (attempt = 0)
  socket.onmessage = (event) => {
    const state = buildState(String(event.data))
    if (!state) return
    compiling(state === 'building')
    if (state !== 'building') show(state)
  }
  socket.onclose = () => {
    // The end of the build would never be heard.
    compiling(false)
    setTimeout(() => watch(attempt + 1), retryDelay(attempt))
  }
}

// The entry runs again when routes change, and one socket is enough.
const page = globalThis as { document?: unknown; synreactOverlay?: boolean }
if (page.document && !page.synreactOverlay) {
  page.synreactOverlay = true
  // The error covers every page until it is fixed, so it can be put away.
  document.addEventListener('keydown', (event) => event.key === 'Escape' && remove())
  watch()
}
