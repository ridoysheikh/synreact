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
  if (initial) mounted.root = hydrateRoot(element, <Router app={mounted.app} initial={initial} />)
  else (mounted.root = createRoot(element)).render(<Router app={mounted.app} />)
}

export function start(app: AppManifest) {
  // The dev server runs the entry again when routes change.
  const page = window as { synjs?: Mounted }
  if (page.synjs) {
    page.synjs.app = app
    page.synjs.root?.render(<Router app={app} />)
  } else void mount((page.synjs = { app }))
}
