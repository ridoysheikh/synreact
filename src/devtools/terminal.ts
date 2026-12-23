import colours from 'picocolors'
import { place, type Frame } from '../runtime/devtools/stack.ts'
import { traceFrames, type Dirs } from './frames.ts'

export type LogEntry = { level: string; text: string; error: boolean; frames: Frame[] }

// A page must not move the cursor or recolour the terminal.
export const plain = (text: string) =>
  text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')

const paint: Record<string, (text: string) => string> = { error: colours.red, warn: colours.yellow }

async function written({ level, text, error, frames }: LogEntry, dirs: Dirs) {
  const head = `${colours.magenta('[browser]')} ${(paint[level] ?? String)(plain(text))}`
  const traced = await traceFrames(frames, dirs)
  const own = traced.at === undefined ? undefined : traced.frames[traced.at]
  if (!error) return head + (own ? colours.dim(` (${plain(place(own, (at) => `:${at}`))})`) : '')
  const stack = traced.frames
    .filter((frame) => !frame.ignored)
    .map((frame) => colours.dim(`    at ${plain(frame.name)} (${plain(place(frame, (at) => `:${at}`))})`))
  return [head, ...stack, ...(traced.code ? [traced.code] : [])].join('\n')
}

// One after another, so that a burst keeps its order and reads one source map at a time.
export function printer(dirs: Dirs) {
  let last = Promise.resolve()
  let waiting = 0
  return (entries: LogEntry[]) => {
    for (const entry of entries) {
      // A page that logs faster than this prints must not fill the memory.
      if (waiting >= 200) continue
      waiting++
      last = last
        .then(async () => {
          const text = await written(entry, dirs)
          const print = entry.level === 'error' ? console.error : entry.level === 'warn' ? console.warn : console.log
          print(text)
        })
        .catch(() => {})
        .finally(() => waiting--)
    }
  }
}
