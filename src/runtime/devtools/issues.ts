import { withoutAnsi } from './ansi.ts'
import { formatArgs } from './format.ts'
import { parseStack, type Frame } from './stack.ts'

export type Problem = { name: string; message: string; frames: Frame[] }
export type Issue = Problem & {
  kind: 'build' | 'runtime' | 'console' | 'recoverable'
  // Nothing of the app shows it, so the overlay opens by itself.
  fatal: boolean
  // The page gave up on it, and needs to be told to try again.
  stuck?: boolean
  at: number
  causes: Problem[]
  // What the server and the browser rendered differently.
  diff?: string
  // Of a build error: as it came, the lines around it, coloured for a terminal, and where it is.
  text?: string
  code?: string
  place?: Frame
}

const maxIssues = 50

export const label = ({ kind, name }: Issue) =>
  kind === 'build' ? 'Build Error' : kind === 'recoverable' ? 'Recoverable Error' : `${kind === 'console' ? 'Console' : 'Runtime'} ${name}`

function problem(thrown: unknown): Problem {
  if (!(thrown instanceof Error)) return { name: 'Error', message: formatArgs([thrown]), frames: [] }
  return { name: thrown.name || 'Error', message: thrown.message, frames: parseStack(thrown.stack ?? '') }
}

function causesOf(thrown: unknown) {
  const causes: Problem[] = []
  const inner = (error: unknown): unknown[] =>
    error instanceof AggregateError ? error.errors : error instanceof Error && error.cause !== undefined ? [error.cause] : []
  for (let next = inner(thrown); next.length && causes.length < 5; next = next.flatMap(inner)) causes.push(...next.map(problem))
  return causes.slice(0, 5)
}

// React ends the message of a mismatch with a link and then the two trees.
function splitDiff(message: string) {
  const [text = '', diff] = message.split(/https:\/\/react\.dev\/link\/hydration-mismatch\s*\n/)
  return diff?.trim() ? { message: text.trim(), diff: diff.trimEnd() } : { message }
}

export function thrownIssue(thrown: unknown, fatal: boolean, at: number): Issue {
  const found = problem(thrown)
  const recoverable = /^(Hydration failed|There was an error while hydrating)/.test(found.message)
  return { ...found, ...splitDiff(found.message), kind: recoverable ? 'recoverable' : 'runtime', fatal, at, causes: causesOf(thrown) }
}

// The error a call of `console.error` is about. React puts its own words after one, as `%o\n\n%s`.
export const loggedError = ([first, second]: unknown[]) =>
  first instanceof Error
    ? first
    : typeof first === 'string' && first.startsWith('%o\n\n') && second instanceof Error
      ? second
      : undefined

export function consoleIssue(args: unknown[], frames: Frame[], at: number): Issue {
  const error = loggedError(args)
  if (error) return { ...thrownIssue(error, false, at), kind: 'console' }
  const inner = args.find((arg) => arg instanceof Error)
  const own = inner ? parseStack(inner.stack ?? '') : frames
  return { name: 'Error', ...splitDiff(formatArgs(args)), frames: own, kind: 'console', fatal: false, at, causes: causesOf(inner) }
}

// `./app/page.tsx:4:8`, then what is wrong, then the lines around it.
export function buildIssue(message: string, at: number): Issue {
  const [first = '', ...rest] = message.trim().split('\n')
  const [, file, line, column] = withoutAnsi(first).match(/^(\.\/.+?)(?::(\d+):(\d+))?$/) ?? []
  const title = file ? (rest.shift() ?? '') : first
  const code = rest.join('\n').replace(/^\n+|\s+$/g, '')
  return {
    kind: 'build', text: message, name: 'Error', message: withoutAnsi(title), frames: [], fatal: true, at, causes: [],
    ...(code && { code }),
    ...(file && { place: { name: '', file, line: Number(line) || undefined, column: Number(column) || undefined } }),
  }
}

const key = ({ message, frames }: Issue) => JSON.stringify([message, frames])

// The same error again is one issue. React logs an error that a boundary then reports as well.
export function addIssue(issues: Issue[], issue: Issue) {
  const found = issues.findIndex((other) => key(other) === key(issue))
  if (found < 0) return [...issues, issue].slice(-maxIssues)
  const before = issues[found]!
  const kind = before.kind === 'console' ? issue.kind : before.kind
  const fatal = before.fatal || issue.fatal
  return issues.with(found, { ...before, kind, fatal, stuck: before.stuck || issue.stuck, at: issue.at })
}
