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
