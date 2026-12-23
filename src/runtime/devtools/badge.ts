import { h, icon, logo } from './dom.ts'
import { draggable } from './drag.ts'
import { gap } from './styles.ts'
import { sizes } from './preferences.ts'
import { issuesOf, type Actions, type State } from './state.ts'

const plural = (count: number) => `${count} Issue${count === 1 ? '' : 's'}`

export function createBadge(state: State, actions: Actions) {
  const count = h('span', { class: 'count' })
  const mark = h(
    'button',
    {
      class: 'mark',
      'aria-label': 'SynReact dev tools. Drag to move the badge to another corner.',
      'aria-haspopup': 'menu',
      onclick: () => (state.folded && issuesOf(state).length ? actions.fold(false) : actions.open(state.panel ? undefined : 'menu')),
    },
    logo(),
  )
  const issues = h('button', { class: 'issues', onclick: () => actions.show(state.shown === undefined ? 0 : undefined) })
  const fold = h('button', { class: 'fold', 'aria-label': 'Collapse issues', onclick: () => actions.fold(true) }, icon('right'))
  const words = h('span')
  const status = h('div', { class: 'status', role: 'status' }, h('i'), words)
  const parts = h('div', { class: 'parts' }, mark, issues, status, fold)
  const tray = h('div', { class: 'tray' }, parts)
  const badge = h('div', { class: 'badge' }, tray, count)
  draggable(badge, {
    gap,
    corner: () => state.preferences.corner,
    locked: () => state.panel !== undefined,
    drop: (corner) => actions.prefer({ corner }),
  })

  let before = 0
  function draw() {
    const { length } = issuesOf(state)
    const folded = state.folded && length > 0
    badge.hidden = state.hidden && !length && !state.status
    badge.dataset.corner = state.preferences.corner
    badge.classList.toggle('folded', folded && !state.status)
    tray.style.zoom = count.style.zoom = String(sizes[state.preferences.size])
    mark.setAttribute('aria-expanded', String(state.panel !== undefined))
    status.hidden = !state.status
    if (state.status) {
      status.dataset.kind = state.status
      words.textContent = state.status === 'compiling' ? 'Compiling…' : 'Loading…'
    }
    issues.hidden = fold.hidden = !length || folded || Boolean(state.status)
    count.hidden = !folded || Boolean(state.status)
    count.textContent = String(length)
    if (length !== before) {
      issues.replaceChildren(h('span', { class: before ? 'new' : undefined }, plural(length)))
      issues.setAttribute('aria-label', `Show ${plural(length).toLowerCase()}`)
      before = length
    }
    // A width to move from and to, which `max-content` is not.
    if (!badge.hidden) tray.style.width = `${parts.offsetWidth}px`
  }
  return { element: badge, draw }
}
