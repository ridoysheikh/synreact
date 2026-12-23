import { publicPath } from '../../paths.ts'
import type { Frame, Traced } from './stack.ts'

const post = (name: string, body: unknown, keepalive = false) =>
  fetch(`${publicPath}${name}`, { method: 'POST', body: JSON.stringify(body), keepalive })

const traces = new WeakMap<Frame[], Promise<Traced>>()

// Where the frames are in the source. As they came, if the server is gone.
export function trace(frames: Frame[]) {
  let traced = traces.get(frames)
  if (!traced) {
    const lost = { frames: frames.map((frame) => ({ ...frame, ignored: false, own: false })) }
    traced = frames.length
      ? post('frames', frames).then((answer) => (answer.ok ? answer.json() : lost), () => lost)
      : Promise.resolve(lost)
    traces.set(frames, traced)
  }
  return traced
}

export const openInEditor = ({ file, line, column }: Frame) => void post('editor', { file, line, column }).catch(() => {})
export const sendLogs = (entries: unknown[], leaving: boolean) => void post('logs', entries, leaving).catch(() => {})
