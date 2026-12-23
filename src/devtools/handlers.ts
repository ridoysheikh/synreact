import type http from 'node:http'
import path from 'node:path'
import type { Handler } from '../server.ts'
import type { Frame } from '../runtime/devtools/stack.ts'
import { ownFile, traceFrames, type Dirs } from './frames.ts'
import { printer, type LogEntry } from './terminal.ts'

const bodyLimit = 1_000_000

async function readBody(req: http.IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req) {
    if ((size += part.length) > bodyLimit) throw new Error('Too large')
    parts.push(part)
  }
  return JSON.parse(Buffer.concat(parts).toString())
}

const text = (value: unknown) => (typeof value === 'string' ? value : undefined)
const count = (value: unknown) => (Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : undefined)
const list = (value: unknown) => (Array.isArray(value) ? value : []) as Record<string, unknown>[]

const framesOf = (value: unknown): Frame[] =>
  list(value).slice(0, 50).map((frame) => ({
    name: text(frame?.name) ?? '<unknown>',
    file: text(frame?.file),
    line: count(frame?.line),
    column: count(frame?.column),
  }))
const entriesOf = (value: unknown): LogEntry[] =>
  list(value).slice(0, 100).map((entry) => ({
    level: text(entry?.level) ?? 'log',
    text: text(entry?.text) ?? '',
    error: entry?.error === true,
    frames: framesOf(entry?.frames),
  }))

// What the dev tools in the page ask of the server.
export function devHandlers(dirs: Dirs): Record<string, Handler> {
  const print = printer(dirs)
  const json = (answer: (body: any, res: http.ServerResponse) => unknown): Handler => async (req, res) => {
    let body: unknown
    try {
      body = await readBody(req)
    } catch {
      return res.writeHead(400, { connection: 'close' }).end()
    }
    await answer(body, res)
  }
  return {
    frames: json(async (body, res) => {
      const traced = await traceFrames(framesOf(body), dirs)
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(traced))
    }),
    logs: json((body, res) => {
      print(entriesOf(body))
      res.writeHead(204).end()
    }),
    editor: json(async (body, res) => {
      const name = text(body?.file) ?? ''
      // Frames are named from the project, and build errors from the root.
      const file = [dirs.projectDir, dirs.rootDir]
        .map((dir) => ownFile(path.resolve(dir, name), dirs.rootDir))
        .find((found) => found !== undefined)
      if (!file) return res.writeHead(404).end()
      const { default: launch } = await import('launch-editor')
      launch(`${file}:${count(body.line) ?? 1}:${count(body.column) ?? 1}`)
      res.writeHead(204).end()
    }),
  }
}
