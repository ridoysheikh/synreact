import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export { publicPath } from './paths.ts'
export type Platform = 'web' | 'android' | 'ios' | 'windows'
export type AppPlatform = Exclude<Platform, 'web'>
export type Config = {
  // The language of the pages, for `<html lang>`. A page's `meta` can say another.
  lang?: string
  apiBase?: string
  // Needed for apps. The id is a reverse domain, such as com.example.shop.
  // `entry` is the page an app opens on, for when `/` is not one of its pages.
  app?: { id: string; name?: string; entry?: string }
  images?: {
    // Hosts whose images a server may resize.
    remoteHosts?: string[]
    quality?: number
  }
  // Sent with every answer, unless this is false.
  securityHeaders?: boolean
  // Which console messages of the page `synreact dev` prints: warnings and errors, errors, all, or none.
  browserToTerminal?: 'warn' | 'error' | boolean
  // Exports although proxy.ts, which they leave out, exists.
  export?: { ignoreProxy?: boolean }
}

export const defineConfig = (config: Config) => config

export async function loadConfig(projectDir: string): Promise<Config> {
  const file = path.join(projectDir, 'synreact.config.ts')
  if (!fs.existsSync(file)) return {}
  // The time is in the address, so that a changed file is read again.
  return (await import(`${pathToFileURL(file).href}?${fs.statSync(file).mtimeMs}`)).default
}
