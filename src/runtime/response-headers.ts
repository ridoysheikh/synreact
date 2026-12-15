import type { HeadersContext, HeadersExport, PageModule } from './manifest.ts'

const evaluate = (source: HeadersExport | undefined, context: HeadersContext): Record<string, string> => {
  try {
    return (typeof source === 'function' ? source(context) : source) ?? {}
  } catch (error) {
    console.error(error)
    return {}
  }
}

// What the layouts and the page set, root first, so that what is deeper wins.
export function routeHeaders(modules: (PageModule | undefined)[], context: HeadersContext) {
  const headers = new Headers()
  for (const module of modules) {
    try {
      for (const [name, value] of Object.entries(evaluate(module?.headers, context))) headers.set(name, value)
    } catch (error) {
      console.error(error)
    }
  }
  return headers
}

// The fixed headers of a route, for a host's file. A function needs a request, which a host does not have.
export function fixedHeaders(modules: PageModule[]) {
  const fixed: Record<string, string> = {}
  let dynamic = false
  for (const { headers } of modules) {
    if (typeof headers === 'function') dynamic = true
    else Object.assign(fixed, headers)
  }
  return { headers: fixed, dynamic }
}
