export class Refused extends Error {
  status: number
  constructor(status: number) {
    super(`Refused with ${status}`)
    this.status = status
  }
}

// Runs `parallel` at once, lets `most` wait, and turns the rest away.
export function queue(parallel: number, most: number) {
  let running = 0
  const waiting: (() => void)[] = []
  return async <T>(work: () => Promise<T>) => {
    if (running < parallel) running++
    else if (waiting.length < most) await new Promise<void>((go) => waiting.push(go))
    else throw new Refused(503)
    try {
      return await work()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }
}
