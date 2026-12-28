import { startTransition } from 'react'
import { createRoot, hydrateRoot, type Root } from 'react-dom/client'
import type { AppManifest } from './manifest.ts'
import { Router, serverView } from './router.tsx'

// Apart from the router, so the server bundle does not carry React's browser renderer.
type Mounted = { app: AppManifest; root?: Root }

// The server's HTML stays on screen until its code is here.
async function mount(mounted: Mounted) {
  const element = document.getElementById('root')!
  const { entry } = mounted.app
  if (entry && location.pathname === '/') history.replaceState(null, '', entry + location.search + location.hash)
  const initial = await serverView(mounted.app)
  // In a transition React works in slices, and the browser can answer between them.
  if (initial)
    startTransition(() => {
      mounted.root = hydrateRoot(element, <Router app={mounted.app} initial={initial} />)
    })
  else (mounted.root = createRoot(element)).render(<Router app={mounted.app} />)
}

export function start(app: AppManifest) {
  // The dev server runs the entry again when routes change.
  const page = window as { synreact?: Mounted }
  if (page.synreact) {
    page.synreact.app = app
    page.synreact.root?.render(<Router app={app} />)
  } else void mount((page.synreact = { app }))
}
