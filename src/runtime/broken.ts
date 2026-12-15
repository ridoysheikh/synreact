import { publicPath } from '../paths.ts'

// A host may answer a missing script with a page. That runs as a syntax error at its very
// start, and the import that asked for it never settles.
let broken = false
const waiting = new Set<() => void>()
if (typeof addEventListener === 'function')
  addEventListener('error', (event) => {
    if (!(event.error instanceof SyntaxError) || !event.filename.includes(publicPath)) return
    if (event.lineno !== 1 || event.colno !== 1) return
    broken = true
    waiting.forEach((fail) => fail())
  })

export function orBroken<T>(load: Promise<T>): Promise<T> {
  let fail = () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  const failed = new Promise<never>((_, reject) => {
    fail = () => reject(new Error('A script of this page is missing'))
    // One failed earlier, so this may never settle. Code already loaded still wins the second.
    if (broken) timer = setTimeout(fail, 1000)
  })
  waiting.add(fail)
  return Promise.race([load, failed]).finally(() => {
    waiting.delete(fail)
    clearTimeout(timer)
  })
}
