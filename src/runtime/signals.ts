export class Redirect {
  href: string
  constructor(href: string) {
    this.href = href
  }
}
export class NotFoundSignal {}
export class Rewrite {
  href: string
  constructor(href: string) {
    this.href = href
  }
}

// How a page is left or refused, and no error.
export const isSignal = (thrown: unknown): boolean =>
  thrown instanceof Redirect || thrown instanceof NotFoundSignal || thrown instanceof Rewrite

export function redirect(href: string): never {
  throw new Redirect(href)
}
export function notFound(): never {
  throw new NotFoundSignal()
}
// For a proxy only.
export function rewrite(href: string): never {
  throw new Rewrite(href)
}
