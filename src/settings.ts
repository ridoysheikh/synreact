import type { Config } from './config.ts'

export type SiteSettings = { lang: string; securityHeaders: boolean }

export const siteSettings = ({ lang = 'en', securityHeaders = true }: Config): SiteSettings => ({ lang, securityHeaders })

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
