import { parseAnsi, withoutAnsi } from './ansi.ts'
import { h, icon } from './dom.ts'
import { label, type Issue, type Problem } from './issues.ts'
import { openInEditor, trace } from './server.ts'
import { place, type Frame, type TracedFrame } from './stack.ts'
import { issuesOf, type Actions, type State } from './state.ts'

const maxHeight = 200

const linked = (text: string) =>
  text.split(/(https?:\/\/[^\s)'"]+)/).map((part, i) => (i % 2 ? h('a', { href: part, target: '_blank', rel: 'noreferrer' }, part) : part))

const editButton = (frame: Frame, words?: string) =>
  h('button', { class: words ? 'edit' : 'small', 'aria-label': `Open ${frame.file} in the editor`, onclick: () => openInEditor(frame) }, icon('code'), words)

const codeLines = (code: string) =>
  code.split('\n').map((line) =>
    h('div', { class: withoutAnsi(line).trimStart().startsWith('>') ? 'bad' : undefined },
      ...parseAnsi(line).map(({ text, colour }) => (colour ? h('span', { class: colour }, text) : text))))

const box = (frame: Frame | undefined, editable: boolean, lines: Node[]) =>
  h('div', { class: 'box' },
    frame && h('div', { class: 'where' }, h('span', {}, place(frame) + (frame.name ? ` @ ${frame.name}` : '')), editable && editButton(frame, 'Open in Editor')),
    h('pre', { class: 'code', tabindex: 0 }, ...lines))

const diffBox = (diff: string) =>
  box(undefined, false, diff.split('\n').map((line) => h('div', { class: line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : undefined }, line)))

const frameRow = (frame: TracedFrame) =>
  h('div', { class: frame.ignored ? 'frame ignored' : 'frame' }, h('div', {}, frame.name, frame.own && editButton(frame)), h('p', {}, place(frame)))

function callStack(frames: TracedFrame[]) {
  const ignored = frames.filter((frame) => frame.ignored).length
  const rows = h('div')
  let all = false
  const words = h('span')
  const draw = () => {
    words.textContent = `${all ? 'Hide' : 'Show'} ${ignored} ignore-listed frame(s)`
    rows.replaceChildren(...frames.filter((frame) => all || !frame.ignored).map(frameRow))
  }
  draw()
  const toggle = h('button', { onclick: () => ((all = !all), draw()) }, words, icon('fold'))
  return h('div', { class: 'frames' }, h('div', { class: 'stack' }, h('span', {}, 'Call Stack', h('small', {}, String(frames.length))), ignored > 0 && toggle), rows)
}

// Filled in when the server has found the source.
function source({ frames }: Problem) {
  const part = h('div', { class: 'source' })
  if (frames.length)
    void trace(frames).then((traced) => {
      const own = traced.at === undefined ? undefined : traced.frames[traced.at]
      if (own && traced.code) part.append(box(own, true, codeLines(traced.code)))
      part.append(callStack(traced.frames))
    })
  return part
}

function messageOf(text: string) {
  const message = h('p', { class: 'message' }, ...linked(text))
  const part = h('div', {}, message)
  // Its height is known once it is on the page.
  requestAnimationFrame(() => {
    if (message.offsetHeight <= maxHeight) return
    message.classList.add('long')
    const more = h('button', { class: 'more' }, 'Show More')
    more.onclick = () => (message.classList.remove('long'), more.remove())
    part.append(more)
  })
  return part
}

// What another person, or a coding assistant, needs to see the error.
export async function issueText(issue: Issue, version: string) {
  const { frames, at, code = issue.code } = await trace(issue.frames)
  const where = issue.place ?? (at === undefined ? undefined : frames[at])
  const stack = frames.filter((frame) => !frame.ignored).map((frame) => `    at ${frame.name} (${place(frame, (at) => `:${at}`)})`)
  return [
    `## Error Type\n${label(issue)}`,
    `## Error Message\n${issue.message}${stack.length ? `\n\n${stack.join('\n')}` : ''}`,
    code && `## Code Frame\n${where ? `${place(where)}\n` : ''}${withoutAnsi(code)}`,
    issue.diff && `## Difference\n${issue.diff}`,
    ...issue.causes.map((cause) => `## Caused by\n${cause.name}: ${cause.message}`),
    `SynReact version: ${version} (Turbopack)`,
  ].filter(Boolean).join('\n\n')
}

function copyButton(issue: Issue, version: string) {
  const button = h('button', {
    class: 'small copy',
    'aria-label': 'Copy the error',
    async onclick() {
      const done = await issueText(issue, version).then((text) => navigator.clipboard.writeText(text)).then(() => true, () => false)
      button.replaceChildren(icon(done ? 'check' : 'cross'))
      setTimeout(() => button.replaceChildren(icon('copy')), 2000)
    },
  }, icon('copy'))
  return button
}

const body = (issue: Issue, version: string) =>
  h('div', { class: 'sheet2' },
    h('div', { class: 'heading' }, h('span', { class: 'label' }, label(issue)), copyButton(issue, version)),
    messageOf(issue.message),
    issue.diff !== undefined && diffBox(issue.diff),
    (issue.code !== undefined || issue.place) && box(issue.place, true, codeLines(issue.code ?? '')),
    source(issue),
    ...issue.causes.map((cause) =>
      h('div', { class: 'cause' }, h('span', { class: 'label' }, `Caused by: ${cause.name}`), messageOf(cause.message), source(cause))))

export function createDialog(state: State, actions: Actions, version: string) {
  const turn = (by: number) => {
    const next = (state.shown ?? 0) + by
    if (next >= 0 && next < issuesOf(state).length) actions.show(next)
  }
  const back = h('button', { class: 'small', 'aria-label': 'Previous issue', onclick: () => turn(-1) }, icon('left'))
  const next = h('button', { class: 'small', 'aria-label': 'Next issue', onclick: () => turn(1) }, icon('right'))
  const pages = h('span', { 'aria-live': 'polite' })
  const content = h('div')
  const dialog = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Issues', tabindex: -1 },
    h('div', { class: 'nav' },
      h('div', { class: 'pages' }, back, pages, next),
      h('span', { class: 'version' }, h('i'), `SynReact ${version} `, h('b', {}, 'Turbopack'))),
    content)
  const overlay = h('div', { class: 'overlay' }, dialog)
  // Beside the dialog.
  overlay.addEventListener('click', (event) => event.target === overlay && actions.show())
  overlay.addEventListener('keydown', (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!by) return
    // The page may have a use for these keys too.
    event.stopPropagation()
    turn(by)
  })

  let issue: Issue | undefined
  let focused: Element | null = null
  let overflow = ''
  function draw() {
    const all = issuesOf(state)
    const shown = state.shown === undefined ? undefined : all[state.shown]
    const { style } = document.documentElement
    if (shown && overlay.hidden) {
      focused = document.activeElement
      overflow = style.overflow
      style.overflow = 'hidden'
    }
    if (!shown && !overlay.hidden) {
      style.overflow = overflow
      if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
    }
    const opened = overlay.hidden && shown
    overlay.hidden = !shown
    if (shown) {
      pages.textContent = `${state.shown! + 1}/${all.length}`
      back.disabled = state.shown === 0
      next.disabled = state.shown === all.length - 1
      // One that came again is as it was, and keeps where it was scrolled to.
      if (shown.frames !== issue?.frames || shown.kind !== issue.kind) content.replaceChildren(body(shown, version))
    }
    issue = shown
    if (opened) dialog.focus({ preventScroll: true })
  }
  overlay.hidden = true
  return { element: overlay, draw }
}
