import assert from 'node:assert/strict'
import { test } from 'node:test'
import { headTags } from '../src/runtime/head.ts'

test('writes escaped head tags and leaves out what is missing', () => {
  const tags = headTags({ title: 'A <b> & "c"', description: '</script>', image: 'https://x.test/i.png?a=1&b=2' })
  assert.doesNotMatch(tags, /<b>|<\/script>/)
  assert.match(tags, /<title data-synjs>A &lt;b&gt; &amp; &quot;c&quot;<\/title>/)
  assert.match(tags, /<meta data-synjs property="og:image" content="https:\/\/x\.test\/i\.png\?a=1&amp;b=2">/)
  assert.doesNotMatch(tags, /canonical/)
  assert.equal(headTags({}), '')
  assert.equal(headTags({ canonical: 'https://x.test/' }), '<link data-synjs rel="canonical" href="https://x.test/">')
})
