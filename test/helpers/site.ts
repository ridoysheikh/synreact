import assert from 'node:assert/strict'
import path from 'node:path'
import { startChrome, until } from './chrome.ts'
import { serveAll } from './serve.ts'

export const project = path.resolve(import.meta.dirname, '../fixture')
export const text = (selector: string) => `document.querySelector('${selector}')?.textContent`
export const click = (selector: string) => `document.querySelector('${selector}').click()`

// Waits for an expression of the page to be as wanted, and says if it never is.
export async function see(page: { run(expression: string): Promise<unknown> }, expression: string, wanted: unknown) {
  await until(async () => (await page.run(expression)) === wanted, 5000)
  assert.equal(await page.run(expression), wanted)
}

// Server HTML shows before React has taken it over; clicks before then are the browser's own.
// Not only the first child: React puts its preload links before the page.
export const hydrated = `[...document.querySelectorAll('#root > *')].some((el) => Object.keys(el).some((key) => key.startsWith('__react')))`

export async function openSite(dir: string, broken?: (file: string) => boolean) {
  const server = await serveAll(dir, broken)
  const chrome = await startChrome()

  async function visit(url: string, options?: { init?: string }) {
    const page = await chrome.open(server.origin + url, options)
    await until(async () => Boolean(await page.run(hydrated)), 5000)
    const see = async (expression: string, wanted: unknown) => {
      await until(async () => (await page.run(expression)) === wanted, 5000)
      assert.equal(await page.run(expression), wanted)
    }
    return { ...page, see }
  }

  const close = async () => {
    await chrome.close()
    server.close()
  }
  return { visit, requests: server.requests, close }
}
export type Site = Awaited<ReturnType<typeof openSite>>
