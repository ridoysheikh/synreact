// What the server writes into the page. `path` and `search` say which URL the data is for.
export type Payload = {
  path: string
  search: string
  data?: unknown
  // Of the layouts that have a `load`, root first.
  layoutData?: unknown[]
  // What the stores held on the server.
  stores?: Record<string, unknown>
  notFound?: boolean
  // Where the proxy rewrote to.
  rewrite?: string
}

export const payloadId = 'synreact-data'
// What shows beside the empty root until the first page does.
export const loaderId = 'synreact-loader'

// Without a `<` the data cannot end its script or open a comment.
export const payloadTag = (payload: Payload) =>
  `<script type="application/json" id="${payloadId}">${JSON.stringify(payload).replaceAll('<', '\\u003c')}</script>`
