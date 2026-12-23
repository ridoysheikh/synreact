import { captureOwnerStack } from 'react'
import { isSignal } from '../signals.ts'
import { errorEvent, type ErrorInfo } from './events.ts'
import { formatArgs } from './format.ts'
import { consoleIssue, loggedError, thrownIssue, type Issue } from './issues.ts'
import { sendLogs } from './server.ts'
import { parseStack, type Frame } from './stack.ts'

export type LogLevel = 'warn' | 'error' | boolean

const forwarded = (level: LogLevel) =>
  level === false ? [] : level === 'error' ? ['error', 'assert'] : ['error', 'assert', 'warn', ...(level === true ? ['log', 'info', 'debug'] : [])]

// Finds what goes wrong in the page: gives each issue to `add`, and the terminal its share of the console.
export function watchErrors(level: LogLevel, add: (issue: Issue) => void) {
  let queue: { level: string; text: string; error: boolean; frames: Frame[] }[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  function flush(leaving = false) {
    clearTimeout(timer)
    timer = undefined
    if (queue.length) sendLogs(queue, leaving)
    queue = []
  }
  function forward(level: string, text: string, frames: Frame[], error = false) {
    // A page that logs without end is cut off, not sent.
    if (queue.length >= 100) return
    queue.push({ level, text, error, frames })
    timer ??= setTimeout(flush, 100)
  }
  addEventListener('pagehide', () => flush(true))

  Error.stackTraceLimit = 50
  function framesHere(caller: Function) {
    const here: { stack?: string } = {}
    if (Error.captureStackTrace) Error.captureStackTrace(here, caller)
    else here.stack = new Error().stack
    // Which component made the element that React warns of.
    return parseStack(`${here.stack}\n${captureOwnerStack?.() ?? ''}`)
  }

  const sent = forwarded(level)
  let busy = false
  for (const name of new Set(['error' as const, ...sent] as ('error' | 'assert' | 'warn' | 'log' | 'info' | 'debug')[])) {
    const original = console[name] as (...args: unknown[]) => void
    const patched = (...args: unknown[]) => {
      original.apply(console, args)
      // What this very code logs must not come back here.
      if (busy) return
      busy = true
      try {
        report(name, args, patched)
      } catch {
        // The page's own logging must go on.
      } finally {
        busy = false
      }
    }
    console[name] = patched
  }

  function report(name: string, args: unknown[], caller: Function) {
    // React reports these as errors.
    if (args.some(isSignal)) return
    if (name === 'assert') {
      if (args[0]) return
      return forward('error', ['Assertion failed:', formatArgs(args.slice(1))].join(' ').trim(), framesHere(caller))
    }
    const error = loggedError(args)
    const frames = error ? [] : framesHere(caller)
    if (name === 'error') add(consoleIssue(args, frames, performance.now()))
    if (!sent.includes(name)) return
    const level = name === 'error' || name === 'warn' ? name : 'log'
    if (error) forward(level, `${error.name}: ${error.message}`, parseStack(error.stack ?? ''), true)
    else forward(level, formatArgs(args), level === 'error' ? frames : frames.slice(0, 10))
  }

  function thrown(error: unknown, prefix: string, { fatal, logged, stuck }: { fatal?: boolean; logged?: boolean; stuck?: boolean } = {}) {
    if (isSignal(error)) return
    const issue = { ...thrownIssue(error, fatal ?? false, performance.now()), stuck }
    add(issue)
    const text = [`${prefix}${issue.name}: ${issue.message}`, issue.diff].filter(Boolean).join('\n\n')
    if (level !== false && !logged) forward('error', text, issue.frames, true)
  }
  // A failed <img> or <script> has no error, and a script of another site hides its own.
  addEventListener('error', ({ error, message }) => (error ?? message) && thrown(error ?? new Error(message), 'Uncaught '))
  addEventListener('unhandledrejection', ({ reason }) => thrown(reason, 'Uncaught (in promise) '))
  addEventListener(errorEvent, (event) => {
    const { error, fatal, logged } = (event as CustomEvent<ErrorInfo>).detail
    thrown(error, 'Uncaught ', { fatal, logged, stuck: true })
  })
}
