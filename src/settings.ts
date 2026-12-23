import type { Config } from './config.ts'

export type SiteSettings = { lang: string }

export const siteSettings = ({ lang = 'en' }: Config): SiteSettings => ({ lang })

// Replaced at build time by the settings of the site.
export const builtSite = () => siteSettings(JSON.parse(process.env.SYNREACT_SITE || '{}'))
