export class Redirect {
  href: string
  constructor(href: string) {
    this.href = href
  }
}
export class NotFoundSignal {}

export function redirect(href: string): never {
  throw new Redirect(href)
}
export function notFound(): never {
  throw new NotFoundSignal()
}
