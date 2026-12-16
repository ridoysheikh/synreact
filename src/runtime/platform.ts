import type { Platform } from '../config.ts'

// Replaced at build time, so code for other platforms is removed.
export const platform = (process.env.SYNREACT_PLATFORM ?? 'web') as Platform
