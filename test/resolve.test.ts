import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PageModule } from '../src/runtime/manifest.ts'
import { keptLayoutData, lacksData, runLoad, type Route } from '../src/runtime/resolve.ts'

const context = { fetch, signal: new AbortController().signal }
const url = new URL('http://site.test/a?q=1')
const module = (load?: PageModule['load']): PageModule => ({ default: () => null, load })
const route = (layouts: PageModule[], page: PageModule): Route => ({ params: { id: '7' }, layouts: [], layoutModules: layouts, page })

test('runs the loads of the layouts and the page together, and gives each its data', async () => {
  const order: string[] = []
  const slow = async () => (await new Promise((done) => setTimeout(done, 20)), order.push('layout'), 'L')
  const page = ({ params, search }: any) => (order.push('page'), `${params.id}${search.get('q')}`)
  const loaded = await runLoad(route([module(slow), module()], module(page)), url, context)
  assert.deepEqual(loaded, { data: '71', layoutData: ['L', undefined] })
  assert.equal((await runLoad(route([module()], module(() => 1)), url, context)).layoutData, undefined)
  assert.deepEqual(order, ['page', 'layout'])
})

test('what the outermost load throws wins, and no load is lost', async () => {
  const fail = (message: string) => () => {
    throw new Error(message)
  }
  const { thrown } = await runLoad(route([module(fail('outer')), module(fail('inner'))], module(fail('page'))), url, context)
  assert.equal((thrown as Error).message, 'outer')
})

test('a page and layouts without a load have nothing to run', async () => {
  assert.deepEqual(await runLoad(route([module()], module()), url, context), { thrown: undefined })
})

test('the layouts that loaded keep their data when the page fails', async () => {
  const fail = () => {
    throw new Error('page')
  }
  const loaded = await runLoad(route([module(() => 'L'), module()], module(fail)), url, context)
  assert.equal((loaded.thrown as Error).message, 'page')
  assert.deepEqual(loaded.layoutData, ['L', undefined])
  assert.equal((await runLoad(route([module(() => 'L')], module(fail)), url, context)).layoutData?.[0], 'L')
  const lost = await runLoad(route([module(fail)], module(() => 1)), url, context)
  assert.equal(lost.layoutData, undefined)
})

test('a pending view borrows the data of the layouts it shares with the one on screen', () => {
  const Shared = () => null
  const Other = () => null
  const shown = { layouts: [Shared, Other], layoutData: ['a', 'b'] }
  const next = { params: {}, layouts: [Shared, () => null] } satisfies Route
  assert.deepEqual(keptLayoutData(shown, next), ['a', undefined])
  assert.equal(keptLayoutData({ layouts: [Shared] }, next), undefined)
  assert.equal(keptLayoutData(null, next), undefined)
})

test('a layout with a load and no data is not drawn, one without a load is', () => {
  const both = { params: {}, layouts: [], layoutModules: [module(() => 1), module()] } satisfies Route
  assert.equal(lacksData(both, undefined, 0), true)
  assert.equal(lacksData(both, [null], 0), true)
  assert.equal(lacksData(both, [0], 0), false)
  assert.equal(lacksData(both, undefined, 1), false)
})
