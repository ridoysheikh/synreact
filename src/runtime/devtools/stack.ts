export type Frame = { name: string; file?: string; line?: number; column?: number }
// A frame in the source, as the dev server traced it.
export type TracedFrame = Frame & {
  // Of a library or of the framework itself.
  ignored: boolean
  // A file of the project, which an editor can open.
  own: boolean
}
export type Traced = {
  frames: TracedFrame[]
  // The lines around the first frame of the project, coloured for a terminal.
  code?: string
  // Which frame that is.
  at?: number
}

const chrome = /^\s*at (?:async )?(?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/
const bare = /^\s*at (.+?)(?: \(<anonymous>\))?$/
// Firefox and Safari.
const other = /^(.*?)@(.+?):(\d+):(\d+)$/

export function parseStack(stack: string): Frame[] {
  return stack.split('\n').flatMap((text): Frame[] => {
    const [, name, file, line, column] = text.match(chrome) ?? text.match(other) ?? []
    if (file) return [{ name: name || '<unknown>', file, line: Number(line), column: Number(column) }]
    const [, only] = text.match(bare) ?? []
    return only ? [{ name: only }] : []
  })
}

export const place = ({ file, line, column }: Frame, mark = (at: string) => ` (${at})`) =>
  file ? file + (line ? mark(`${line}:${column ?? 1}`) : '') : '<anonymous>'
