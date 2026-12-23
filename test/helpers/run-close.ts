import fs from 'node:fs'
import path from 'node:path'
import { startDev } from '../../src/dev.ts'
import { sleep } from './chrome.ts'
import { project } from './site.ts'

// Closes the dev server at the start of a build, a few times, as the moment that hung is short.
const page = path.join(project, 'app/page.tsx')
const heavy = path.join(project, 'app/heavy.ts')
const source = fs.readFileSync(page, 'utf8')
const lines = Array.from({ length: 40000 }, (_, i) => `export const value${i} = (a: number) => [a + ${i}, 'x${i}']`)
try {
  for (const wait of [25, 30, 35]) {
    const dev = await startDev(project)
    await (await fetch(`http://localhost:${dev.port}/`)).text()
    fs.writeFileSync(heavy, lines.join('\n'))
    fs.writeFileSync(page, `import * as heavy from './heavy'\nObject.keys(heavy)\n${source}`)
    await sleep(1500)
    fs.writeFileSync(page, source)
    fs.rmSync(heavy)
    await sleep(wait)
    await dev.close()
    console.log('closed')
  }
} finally {
  fs.writeFileSync(page, source)
  fs.rmSync(heavy, { force: true })
}
process.exit(0)
