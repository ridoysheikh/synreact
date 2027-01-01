import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { writeJson } from '../../src/json.ts'
import { names, prepare, routes, work, type Name } from './apps.ts'
import { claims } from './claims.ts'
import { browser, build, dev, footprint, output, rendered, server, shown, type Figures } from './measure.ts'
import { markdown, metrics, verdict, type Samples } from './report.ts'

const runs = Number(process.env.BENCH_RUNS ?? 3)
const samples: Samples = {}

// The two take turns, and change who goes first, so that neither has the quieter machine.
async function measure(group: string, times: number, take: (name: Name) => Figures | Promise<Figures>) {
  for (let run = 0; run < times; run++)
    for (const name of run % 2 ? [...names].reverse() : names) {
      for (const [id, value] of Object.entries(await take(name)))
        (samples[`${group}.${id}`] ??= { synreact: [], next: [] })[name].push(value)
      console.log(`${group} ${run + 1}/${times} ${name}`)
    }
}

const groups: Record<string, () => Promise<void>> = {
  install: () => measure('install', 1, footprint),
  build: () =>
    measure('build', runs, async (name) => {
      const small = await build(name, 'small')
      const large = await build(name, 'large')
      const all = await rendered(name, large)
      return {
        smallSeconds: small.seconds!,
        smallPeakMB: small.peakMB!,
        largeSeconds: large.seconds!,
        largePeakMB: large.peakMB!,
        renderedSeconds: all.seconds!,
        renderedPeakMB: all.peakMB!,
      }
    }),
  output: () => measure('output', 1, output),
  server: () => measure('server', runs, server),
  browser: () => measure('browser', runs, browser),
  dev: () => measure('dev', runs, dev),
}

before(prepare)

after(() => {
  writeJson(path.join(work, 'results.json'), samples)
  fs.writeFileSync(path.join(work, 'results.md'), markdown(samples, runs))
  console.log(`Wrote ${path.join(work, 'results.md')}`)
})

test('both apps show the same on every route, and their buttons work', async () => {
  const seen = {} as Record<Name, Record<string, string>>
  for (const name of names) {
    await build(name, 'large')
    seen[name] = await shown(name)
  }
  assert.equal(Object.keys(seen.next).length, routes('large').length)
  assert.deepEqual(seen.synreact, seen.next)
})

for (const [group, run] of Object.entries(groups)) {
  describe(group, () => {
    before(run)
    for (const metric of metrics.filter((m) => m.group === group)) {
      test(metric.title, () => {
        const sample = samples[metric.id]
        assert.ok(sample, `${metric.id} was not measured`)
        const got = verdict(metric, sample)
        assert.equal(got, claims[metric.id], `${metric.id}: ${JSON.stringify(sample)}`)
      })
    }
  })
}
