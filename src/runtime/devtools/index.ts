import { createBadge } from './badge.ts'
import { createDialog } from './dialog.ts'
import { h } from './dom.ts'
import { onEdit } from './edits.ts'
import { refreshEvent, viewEvent, type ViewInfo } from './events.ts'
import { addIssue, buildIssue, type Issue } from './issues.ts'
import { createPanels } from './panels.ts'
import { loadHidden, loadPreferences, saveHidden, savePreferences, shortcutOf } from './preferences.ts'
import { watchErrors, type LogLevel } from './report.ts'
import { watchBuilds } from './socket.ts'
import { issuesOf, type Actions, type State } from './state.ts'
import { css } from './styles.ts'

// What ends sooner than this shows no status, which would only flicker. One that shows stays as long.
const statusDelay = 200
const undoTime = 5000

const settings: { log: LogLevel; version: string } = JSON.parse(process.env.SYNREACT_DEVTOOLS || '{"log":"warn","version":""}')

function install() {
  const state: State = {
    build: [], caught: [], folded: false, hidden: loadHidden(), undo: false, preferences: loadPreferences(),
  }
  const actions: Actions = {
    show(index) {
      state.shown = index
      if (index !== undefined) state.panel = undefined
      draw()
    },
    open(panel) {
      state.panel = panel
      draw()
      if (!panel) badge.element.querySelector<HTMLElement>('.mark')?.focus({ preventScroll: true })
    },
    fold(folded) {
      state.folded = folded
      draw()
    },
    hide(hidden) {
      clearTimeout(undoTimer)
      state.hidden = state.undo = hidden
      if (hidden) {
        state.panel = undefined
        undoTimer = setTimeout(() => ((state.undo = false), draw()), undoTime)
      }
      saveHidden(hidden)
      draw()
    },
    prefer(change) {
      Object.assign(state.preferences, change)
      savePreferences(state.preferences)
      draw()
    },
    again: () => dispatchEvent(new Event(refreshEvent)),
  }
  let undoTimer: ReturnType<typeof setTimeout> | undefined

  const badge = createBadge(state, actions)
  const dialog = createDialog(state, actions, settings.version)
  const panels = createPanels(state, actions)
  const notice = h('div', { class: 'notice', role: 'status' }, 'Indicator hidden', h('button', { onclick: () => actions.hide(false) }, 'Undo'))
  const root = h('div', { class: 'root' }, dialog.element, panels.element, notice, badge.element)
  const host = h('div', { id: 'synreact-devtools' })
  const shadow = host.attachShadow({ mode: 'open' })
  // Not a <style>, which a content policy of the page may forbid.
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  shadow.adoptedStyleSheets = [sheet]
  shadow.append(root)

  const darkSystem = matchMedia('(prefers-color-scheme: dark)')
  function draw() {
    const { theme, corner } = state.preferences
    root.dataset.theme = theme === 'system' ? (darkSystem.matches ? 'dark' : 'light') : theme
    notice.hidden = !state.undo
    notice.dataset.corner = corner
    dialog.draw()
    panels.draw()
    badge.draw()
  }
  darkSystem.addEventListener('change', draw)
  // Once for a burst of errors, and not while React renders.
  let waiting = false
  function drawSoon() {
    if (waiting) return
    waiting = true
    setTimeout(() => ((waiting = false), draw()))
  }

  let compiling = false
  let statusTimer: ReturnType<typeof setTimeout> | undefined
  function showStatus() {
    const next = compiling ? 'compiling' : state.view?.pending ? 'loading' : undefined
    clearTimeout(statusTimer)
    if (next !== state.status) statusTimer = setTimeout(() => ((state.status = next), draw()), statusDelay)
  }

  function add(issue: Issue) {
    const before = state.caught
    state.caught = addIssue(before, issue)
    if (state.caught.length > before.length) state.folded = false
    const at = state.caught.findIndex((one) => one.at === issue.at)
    // One that is being read stays.
    if (issue.fatal && state.shown === undefined) state.shown = state.build.length + at
    drawSoon()
  }

  // An edit may have mended what went wrong before it. What it did not will come again.
  onEdit(() => {
    const now = performance.now()
    setTimeout(() => {
      const reading = readIssue()
      const old = state.caught.filter((issue) => issue.at < now)
      if (!old.length) return
      state.caught = state.caught.filter((issue) => issue.at >= now)
      keepReading(reading)
      if (old.some((issue) => issue.stuck)) actions.again()
      draw()
    })
  })
  const readIssue = () => (state.shown === undefined ? undefined : issuesOf(state)[state.shown])
  function keepReading(issue?: Issue) {
    const at = issue ? issuesOf(state).indexOf(issue) : -1
    state.shown = at < 0 ? undefined : at
  }

  addEventListener(viewEvent, (event) => {
    state.view = (event as CustomEvent<ViewInfo>).detail
    showStatus()
    draw()
  })

  function setCompiling(running: boolean) {
    compiling = running
    showStatus()
  }
  function built(errors: string[]) {
    setCompiling(false)
    const news = errors.join() !== state.build.map((issue) => issue.text).join()
    if (news) {
      const reading = readIssue()
      state.build = errors.map((text) => buildIssue(text, performance.now()))
      if (errors.length) state.shown = 0
      else keepReading(reading)
    }
    draw()
  }

  watchErrors(settings.log, add)
  watchBuilds({
    building: () => setCompiling(true),
    built,
    lost: () => setCompiling(false),
  })

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.panel) actions.open()
    else if (event.key === 'Escape' && state.shown !== undefined) actions.show()
    else if (state.preferences.shortcut && shortcutOf(event) === state.preferences.shortcut) {
      event.preventDefault()
      actions.hide(!state.hidden)
    }
  })
  document.addEventListener('pointerdown', (event) => {
    const path = event.composedPath()
    if (state.panel && !path.includes(panels.element) && !path.includes(badge.element)) actions.open()
  })
  // Keeps Tab in the overlay, which covers the page.
  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab' || state.shown === undefined || state.panel) return
    const all = [...root.querySelectorAll<HTMLElement>('.dialog button:not(:disabled),.dialog a,.dialog [tabindex="0"],.badge button')]
      .filter((one) => one.offsetParent !== null || one.getClientRects().length)
    const [first, last] = [all[0], all.at(-1)]
    const { activeElement } = shadow
    if (event.shiftKey ? activeElement === first || activeElement === dialog.element.firstElementChild : activeElement === last) {
      event.preventDefault()
      ;(event.shiftKey ? last : first)?.focus()
    }
  })

  const mount = () => (document.body.append(host), draw())
  if (document.body) mount()
  else addEventListener('DOMContentLoaded', mount)
}

// The entry runs again when routes change, and one is enough.
const page = globalThis as { document?: Document; synreactDevtools?: boolean }
if (page.document && !page.synreactDevtools) {
  page.synreactDevtools = true
  install()
}
