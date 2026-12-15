// What the server writes into the page. `path` and `search` say which URL the data is for.
export type Payload = {
  path: string
  search: string
  data?: unknown
  notFound?: boolean
  // The proxy ran for this request. Without it, the browser asks the proxy itself.
  proxied?: true
  // Where the proxy rewrote to.
  rewrite?: string
}

export const payloadId = 'synjs-data'

// Without a `<` the data cannot end its script or open a comment.
export const payloadTag = (payload: Payload) =>
  `<script type="application/json" id="${payloadId}">${JSON.stringify(payload).replaceAll('<', '\\u003c')}</script>`
