type Area = 'sessionStorage' | 'localStorage'

// Browsers that block site data throw on any use of storage.
export const stored = (key: string, area: Area = 'sessionStorage') => {
  try {
    return globalThis[area].getItem(key)
  } catch {
    return null
  }
}

export function store(key: string, value: string | null, area: Area = 'sessionStorage') {
  try {
    if (value === null) globalThis[area].removeItem(key)
    else globalThis[area].setItem(key, value)
    return true
  } catch {
    return false
  }
}
