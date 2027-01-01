import type { Config } from './config.ts'

export type SiteSettings = {
  lang: string
  securityHeaders: boolean
  pages: { revalidate?: number; max: number }
  images: { revalidate: number; cacheMB: number }
}

function amount<T extends number | undefined>(name: string, value: unknown, otherwise: T): number | T {
  if (value === undefined) return otherwise
  if (typeof value === 'number' && value >= 0) return value
  throw new Error(`synreact.config.ts: ${name} must be a number, 0 or more, not ${JSON.stringify(value)}`)
}

// Reading its own answer gives it again, as a build's server does.
export const siteSettings = ({ lang = 'en', securityHeaders = true, pages, images }: Config): SiteSettings => ({
  lang,
  securityHeaders,
  pages: { revalidate: amount('pages.revalidate', pages?.revalidate, undefined), max: amount('pages.max', pages?.max, 200) },
  images: {
    revalidate: amount('images.revalidate', images?.revalidate, 24 * 60 * 60),
    cacheMB: amount('images.cacheMB', images?.cacheMB, 500),
  },
})

// Safe for any site. A content policy, or https for good, is the site's to choose.
export const securityHeaders = (site: SiteSettings): Record<string, string> =>
  site.securityHeaders
    ? {
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'x-frame-options': 'SAMEORIGIN',
      }
    : {}

// Replaced at build time by the settings of the site.
export const builtSite = () => siteSettings(JSON.parse(process.env.SYNREACT_SITE || '{}'))
