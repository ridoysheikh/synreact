import assert from 'node:assert/strict'
import { test } from 'node:test'
import { payloadTag } from '../src/render/payload.ts'

test('writes data so that it cannot end its script', () => {
  const data = '</script><!-- <script>'
  const tag = payloadTag({ path: '/a', search: '', data })
  assert.equal(tag.match(/<\/script>/g)?.length, 1)
  assert.doesNotMatch(tag, /<!--/)
  assert.equal(JSON.parse(tag.slice(tag.indexOf('>') + 1, tag.lastIndexOf('<'))).data, data)
})
