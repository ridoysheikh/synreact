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

export const viewEvent = 'synreact:view'
export const refreshEvent = 'synreact:refresh'
export const buildEvent = 'synreact:build'
// Its detail says whether a build is running.
export const compilingEvent = 'synreact:compiling'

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

export const messageOf = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason))
