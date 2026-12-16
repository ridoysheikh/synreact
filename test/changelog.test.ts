import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addSection, nextVersion, parseLog, problems, section } from '../scripts/changelog.ts'

const commit = (subject: string, body = '', hash = 'abcdef1234567') => ({ hash, subject, body })

test('a subject follows the commit format, or says what is wrong', () => {
  assert.deepEqual(problems(commit('feat: add a thing')), [])
  assert.deepEqual(problems(commit('fix!: drop the old flag')), [])
  assert.match(problems(commit('Add a thing')).join(), /type: summary/)
  assert.match(problems(commit('feat: Add a thing')).join(), /lowercase/)
  assert.match(problems(commit('feat: add a thing.')).join(), /period/)
  assert.match(problems(commit(`feat: ${'a'.repeat(70)}`)).join(), /72/)
  assert.match(problems(commit('wip: a thing')).join(), /type: summary/)
})

test('reads git log output into commits', () => {
  const log = 'aaa1111\x1ffeat: one\x1fbody one\x1e\nbbb2222\x1ffix: two\x1f\x1e\n'
  assert.deepEqual(parseLog(log), [
    { hash: 'aaa1111', subject: 'feat: one', body: 'body one' },
    { hash: 'bbb2222', subject: 'fix: two', body: '' },
  ])
  assert.deepEqual(parseLog(''), [])
})

test('the next version follows the commits since the last tag', () => {
  assert.equal(nextVersion('1.2.3', undefined, [commit('fix: a'), commit('perf: b')]), '1.2.4')
  assert.equal(nextVersion('1.2.3', undefined, [commit('fix: a'), commit('feat: b')]), '1.3.0')
  assert.equal(nextVersion('1.2.3', undefined, [commit('feat!: a')]), '2.0.0')
  assert.equal(nextVersion('1.2.3', undefined, [commit('fix: a', 'BREAKING CHANGE: it is gone')]), '2.0.0')
  // Before 1.0, a breaking change is a minor version.
  assert.equal(nextVersion('0.4.1', undefined, [commit('feat!: a')]), '0.5.0')
  assert.equal(nextVersion('0.0.0', undefined, [commit('feat: a')]), '0.1.0')
})

test('docs, tests and chores alone are not a release, unless a version is given', () => {
  assert.throws(() => nextVersion('1.0.0', undefined, [commit('docs: a'), commit('test: b'), commit('chore: c')]), /nothing to release/)
  assert.throws(() => nextVersion('1.0.0', undefined, []), /nothing to release/)
  assert.equal(nextVersion('1.0.0', 'patch', [commit('docs: a')]), '1.0.1')
})

test('a version can be named: patch, minor, major or a number above the current one', () => {
  const some = [commit('feat: a')]
  assert.equal(nextVersion('1.2.3', 'patch', some), '1.2.4')
  assert.equal(nextVersion('1.2.3', 'minor', some), '1.3.0')
  assert.equal(nextVersion('1.2.3', 'major', some), '2.0.0')
  assert.equal(nextVersion('0.4.1', 'major', some), '1.0.0')
  assert.equal(nextVersion('1.2.3', '1.9.0', some), '1.9.0')
  assert.throws(() => nextVersion('1.2.3', '1.2.3', some), /greater/)
  assert.throws(() => nextVersion('1.2.3', '1.2.0', some), /greater/)
  assert.throws(() => nextVersion('1.2.3', 'v2.0', some), /x\.y\.z/)
  assert.throws(() => nextVersion('1.2.3', '1.10.0-beta', some), /x\.y\.z/)
})

test('the changelog section groups user-facing commits and leaves out tests and chores', () => {
  const text = section('0.2.0', '2026-12-16', [
    commit('feat: add b', '', 'bbbbbbb1111'),
    commit('fix: repair c', '', 'ccccccc2222'),
    commit('feat!: drop d', 'BREAKING CHANGE: d is gone', 'ddddddd3333'),
    commit('perf: speed e', '', 'eeeeeee4444'),
    commit('docs: explain f', '', 'fffffff5555'),
    commit('test: check g'),
    commit('chore: release 0.1.0'),
  ])
  assert.equal(
    text,
    [
      '## 0.2.0 - 2026-12-16',
      '',
      '### Breaking changes',
      '',
      '- drop d (`ddddddd`)',
      '',
      '### Features',
      '',
      '- add b (`bbbbbbb`)',
      '',
      '### Fixes',
      '',
      '- repair c (`ccccccc`)',
      '',
      '### Performance',
      '',
      '- speed e (`eeeeeee`)',
      '',
      '### Documentation',
      '',
      '- explain f (`fffffff`)',
      '',
    ].join('\n'),
  )
})

test('a release of only tests and chores still has a section', () => {
  assert.match(section('1.0.1', '2026-12-16', [commit('chore: tidy')]), /^## 1\.0\.1 - 2026-12-16\n\nNo user-facing changes\.\n$/)
})

test('a new section goes above the older ones, and under the title', () => {
  const header = '# Changelog\n\nAll notable changes.\n\n'
  const first = addSection(header, '## 0.1.0 - 2026-01-01\n\n### Features\n\n- a (`aaaaaaa`)\n')
  assert.equal(first, `${header}## 0.1.0 - 2026-01-01\n\n### Features\n\n- a (\`aaaaaaa\`)\n`)
  const second = addSection(first, '## 0.2.0 - 2026-02-01\n\n### Fixes\n\n- b (`bbbbbbb`)\n')
  assert.ok(second.indexOf('## 0.2.0') < second.indexOf('## 0.1.0'))
  assert.ok(second.startsWith('# Changelog'))
  assert.equal(second.split('\n').filter((line) => line.startsWith('## ')).length, 2)
})
