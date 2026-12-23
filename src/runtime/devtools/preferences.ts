import { corners, type Corner } from './drag.ts'
import { store, stored } from '../storage.ts'

export const themes = ['system', 'light', 'dark'] as const
export const sizes = { small: 0.875, medium: 1, large: 1.25 }
export type Preferences = { theme: (typeof themes)[number]; corner: Corner; size: keyof typeof sizes; shortcut: string }

const key = 'synreact:devtools'
const hiddenKey = 'synreact:devtools-hidden'

// Other versions, or the page itself, may have written something else.
export function readPreferences(text: string | null): Preferences {
  let found: Partial<Record<keyof Preferences, unknown>> = {}
  try {
    found = Object(JSON.parse(text ?? '{}'))
  } catch {}
  const oneOf = <T extends string>(value: unknown, known: readonly T[], otherwise: T) => known.find((one) => one === value) ?? otherwise
  return {
    theme: oneOf(found.theme, themes, 'system'),
    corner: oneOf(found.corner, corners, 'bottom-left'),
    size: oneOf(found.size, Object.keys(sizes) as (keyof typeof sizes)[], 'medium'),
    shortcut: typeof found.shortcut === 'string' ? found.shortcut : '',
  }
}

export const loadPreferences = () => readPreferences(stored(key, 'localStorage'))
export const savePreferences = (preferences: Preferences) => store(key, JSON.stringify(preferences), 'localStorage')
// Until the tab is closed.
export const loadHidden = () => stored(hiddenKey) !== null
export const saveHidden = (hidden: boolean) => store(hiddenKey, hidden ? '1' : null)

type Keys = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>

// `Ctrl+Shift+K`. Nothing for a key without Ctrl, Alt or Meta, which typing would press.
export function shortcutOf({ key, ctrlKey, metaKey, altKey, shiftKey }: Keys) {
  if (['Control', 'Meta', 'Alt', 'Shift', 'AltGraph'].includes(key) || !(ctrlKey || metaKey || altKey)) return ''
  const held = [ctrlKey && 'Ctrl', altKey && 'Alt', shiftKey && 'Shift', metaKey && 'Meta'].filter(Boolean)
  return [...held, key.length === 1 ? key.toUpperCase() : key].join('+')
}
