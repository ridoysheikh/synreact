import fs from 'node:fs'

export type Commit = { hash: string; subject: string; body: string }

const types = ['feat', 'fix', 'perf', 'docs', 'test', 'chore']
const subject = /^(feat|fix|perf|docs|test|chore)(!)?: (.+)$/
const semver = /^(\d+)\.(\d+)\.(\d+)$/
// Each heading, and the types listed under it. Tests and chores are not user-facing.
const headings: [string, string[]][] = [
  ['Features', ['feat']],
  ['Fixes', ['fix']],
  ['Performance', ['perf']],
  ['Documentation', ['docs']],
]

// What `git log --format=%H%x1f%s%x1f%b%x1e` prints.
export function parseLog(text: string): Commit[] {
  return text
    .split('\x1e')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [hash = '', title = '', body = ''] = entry.split('\x1f')
      return { hash, subject: title, body: body.trim() }
    })
}

const parse = (commit: Commit) => {
  const [, type = '', bang, summary = ''] = commit.subject.match(subject) ?? []
  return { type, summary, breaking: Boolean(bang) || /^BREAKING CHANGE:/m.test(commit.body) }
}

export function problems({ subject: text }: Commit) {
  const found: string[] = []
  const match = text.match(subject)
  if (!match) found.push(`"${text}" is not "type: summary" with a type of ${types.join(', ')}`)
  else {
    if (/^[A-Z]/.test(match[3]!)) found.push(`"${text}": the summary starts in lowercase`)
    if (text.endsWith('.')) found.push(`"${text}": no period at the end`)
  }
  if (text.length > 72) found.push(`"${text}": ${text.length} characters, 72 at most`)
  return found
}

const parts = (version: string) => version.match(semver)!.slice(1).map(Number) as [number, number, number]

// `how` is patch, minor, major or a version. Without it, the commits say.
export function nextVersion(current: string, how: string | undefined, commits: Commit[]) {
  const [major, minor, patch] = parts(current)
  const step = (kind: string) =>
    kind === 'major' ? `${major + 1}.0.0` : kind === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`
  if (how === 'major' || how === 'minor' || how === 'patch') return step(how)
  if (how !== undefined) {
    if (!semver.test(how)) throw new Error(`"${how}" is not patch, minor, major or a version like x.y.z`)
    const [a, b, c] = parts(how)
    if (a < major || (a === major && (b < minor || (b === minor && c <= patch)))) throw new Error(`${how} is not greater than ${current}`)
    return how
  }
  const found = commits.map(parse)
  // Before 1.0 a breaking change is a minor version.
  if (found.some((c) => c.breaking)) return step(major === 0 ? 'minor' : 'major')
  if (found.some((c) => c.type === 'feat')) return step('minor')
  if (found.some((c) => c.type === 'fix' || c.type === 'perf')) return step('patch')
  throw new Error('nothing to release: only docs, test and chore commits since the last tag. Give a version to release anyway')
}

export function section(version: string, date: string, commits: Commit[]) {
  const found = commits.map((commit) => ({ ...parse(commit), hash: commit.hash.slice(0, 7) }))
  const list = (items: typeof found, label: (c: (typeof found)[number]) => string) => items.map((c) => `- ${label(c)} (\`${c.hash}\`)`).join('\n')
  const groups: [string, string][] = [
    ['Breaking changes', list(found.filter((c) => c.breaking), (c) => c.summary)],
    ...headings.map(([name, kinds]): [string, string] => [name, list(found.filter((c) => !c.breaking && kinds.includes(c.type)), (c) => c.summary)]),
  ]
  const body = groups.filter(([, items]) => items).map(([name, items]) => `### ${name}\n\n${items}\n`)
  return `## ${version} - ${date}\n\n${body.join('\n') || 'No user-facing changes.\n'}`
}

// A section goes above the older ones, and under the title.
export function addSection(changelog: string, text: string) {
  const at = changelog.search(/^## /m)
  if (at === -1) return `${changelog.replace(/\n*$/, '\n\n')}${text}`
  return `${changelog.slice(0, at)}${text}\n${changelog.slice(at)}`
}

// Called by release.sh with the log of the commits to release on stdin.
if (process.argv[1] === import.meta.filename) {
  const [command, ...args] = process.argv.slice(2)
  const commits = parseLog(fs.readFileSync(0, 'utf8'))
  try {
    if (command === 'check') {
      const found = commits.flatMap(problems)
      if (found.length) throw new Error(found.join('\n'))
    } else if (command === 'next') console.log(nextVersion(args[0]!, args[1], commits))
    else if (command === 'section') process.stdout.write(section(args[0]!, args[1]!, commits))
    else if (command === 'add') {
      const [file, version, date] = args as [string, string, string]
      fs.writeFileSync(file, addSection(fs.readFileSync(file, 'utf8'), section(version, date, commits)))
    } else throw new Error('Usage: changelog.ts check | next <current> [how] | section <version> <date> | add <file> <version> <date>')
  } catch (error) {
    console.error((error as Error).message)
    process.exit(1)
  }
}
