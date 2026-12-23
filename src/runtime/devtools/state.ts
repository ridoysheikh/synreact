import type { ViewInfo } from './events.ts'
import type { Issue } from './issues.ts'
import type { Preferences } from './preferences.ts'

export type Panel = 'menu' | 'route' | 'preferences'
export type State = {
  // Those of the build come first.
  build: Issue[]
  caught: Issue[]
  view?: ViewInfo
  status?: 'compiling' | 'loading'
  // Which issue the overlay shows, if it is open.
  shown?: number
  panel?: Panel
  // The issues are put into the logo.
  folded: boolean
  hidden: boolean
  // Just hidden, which can still be undone.
  undo: boolean
  preferences: Preferences
}

export const issuesOf = ({ build, caught }: State) => [...build, ...caught]

export type Actions = {
  show(index?: number): void
  open(panel?: Panel): void
  fold(folded: boolean): void
  hide(hidden: boolean): void
  prefer(change: Partial<Preferences>): void
  again(): void
}
