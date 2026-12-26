import assert from 'node:assert/strict'
import { test } from 'node:test'
import { headTags, langOf, mergeMeta } from '../src/runtime/head.ts'

test('writes escaped head tags and leaves out what is missing', () => {
  const tags = headTags({ title: 'A <b> & "c"', description: '</script>', image: 'https://x.test/i.png?a=1&b=2' })
  assert.doesNotMatch(tags, /<b>|<\/script>/)
  assert.match(tags, /<title data-synreact>A &lt;b&gt; &amp; &quot;c&quot;<\/title>/)
  assert.match(tags, /<meta data-synreact property="og:image" content="https:\/\/x\.test\/i\.png\?a=1&amp;b=2">/)
  assert.doesNotMatch(tags, /canonical/)
  assert.equal(headTags({}), '')
  assert.equal(headTags({ canonical: 'https://x.test/' }), '<link data-synreact rel="canonical" href="https://x.test/">')
})

test('a deeper meta wins, and a title template applies to the titles under it', () => {
  const merged = mergeMeta([
    { title: { template: '%s | Shop', default: 'Shop' }, description: 'all', openGraph: { siteName: 'Shop', type: 'website' } },
    { title: 'Tea', openGraph: { type: 'article' }, jsonLd: { a: 1 } },
    { jsonLd: [{ b: 2 }] },
  ])
  assert.equal(merged.title, 'Tea | Shop')
  assert.equal(merged.description, 'all')
  assert.deepEqual(merged.openGraph, { siteName: 'Shop', type: 'article' })
  assert.deepEqual(merged.jsonLd, [{ a: 1 }, { b: 2 }])
  assert.equal(mergeMeta([{ title: { default: 'Shop', template: '%s | Shop' } }]).title, 'Shop')
  assert.equal(mergeMeta([{ title: { template: '%s | Shop' } }, { title: "Win $$5 $& $'" }]).title, "Win $$5 $& $' | Shop")
})

test('writes robots, icons, social tags, languages and structured data', () => {
  const tags = headTags({
    robots: { index: false, follow: true },
    keywords: ['tea', 'cups'],
    themeColor: '#fff',
    icons: { icon: '/i.png', apple: '/a.png' },
    image: 'https://x.test/i.png',
    openGraph: { siteName: 'Shop' },
    twitter: { site: '@shop' },
    alternates: { de: 'https://x.test/de' },
    jsonLd: { name: '</script><b>' },
  })
  assert.match(tags, /name="robots" content="noindex,follow"/)
  assert.match(tags, /name="keywords" content="tea,cups"/)
  assert.match(tags, /name="theme-color" content="#fff"/)
  assert.match(tags, /rel="icon" href="\/i\.png"/)
  assert.match(tags, /rel="apple-touch-icon" href="\/a\.png"/)
  assert.match(tags, /property="og:site_name" content="Shop"/)
  assert.match(tags, /name="twitter:card" content="summary_large_image"/)
  assert.match(tags, /name="twitter:site" content="@shop"/)
  assert.match(tags, /rel="alternate" href="https:\/\/x\.test\/de" hreflang="de"/)
  const script = tags.match(/<script data-synreact type="application\/ld\+json">(.*?)<\/script>/)![1]!
  assert.deepEqual(JSON.parse(script), { name: '</script><b>' })
  assert.doesNotMatch(script, /</)
})

test('the language is the deepest one set, or that of the site', () => {
  assert.equal(langOf(mergeMeta([{ lang: 'de' }, { title: 'Tee' }])), 'de')
  assert.equal(langOf(mergeMeta([{ lang: 'de' }, { lang: 'fr' }])), 'fr')
  assert.equal(langOf({}), 'en')
  process.env.SYNREACT_SITE = '{"lang":"bn"}'
  try {
    assert.equal(langOf({}), 'bn')
  } finally {
    delete process.env.SYNREACT_SITE
  }
})
