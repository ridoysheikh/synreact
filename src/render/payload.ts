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
  // The page is sent without its data, which comes at the end of the document.
  pending?: true
}
// That end. `failed` leaves the page to the browser.
export type Late = Pick<Payload, 'data' | 'layoutData' | 'stores' | 'notFound'> & { redirect?: string; failed?: true }


export const payloadId = 'synreact-data'
export const lateId = 'synreact-late'
// What shows beside the empty root until the first page does.
export const loaderId = 'synreact-loader'

// Without a `<` the data cannot end its script or open a comment.
const dataTag = (id: string, data: unknown) =>
  `<script type="application/json" id="${id}">${JSON.stringify(data).replaceAll('<', '\\u003c')}</script>`
export const payloadTag = (payload: Payload) => dataTag(payloadId, payload)
export const lateTag = (late: Late) => dataTag(lateId, late)
