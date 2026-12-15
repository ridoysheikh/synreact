import type { Params } from './routes/match.ts'

export type { Config, Platform } from './config.ts'
export type { Params } from './routes/match.ts'
export type { LoadContext, Meta, MetaContext } from './runtime/manifest.ts'
export { notFound, redirect } from './runtime/signals.ts'
export type { ErrorProps } from './runtime/states.tsx'
export { platform } from './runtime/platform.ts'
export {
  ClientOnly, Link, start, useMounted, useParams, usePathname, useRouter, useSearchParams,
  type LinkProps,
} from './runtime/router.tsx'

export type PageProps<Data = undefined> = { params: Params; data: Data }
