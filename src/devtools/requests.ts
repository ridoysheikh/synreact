import type http from 'node:http'
import colours from 'picocolors'
import { plain } from './terminal.ts'

const took = (ms: number) => (ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`)

// `GET /about 200 in 340ms (compile: 300ms, render: 40ms)`, once the answer is sent.
export function logRequest(req: http.IncomingMessage, res: http.ServerResponse) {
  const began = performance.now()
  let compiled: number | undefined
  // Not `finish`, which a cancelled request never reaches.
  res.once('close', () => {
    const end = performance.now()
    const request = ` ${req.method} ${plain(req.url ?? '')}`
    if (!res.writableFinished) return console.log(`${request} ${colours.dim(`cancelled after ${took(end - began)}`)}`)
    const status = (res.statusCode < 400 ? colours.green : res.statusCode < 500 ? colours.yellow : colours.red)(res.statusCode)
    const parts = compiled === undefined ? '' : ` (compile: ${took(compiled - began)}, render: ${took(end - compiled)})`
    console.log(`${request} ${status} in ${took(end - began)}${colours.dim(parts)}`)
  })
  // Called when the page is built, and rendering begins.
  return () => (compiled = performance.now())
}
