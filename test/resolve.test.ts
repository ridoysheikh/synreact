import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PageModule } from '../src/runtime/manifest.ts'
import { runLoad, type Route } from '../src/runtime/resolve.ts'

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
