import os from 'node:os'
import { names, versions, type Name } from './apps.ts'

export type Verdict = Name | 'tie'
export type Metric = { id: string; group: string; title: string; unit: string; higher?: boolean }
export type Samples = Record<string, Record<Name, number[]>>

const group = (name: string, list: [id: string, title: string, unit: string, higher?: boolean][]): Metric[] =>
  list.map(([id, title, unit, higher]) => ({ id: `${name}.${id}`, group: name, title, unit, higher }))

const pages = [['home', 'home page'], ['list', 'list of 50'], ['product', 'product page']] as const

export const metrics: Metric[] = [
  ...group('install', [
    ['installMB', 'size on disk', 'MB'],
    ['installSharpMB', 'of it sharp', 'MB'],
    ['packages', 'packages', ''],
  ]),
  ...group('build', [
    ['smallSeconds', 'time, 4 routes', 's'],
    ['smallPeakMB', 'peak memory, 4 routes', 'MB'],
    ['largeSeconds', 'time, 64 routes', 's'],
    ['largePeakMB', 'peak memory, 64 routes', 'MB'],
    ['renderedSeconds', 'time, 64 routes, static pages rendered', 's'],
    ['renderedPeakMB', 'peak memory, 64 routes, static pages rendered', 'MB'],
  ]),
  ...group('output', [
    ['outputMB', 'folder to deploy', 'MB'],
    ['outputOwnMB', 'folder without sharp', 'MB'],
  ]),
  ...group('server', [
    ['readyMs', 'start to first answer', 'ms'],
    ['idleMB', 'memory, idle', 'MB'],
    ['peakMB', 'memory, peak', 'MB'],
    ['afterMB', 'memory, after the load', 'MB'],
    ['staticPerSecond', 'static pages a second', '', true],
    ['dynamicPerSecond', 'dynamic pages a second', '', true],
  ]),
  ...group(
    'browser',
    [
      ...pages.flatMap(([key, page]): [string, string, string][] => [
        [`${key}JsKB`, `${page}: JavaScript sent`, 'KB'],
        [`${key}JsUnpackedKB`, `${page}: JavaScript unpacked`, 'KB'],
        [`${key}TotalKB`, `${page}: all sent`, 'KB'],
        [`${key}Requests`, `${page}: requests`, ''],
        [`${key}HeapMB`, `${page}: JavaScript heap`, 'MB'],
      ]),
      ['movedHeapMB', 'heap after 40 moves', 'MB'],
    ],
  ),
  ...group('dev', [
    ['readyMs', 'start to ready', 'ms'],
    ['firstPageMs', 'first page on screen', 'ms'],
    ['idleMB', 'memory, idle', 'MB'],
    ['firstPageMB', 'memory, after the first page', 'MB'],
    ['visitedMB', 'memory, 64 routes visited', 'MB'],
    ['afterEditsMB', 'memory, after 100 edits', 'MB'],
    ['peakMB', 'memory, peak', 'MB'],
    ['editMs', 'save to screen', 'ms'],
  ]),
]

export const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!

// A winner only if all its runs beat all of the other's, and by more than 5 percent.
export function verdict(metric: Metric, sample: Record<Name, number[]>): Verdict {
  const sign = metric.higher ? -1 : 1
  for (const name of names) {
    const other = name === 'next' ? 'synreact' : 'next'
    const mine = sample[name].map((v) => v * sign)
    const theirs = sample[other].map((v) => v * sign)
    const gap = Math.abs(median(mine) - median(theirs)) / Math.max(Math.abs(median(mine)), Math.abs(median(theirs)), 1e-9)
    if (Math.max(...mine) < Math.min(...theirs) && gap > 0.05) return name
  }
  return 'tie'
}

const shown = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(/\.0+$/, '')

function cell(values: number[], unit: string) {
  const [low, high] = [shown(Math.min(...values)), shown(Math.max(...values))]
  return `${shown(median(values))}${unit && ` ${unit}`}${low === high ? '' : ` (${low} to ${high})`}`
}

const label = { synreact: 'SynReact', next: 'Next.js' }

function result(metric: Metric, sample: Record<Name, number[]>) {
  const winner = verdict(metric, sample)
  if (winner === 'tie') return 'no clear difference'
  const [a, b] = [median(sample.synreact), median(sample.next)]
  const ratio = Math.max(a, b) / Math.min(a, b)
  return `${label[winner]}${Number.isFinite(ratio) ? `, ${ratio.toFixed(1)}x` : ''}`
}

export function markdown(samples: Samples, runs: number) {
  const lines = [
    `Next.js ${versions.next}, React ${versions.react}, Node.js ${process.versions.node}, ${os.cpus().length} threads, ` +
      `${Math.round(os.totalmem() / 2 ** 30)} GB, Linux. Median of ${runs} runs, with the range where they differ. ` +
      'The last column names the better side and how many times better.',
  ]
  let current = ''
  for (const metric of metrics) {
    const sample = samples[metric.id]
    if (!sample) continue
    if (metric.group !== current) {
      current = metric.group
      lines.push('', `### ${current[0]!.toUpperCase()}${current.slice(1)}`, '', '| | SynReact | Next.js | Better |', '|---|---|---|---|')
    }
    lines.push(`| ${metric.title} | ${cell(sample.synreact, metric.unit)} | ${cell(sample.next, metric.unit)} | ${result(metric, sample)} |`)
  }
  return lines.join('\n') + '\n'
}
