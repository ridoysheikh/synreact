import type { Params } from './routes/match.ts'

export type { Config, Platform } from './config.ts'
export type { Params } from './routes/match.ts'
export { platform } from './runtime/platform.ts'
export {
  ClientOnly, Link, start, useMounted, useParams, usePathname, useRouter, useSearchParams,
  type LinkProps,
} from './runtime/router.tsx'

export type PageProps = { params: Params }
