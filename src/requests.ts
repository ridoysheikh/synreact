import type http from 'node:http'
import colours from 'picocolors'

// A page or a request must not move the cursor or recolour the terminal.
export const plain = (text: string) =>
  text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')

const took = (ms: number) => (ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`)

// `GET /about 200 in 340ms (compile: 300ms, render: 40ms)`, once the answer is sent.
export function logRequest(req: http.IncomingMessage, res: http.ServerResponse, address = req.url ?? '') {
  const began = performance.now()
  let compiled: number | undefined
  let unbuilt = false
  // Not `finish`, which a cancelled request never reaches.
  res.once('close', () => {
    const end = performance.now()
    const request = ` ${req.method} ${plain(address)}`
    if (!res.writableFinished) return console.log(`${request} ${colours.dim(`cancelled after ${took(end - began)}`)}`)
    const status = (res.statusCode < 400 ? colours.green : res.statusCode < 500 ? colours.yellow : colours.red)(res.statusCode)
    const parts = unbuilt
      ? ' (still compiling, left to the browser)'
      : compiled === undefined ? '' : ` (compile: ${took(compiled - began)}, render: ${took(end - compiled)})`
    console.log(`${request} ${status} in ${took(end - began)}${colours.dim(parts)}`)
  })
  return {
    // The page is built, and rendering begins.
    compiled: () => void (compiled = performance.now()),
    // The page is sent without its content.
    unbuilt: () => void (unbuilt = true),
  }
}
