import { h, icon } from './dom.ts'
import { corners } from './drag.ts'
import { rows } from './events.ts'
import { shortcutOf, sizes, themes, type Preferences } from './preferences.ts'
import { issuesOf, type Actions, type Panel, type State } from './state.ts'

const words = (name: string) => (name[0]!.toUpperCase() + name.slice(1)).replace('-', ' ')

const modes: Record<string, string> = { server: 'Server', static: 'Static', stream: 'Stream', browser: 'Browser' }

function menu(state: State, actions: Actions) {
  const { length } = issuesOf(state)
  const item = (name: string, value: Node | string, onclick: () => void) =>
    h('button', { class: 'item', role: 'menuitem', tabindex: -1, onclick }, h('span', {}, name), h('span', {}, value))
  const items = h('div', { class: 'items' },
    length > 0 && h('button', { class: 'item', role: 'menuitem', tabindex: -1, onclick: () => (actions.open(), actions.show(0)) },
      h('span', {}, 'Diagnostics'), h('span', {}, h('i', { class: 'dot' }), String(length))),
    item('Route', modes[state.view?.mode ?? ''] ?? '-', () => actions.open('route')),
    h('div', { class: 'item still' }, h('span', {}, 'Bundler'), h('span', {}, 'Turbopack')),
    item('Route Info', icon('right'), () => actions.open('route')))
  const panel = h('div', { class: 'panel menu', role: 'menu', 'aria-label': 'SynReact dev tools' }, items,
    h('div', { class: 'items foot' }, item('Preferences', icon('settings'), () => actions.open('preferences'))))
  panel.addEventListener('keydown', (event) => {
    const all = [...panel.querySelectorAll('button')]
    const at = all.findIndex((one) => one.matches(':focus'))
    const next = { ArrowDown: (at + 1) % all.length, ArrowUp: (at - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    all[next]!.focus()
  })
  return panel
}

const sheet = (title: string, actions: Actions, ...children: Node[]) =>
  h('div', { class: 'panel sheet', role: 'dialog', 'aria-label': title, tabindex: -1 },
    h('div', { class: 'top' }, title, h('button', { class: 'small close', 'aria-label': 'Close', onclick: () => actions.open() }, icon('cross'))),
    h('div', { class: 'body' }, ...children))

const route = (state: State, actions: Actions) =>
  sheet('Route Info', actions,
    ...(state.view ? rows(state.view) : []).map(([name, value]) => h('div', { class: 'row' }, h('span', {}, name), h('span', {}, value))),
    h('hr'),
    h('button', { class: 'plain wide', onclick: actions.again }, 'Run load again'))

function preferences(state: State, actions: Actions) {
  const chosen = state.preferences
  const pref = (title: string, about: string, control: Node) =>
    h('div', { class: 'pref' }, h('span', {}, title, h('small', {}, about)), control)
  const choice = (key: Exclude<keyof Preferences, 'shortcut'>, title: string, options: readonly string[]) =>
    h('select', { class: 'plain', 'aria-label': title, onchange: (event: Event) => actions.prefer({ [key]: (event.target as HTMLSelectElement).value }) },
      ...options.map((name) => h('option', { value: name, selected: name === chosen[key] }, words(name))))
  const record = h('button', {
    class: 'plain record',
    onclick() {
      if (chosen.shortcut) actions.prefer({ shortcut: '' })
      record.textContent = 'Press the keys…'
      record.onkeydown = (event) => {
        if (event.key === 'Tab') return
        event.preventDefault()
        event.stopPropagation()
        const shortcut = shortcutOf(event)
        if (!shortcut && event.key !== 'Escape') return
        record.onkeydown = null
        actions.prefer({ shortcut })
        record.textContent = shortcut || 'Record shortcut'
      }
    },
  }, chosen.shortcut || 'Record shortcut')
  return sheet('Preferences', actions,
    h('h3', {}, 'Appearance'),
    pref('Theme', 'Light, dark, or as your system.', choice('theme', 'Theme', themes)),
    pref('Position', 'Corner of the badge. You can also drag it.', choice('corner', 'Position', corners)),
    pref('Size', 'Of the badge and the panels.', choice('size', 'Size', Object.keys(sizes))),
    h('hr'),
    h('h3', {}, 'Indicator'),
    pref('Show indicator', 'Off until the tab is closed. Issues still appear.',
      h('button', { class: 'switch', role: 'switch', 'aria-label': 'Show indicator', 'aria-checked': String(!state.hidden), onclick: () => actions.hide(!state.hidden) })),
    pref('Shortcut', 'Shows and hides the indicator.', record))
}

const panels: Record<Panel, (state: State, actions: Actions) => HTMLElement> = { menu, route, preferences }

export function createPanels(state: State, actions: Actions) {
  const element = h('div')
  let shown: Panel | undefined
  function draw() {
    const fresh = shown !== state.panel
    shown = state.panel
    if (!shown) return element.replaceChildren()
    // Preferences keep what they show themselves, and drawing them again would lose the focus.
    if (fresh || shown !== 'preferences') {
      const panel = panels[shown](state, actions)
      const focused = !fresh && element.contains(element.querySelector(':focus'))
      element.replaceChildren(panel)
      if (fresh || focused) (panel.querySelector<HTMLElement>('[role=menuitem]') ?? panel).focus({ preventScroll: true })
    }
    const panel = element.firstElementChild as HTMLElement
    panel.dataset.corner = state.preferences.corner
    panel.style.zoom = String(sizes[state.preferences.size])
  }
  return { element, draw }
}
