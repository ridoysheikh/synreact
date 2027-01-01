import type { Params } from './routes/match.ts'

export type { Config, Platform } from './config.ts'
export type { Params } from './routes/match.ts'
export type { HeadersContext, HeadersExport, LoadContext, Meta, MetaContext, MetaExport, ProxyContext } from './runtime/manifest.ts'
export { cached, invalidate } from './runtime/cache.ts'
export { cookies, type CookieOptions, type Cookies } from './runtime/cookies.ts'
export { useCookie, useLocalStorage, useMediaQuery, useOnline, useSessionStorage } from './runtime/hooks.ts'
export { createStore, type Store, type StoreOptions } from './runtime/store.ts'
export { Head, useMeta } from './runtime/head.ts'
export { notFound, redirect, rewrite } from './runtime/signals.ts'
export type { ErrorProps } from './runtime/states.tsx'
export { platform } from './runtime/platform.ts'
export { Image } from './images/image.tsx'
export type { ImageLoader, ImageProps, StaticImage } from './images/url.ts'
export {
  ClientOnly, Link, useMounted, useParams, usePathname, useRouter, useSearchParams,
  type LinkProps,
} from './runtime/router.tsx'

export type PageProps<Data = undefined> = { params: Params; data: Data }
