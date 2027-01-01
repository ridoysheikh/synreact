export type CookieOptions = {
  path?: string
  domain?: string
  maxAge?: number
  expires?: Date
  sameSite?: 'lax' | 'strict' | 'none'
  secure?: boolean
  // A server can set it. The browser cannot, nor read one.
  httpOnly?: boolean
}
export type Cookies = {
  get(name: string): string | undefined
  all(): Record<string, string>
  set(name: string, value: string, options?: CookieOptions): void
  delete(name: string, options?: Pick<CookieOptions, 'path' | 'domain'>): void
}

export function cookiesOf(header: string | null | undefined) {
  const decode = (text: string) => {
    try {
      return decodeURIComponent(text)
    } catch {
      return text
    }
  }
  const pairs = header?.split(';').filter((pair) => pair.includes('=')) ?? []
  // Of two with one name, the browser sends the one of the closest path first, and that one counts.
  return Object.fromEntries(
    pairs.reverse().map((pair) => {
      const at = pair.indexOf('=')
      return [pair.slice(0, at).trim(), decode(pair.slice(at + 1).trim())]
    }),
  )
}

// A cookie in the form of `Set-Cookie` and of `document.cookie`.
export function cookieText(name: string, value: string, { path = '/', ...options }: CookieOptions = {}) {
  if (!/^[\w!#$%&'*+.^`|~-]+$/.test(name)) throw new Error(`"${name}" cannot be the name of a cookie`)
  const { domain, maxAge, expires, sameSite, secure, httpOnly } = options
  return [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    domain && `Domain=${domain}`,
    maxAge !== undefined && `Max-Age=${Math.floor(maxAge)}`,
    expires && `Expires=${expires.toUTCString()}`,
    sameSite && `SameSite=${sameSite[0]!.toUpperCase()}${sameSite.slice(1)}`,
    secure && 'Secure',
    httpOnly && 'HttpOnly',
  ].filter(Boolean).join('; ')
}

// What a request has, and what the response will set. The server provides it for each request.
// `state` is what the request's stores hold. `used` says that `cookies()` was asked for, `sent` that the headers are gone.
export type Jar = { request: Record<string, string>; response: Headers; state: Map<string, unknown>; used?: boolean; sent?: boolean }
let provider: () => Jar | undefined = () => undefined
export const provideJar = (get: () => Jar | undefined) => void (provider = get)
export const currentJar = () => provider()

// `constructor` and the like are on every object.
const named = (all: Record<string, string>, name: string) => (Object.hasOwn(all, name) ? all[name] : undefined)

const removal = (name: string, options?: Pick<CookieOptions, 'path' | 'domain'>) =>
  cookieText(name, '', { ...options, maxAge: 0, expires: new Date(0) })

const nowhere = (what: string) => () => {
  throw new Error(`Cannot ${what} a cookie here: there is no request, as in a build. Do it in the browser.`)
}

function tooLate(): never {
  throw new Error('Cannot set a cookie here: this `stream` page has begun, and its headers are sent. The browser will run `load` instead.')
}

// Reads and sets cookies where the code runs: the request on the server, the page in the browser.
export function cookies(): Cookies {
  const jar = provider()
  if (jar) {
    jar.used = true
    return {
      get: (name) => named(jar.request, name),
      all: () => ({ ...jar.request }),
      set(name, value, options) {
        if (jar.sent) tooLate()
        jar.request[name] = value
        jar.response.append('set-cookie', cookieText(name, value, options))
      },
      delete(name, options) {
        if (jar.sent) tooLate()
        delete jar.request[name]
        jar.response.append('set-cookie', removal(name, options))
      },
    }
  }
  if (typeof document === 'undefined')
    return { get: () => undefined, all: () => ({}), set: nowhere('set'), delete: nowhere('delete') }
  return {
    get: (name) => named(cookiesOf(document.cookie), name),
    all: () => cookiesOf(document.cookie),
    set(name, value, options) {
      if (options?.httpOnly) throw new Error('A cookie can be httpOnly only when a server sets it')
      document.cookie = cookieText(name, value, options)
    },
    delete: (name, options) => void (document.cookie = removal(name, options)),
  }
}
