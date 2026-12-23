const maxText = 10_000

const nameOf = (value: object) => {
  const { name } = value.constructor ?? {}
  return name && name !== 'Object' ? `${name} ` : ''
}

function show(value: unknown, depth: number, seen: object[]): string {
  if (typeof value === 'string') return seen.length ? JSON.stringify(value) : value
  if (typeof value === 'bigint') return `${value}n`
  if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`
  if (typeof value !== 'object' || value === null) return Object.is(value, -0) ? '-0' : String(value)
  if (value instanceof Error) return `${value.name}: ${value.message}`
  if (value instanceof Date || value instanceof RegExp) return String(value)
  if (typeof Element !== 'undefined' && value instanceof Element) return `<${value.localName}>`
  if (seen.includes(value)) return '[Circular]'
  const within = [...seen, value]
  const each = (item: unknown) => show(item, depth - 1, within)
  if (Array.isArray(value)) {
    if (!depth) return `[Array(${value.length})]`
    return `[${value.slice(0, 50).map(each).join(', ')}${value.length > 50 ? ', …' : ''}]`
  }
  if (value instanceof Map) return `Map(${value.size}) ${depth ? each(Object.fromEntries([...value].slice(0, 50))) : ''}`.trim()
  if (value instanceof Set) return `Set(${value.size}) ${depth ? each([...value].slice(0, 50)) : ''}`.trim()
  const keys = Object.keys(value)
  if (!keys.length) return `${nameOf(value)}{}`
  if (!depth) return `${nameOf(value)}{…}`
  const fields = keys.slice(0, 50).map((key) => {
    // A getter may do anything, so it is not run.
    const field = Object.getOwnPropertyDescriptor(value, key)
    return `${key}: ${field && 'value' in field ? each(field.value) : '[Getter]'}`
  })
  return `${nameOf(value)}{ ${fields.join(', ')}${keys.length > 50 ? ', …' : ''} }`
}

function safely(value: unknown) {
  try {
    return show(value, 2, [])
  } catch {
    return '[Unreadable]'
  }
}

// The text the console makes of its arguments.
export function formatArgs([first, ...rest]: unknown[]) {
  let text = safely(first)
  if (typeof first === 'string')
    text = first.replace(/%([sdifoOcj%])/g, (whole, kind) => {
      if (kind === '%') return '%'
      if (!rest.length) return whole
      const value = rest.shift()
      if (kind === 'c') return ''
      if (kind === 'd' || kind === 'i') return typeof value === 'symbol' ? 'NaN' : String(Math.trunc(Number(value)))
      if (kind === 'f') return typeof value === 'symbol' ? 'NaN' : String(Number(value))
      return safely(value)
    })
  return [text, ...rest.map(safely)].join(' ').slice(0, maxText)
}
