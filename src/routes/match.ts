export type Params = Record<string, string | string[]>

// The segments routes are matched by. Throws on a broken escape.
export const pathParts = (pathname: string) => pathname.split('/').filter(Boolean).map(decodeURIComponent)

export function matchRoute(patterns: string[], pathname: string): { index: number; params: Params } | null {
  let parts: string[]
  try {
    parts = pathParts(pathname)
  } catch {
    return null
  }
  for (const [index, pattern] of patterns.entries()) {
    const params = matchParts(pattern.split('/').filter(Boolean), parts)
    if (params) return { index, params }
  }
  return null
}

function matchParts(wanted: string[], parts: string[]): Params | null {
  const params: Params = {}
  for (const [i, segment] of wanted.entries()) {
    if (!segment.startsWith('[')) {
      if (segment !== parts[i]) return null
      continue
    }
    const name = segment.replace(/^\[+(\.\.\.)?|\]+$/g, '')
    if (segment.includes('...')) {
      const rest = parts.slice(i)
      if (rest.length) params[name] = rest
      return rest.length || segment.startsWith('[[') ? params : null
    }
    if (parts[i] === undefined) return null
    params[name] = parts[i]!
  }
  return wanted.length === parts.length ? params : null
}
