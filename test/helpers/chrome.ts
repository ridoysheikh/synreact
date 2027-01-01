import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

type Message = { id?: number; method?: string; params: any; result: any; sessionId?: string }

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function until(test: () => Promise<boolean> | boolean, ms = 10000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await test()) return true
  return false
}

export async function startChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'synreact-chrome-'))
  const chrome = spawn('google-chrome', [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ])
  const portFile = path.join(profile, 'DevToolsActivePort')
  await until(() => fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').includes('\n'))
  const [port, wsPath] = fs.readFileSync(portFile, 'utf8').split('\n')

  const socket = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`)
  await new Promise((r) => socket.addEventListener('open', r))
  let id = 0
  const pending = new Map<number, (result: any) => void>()
  const listeners = new Map<string, (m: Message) => void>()
  socket.addEventListener('message', (event) => {
    const m: Message = JSON.parse(String(event.data))
    if (m.id) pending.get(m.id)?.(m.result)
    else listeners.get(m.sessionId ?? '')?.(m)
  })
  const send = (method: string, params: object = {}, sessionId?: string) =>
    new Promise<any>((resolve) => {
      pending.set(++id, resolve)
      socket.send(JSON.stringify({ id, method, params, sessionId }))
    })

  async function open(url: string, { scripts = true, init = '', whole = true, cache = true } = {}) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const requests: string[] = []
    const errors: string[] = []
    // What arrived: `bytes` as sent, headers and compression included, and `size` once unpacked.
    const received = new Map<string, { url: string; type: string; bytes: number; size: number }>()
    listeners.set(sessionId, ({ method, params }) => {
      if (method === 'Network.requestWillBeSent') {
        requests.push(params.request.url)
        received.set(params.requestId, { url: params.request.url, type: params.type, bytes: 0, size: 0 })
      }
      const arrived = received.get(params.requestId)
      if (arrived && method === 'Network.dataReceived') arrived.size += params.dataLength
      if (arrived && method === 'Network.loadingFinished') arrived.bytes = params.encodedDataLength
      if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description)
      if (method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(params.type))
        errors.push(params.args.map((a: any) => a.value ?? a.description).join(' '))
    })
    for (const domain of ['Runtime', 'Network', 'Page']) await send(`${domain}.enable`, {}, sessionId)
    if (!cache) await send('Network.setCacheDisabled', { cacheDisabled: true }, sessionId)
    await send('Emulation.setScriptExecutionDisabled', { value: !scripts }, sessionId)
    if (init) await send('Page.addScriptToEvaluateOnNewDocument', { source: init }, sessionId)
    await send('Page.navigate', { url }, sessionId)
    const run = async (expression: string) =>
      // Undefined while the page is being replaced.
      (await send('Runtime.evaluate', { expression, returnByValue: true }, sessionId))?.result?.value
    // Without `whole`, a page can be used while the server is still sending it.
    if (whole) await until(async () => (await run('document.readyState')) === 'complete')
    const mouse = (type: string, x: number, y: number, buttons = 1) =>
      send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 }, sessionId)
    async function drag([x, y]: [number, number], [toX, toY]: [number, number]) {
      await mouse('mouseMoved', x, y, 0)
      await mouse('mousePressed', x, y)
      for (let i = 1; i <= 10; i++) await mouse('mouseMoved', x + ((toX - x) * i) / 10, y + ((toY - y) * i) / 10)
      await sleep(150)
      await mouse('mouseReleased', toX, toY, 0)
    }
    // Of the page's JavaScript, once what is free has been collected.
    const heap = async () => {
      await send('HeapProfiler.collectGarbage', {}, sessionId)
      return (await send('Runtime.getHeapUsage', {}, sessionId)).usedSize as number
    }
    return { run, drag, requests, errors, received, heap, close: () => send('Target.closeTarget', { targetId }) }
  }

  const close = async () => {
    const exited = new Promise((r) => chrome.once('exit', r))
    chrome.kill()
    await exited
    // Chrome's child processes may still be writing. A failure here would skip the rest of the cleanup.
    // Not `rmSync`, which on Node 22 gives up on a folder that is still being written to.
    await fs.promises.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  }
  return { open, close }
}
