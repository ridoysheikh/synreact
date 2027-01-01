import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { ownFile, traceFrames } from '../src/devtools/frames.ts'
import { devHandlers } from '../src/devtools/handlers.ts'
import { plain } from '../src/requests.ts'
import { startServer } from '../src/server.ts'

const rootDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'synreact-devtools-')))
const projectDir = path.join(rootDir, 'site')
const dirs = { rootDir, projectDir, outDir: path.join(projectDir, '.out/') }
const write = (file: string, text: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}
const page = path.join(projectDir, 'app/page.tsx')
write(page, 'one\ntwo\nthrow three\n')
write(path.join(rootDir, 'node_modules/lib/index.js'), 'lib')
fs.symlinkSync('/etc/hostname', path.join(projectDir, 'link'))
after(() => fs.rmSync(rootDir, { recursive: true, force: true }))

test('only files of the project are read or opened', () => {
  assert.equal(ownFile('site/app/page.tsx', rootDir), page)
  for (const name of ['../../etc/hostname', '/etc/hostname', 'node_modules/lib/index.js', 'site/link', 'site/app', 'site/none', ''])
    assert.equal(ownFile(name, rootDir), undefined, name)
})

test('frames are found in the source, also those of a module that was updated', async () => {
  // Line 3 of the source is line 5 of the chunk, and line 4 of its module.
  write(path.join(dirs.outDir, 'a.js'), 'push([\n"[project]/site/app/page.tsx [client] (ecmascript)",((c) => {\n\n\nthrow three\n')
  write(path.join(dirs.outDir, 'a.js.map'), JSON.stringify({ version: 3, sources: [`file://${page}`], names: [], mappings: ';;;;AAEA' }))
  const at = (file: string, line: number) => ({ name: 'f', file: `http://localhost:3000/_synreact/${file}`, line, column: 1 })
  const id = encodeURIComponent('%5Bproject%5D/site/app/page.tsx %5Bclient%5D (ecmascript)')
  const traced = await traceFrames([{ name: 'Array.map' }, at('a.js', 5), at(`a.js?id=${id}`, 4), at('gone.js', 1), at('../../app/page.tsx', 1)], dirs)
  const found = { name: 'f', file: 'app/page.tsx', line: 3, column: 1, ignored: false, own: true }
  assert.deepEqual(traced.frames.slice(1, 3), [found, found])
  assert.deepEqual(traced.frames.map((frame) => frame.own), [false, true, true, false, false])
  assert.equal(traced.at, 1)
  assert.match(plain(traced.code!), /> 3 \| throw three/)
})

test('a page cannot steer the terminal', () => {
  assert.equal(plain('a\u001b[2Jb\u001b]0;title\u0007c\rd\u009b1m\ne\tf'), 'ab]0;titlecd1m\ne\tf')
})

test('the dev tools answer the page only, and refuse what is not theirs', async () => {
  const server = await startServer({ dir: projectDir, dev: { files: dirs.outDir, upgrade: () => {}, post: devHandlers(dirs) } })
  const origin = `http://localhost:${server.port}`
  const post = async (name: string, body: string, headers = {}) =>
    (await fetch(`${origin}/_synreact/${name}`, { method: 'POST', body, headers })).status
  try {
    assert.equal(await post('frames', '[]', { origin }), 200)
    assert.equal(await post('frames', '[]', { origin: 'http://other.test' }), 403)
    assert.equal(await post('editor', '{"file":"app/page.tsx"}', { origin: 'null' }), 403)
    assert.equal(await post('editor', '{"file":"../../../etc/hostname"}'), 404)
    assert.equal(await post('frames', 'not json'), 400)
    assert.equal(await post('frames', '[null, 3, {"file": 5}]'), 200)
    // Not ours, so it is asked for as a built file is, and those take no post.
    assert.equal(await post('constructor', '{}'), 405)
  } finally {
    server.close()
  }
})
