type Intercept = (id: string) => (() => void) | undefined
const runtime = globalThis as { $RefreshInterceptModuleExecution$?: Intercept }

// Says when a file runs a second time, which is an edit that has arrived. The entry does at each page first visited.
export function onEdit(edited: () => void) {
  const before = runtime.$RefreshInterceptModuleExecution$
  const seen = new Set<string>()
  runtime.$RefreshInterceptModuleExecution$ = (id) => {
    if (seen.has(id)) edited()
    else if (!String(id).includes('.synreact/dev/entry')) seen.add(id)
    return before?.(id)
  }
}
