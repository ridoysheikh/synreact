export type ViewInfo = {
  url: string
  pattern?: string
  mode?: string
  params: Record<string, string | string[]>
  // How long the page's `load` took in this browser.
  ms?: number
  pending: boolean
  error?: string
}
// `fatal` is an error no page of the app shows. `logged` is one React has put in the console.
export type ErrorInfo = { error: unknown; fatal: boolean; logged: boolean }

export const viewEvent = 'synreact:view'
export const refreshEvent = 'synreact:refresh'
export const errorEvent = 'synreact:error'

export const reportError = (detail: ErrorInfo) => dispatchEvent(new CustomEvent(errorEvent, { detail }))

// What the panel says about the page on screen.
export function rows(view: ViewInfo): [string, string][] {
  const params = Object.entries(view.params)
  return [
    ['Route', view.pattern ?? 'no route matches'],
    ['Render', view.mode ?? '-'],
    ['Params', params.length ? params.map(([name, value]) => `${name}=${[value].flat().join('/')}`).join(', ') : 'none'],
    ['Load', view.pending ? 'running' : view.ms === undefined ? 'not run here' : `${Math.round(view.ms)} ms`],
    ...(view.error ? ([['Thrown', view.error]] as [string, string][]) : []),
  ]
}
