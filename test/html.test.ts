import assert from 'node:assert/strict'
import { test } from 'node:test'
import { htmlPage } from '../src/html.ts'

test('a page for the browser to fill has the loader beside the empty root', () => {
  assert.match(htmlPage(['a.js']), /<div id="root"><\/div><script src="\/_synreact\/a\.js" defer>/)
  assert.match(htmlPage(['a.js'], '<p>Wait</p>'), /<div id="root"><\/div><div id="synreact-loader"><p>Wait<\/p><\/div><script/)
})
