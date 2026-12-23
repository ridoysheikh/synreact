import { buildEvent, compilingEvent, messageOf, refreshEvent, rows, viewEvent, type ViewInfo } from './devtools.ts'
import { store, stored } from './storage.ts'

const hiddenKey = 'synreact:devtools-hidden'
// A build shorter than this shows no notice, which would only flicker.
const noticeDelay = 150

const style = `
:host{all:initial}
*{box-sizing:border-box}
[hidden]{display:none!important}
button{font:inherit;cursor:pointer}
.dot{position:fixed;left:16px;bottom:16px;z-index:2147483646;width:36px;height:36px;border-radius:50%;border:1px solid #3a3a42;background:#111114;color:#fff;font:700 15px/1 ui-sans-serif,system-ui,sans-serif;display:grid;place-items:center;box-shadow:0 2px 10px rgba(0,0,0,.35)}
.dot:hover{background:#1c1c21}
.bad{position:absolute;top:-3px;right:-3px;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:#e5484d;color:#fff;font:600 10px/16px ui-sans-serif,system-ui,sans-serif;text-align:center}
.panel{position:fixed;left:16px;bottom:60px;z-index:2147483646;width:340px;max-width:calc(100vw - 32px);max-height:60vh;overflow:auto;border:1px solid #3a3a42;border-radius:10px;background:#111114;color:#e8e8ec;font:12px/1.5 ui-monospace,monospace;box-shadow:0 8px 28px rgba(0,0,0,.45)}
.head{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid #2a2a30;font:600 12px/1 ui-sans-serif,system-ui,sans-serif}
.row{display:grid;grid-template-columns:64px 1fr;gap:8px;padding:6px 12px}
.row span:first-child{color:#8d8d97}
.row span:last-child{overflow-wrap:anywhere}
.err{margin:6px 12px;padding:8px;border-radius:6px;background:#2a1215;color:#ffb4b8;white-space:pre-wrap;overflow-wrap:anywhere}
.bar{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #2a2a30}
.bar button{padding:5px 10px;border:1px solid #3a3a42;border-radius:6px;background:#1c1c21;color:#e8e8ec}
.bar button:hover{background:#26262c}
.note{position:fixed;left:60px;bottom:20px;z-index:2147483646;display:flex;align-items:center;gap:8px;height:28px;padding:0 12px;border:1px solid #3a3a42;border-radius:14px;background:#111114;color:#e8e8ec;font:12px/1 ui-sans-serif,system-ui,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.35);pointer-events:none}
.dot[hidden]~.note{left:16px}
.spin{width:12px;height:12px;border:2px solid #3a3a42;border-top-color:#fff;border-radius:50%;animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(1turn)}}
`

function install() {
  const host = document.createElement('div')
  host.id = 'synreact-devtools'
  const root = host.attachShadow({ mode: 'open' })
  const css = document.createElement('style')
  css.textContent = style
  const button = document.createElement('button')
  button.className = 'dot'
  button.title = 'SynReact'
  button.setAttribute('aria-label', 'SynReact dev tools')
  button.textContent = 'S'
  const badge = document.createElement('span')
  badge.className = 'bad'
  badge.hidden = true
  const panel = document.createElement('div')
  panel.className = 'panel'
  panel.hidden = true
  const note = document.createElement('div')
  note.className = 'note'
  note.hidden = true
  note.setAttribute('role', 'status')
  const spinner = document.createElement('span')
  spinner.className = 'spin'
  note.append(spinner, 'Compiling…')
  root.append(css, panel, button, note)
  button.append(badge)

  let view: ViewInfo | undefined
  let build: string[] = []
  let caught: string[] = []
  let open = false
  let notice: ReturnType<typeof setTimeout> | undefined
  button.hidden = stored(hiddenKey) !== null

  const text = (tag: string, className: string, value: string) => {
    const node = document.createElement(tag)
    node.className = className
    node.textContent = value
    return node
  }
  function draw() {
    const problems = build.length + caught.length + (view?.error ? 1 : 0)
    badge.hidden = !problems
    badge.textContent = String(problems)
    panel.hidden = !open
    if (!open) return
    const head = text('div', 'head', 'SynReact')
    head.append(text('span', '', location.pathname))
    panel.replaceChildren(head)
    for (const [name, value] of view ? rows(view) : []) {
      const row = text('div', 'row', '')
      row.append(text('span', '', name), text('span', '', value))
      panel.append(row)
    }
    for (const message of [...build, ...caught]) panel.append(text('div', 'err', message))
    const bar = text('div', 'bar', '')
    const refresh = text('button', '', 'Run load again')
    refresh.onclick = () => dispatchEvent(new Event(refreshEvent))
    const clear = text('button', '', 'Clear errors')
    clear.onclick = () => ((caught = []), draw())
    const hide = text('button', '', 'Hide')
    hide.title = 'Until this tab is closed'
    hide.onclick = () => {
      store(hiddenKey, '1')
      button.hidden = true
      open = false
      draw()
    }
    bar.append(refresh, clear, hide)
    panel.append(bar)
  }

  button.onclick = () => ((open = !open), draw())
  addEventListener('keydown', (event) => event.key === 'Escape' && open && ((open = false), draw()))
  addEventListener(viewEvent, (event) => ((view = (event as CustomEvent<ViewInfo>).detail), draw()))
  addEventListener(buildEvent, (event) => ((build = (event as CustomEvent<string[]>).detail), draw()))
  addEventListener(compilingEvent, (event) => {
    clearTimeout(notice)
    if ((event as CustomEvent<boolean>).detail) notice = setTimeout(() => (note.hidden = false), noticeDelay)
    else note.hidden = true
  })
  addEventListener('error', (event) => ((caught = [...caught, event.message || 'Error'].slice(-20)), draw()))
  addEventListener('unhandledrejection', (event) => ((caught = [...caught, messageOf(event.reason)].slice(-20)), draw()))
  document.body.append(host)
}

// The entry runs again when routes change, and one indicator is enough.
const page = globalThis as { document?: Document; synreactDevtools?: boolean }
if (page.document && !page.synreactDevtools) {
  page.synreactDevtools = true
  if (document.body) install()
  else addEventListener('DOMContentLoaded', install)
}
