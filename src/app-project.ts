import fs from 'node:fs'
import path from 'node:path'
import type { AppPlatform, Config } from './config.ts'
import { copyTemplate } from './create.ts'
import { readJson, writeJson } from './json.ts'

const tauriCli = '^2.13.1'
// Words that cannot be a part of an Android package name.
const keywords = new Set(
  `abstract as assert boolean break byte case catch char class const continue default do double else enum extends false final finally
  float for fun goto if implements import in instanceof int interface is long native new null object package private protected public
  return short static strictfp super switch synchronized this throw throws transient true try typealias val var void volatile when while`.split(/\s+/),
)
// Tauri refuses its own sample id, and the stores need one that belongs to you.
const validId = (id: string) => {
  const parts = id.split('.')
  return parts.length > 1 && parts.every((part) => /^[a-z][a-z0-9-]*$/i.test(part) && !keywords.has(part.toLowerCase())) && id !== 'com.tauri.dev'
}

// The Tauri project for apps, made once; a later platform reuses it.
export function addPlatform(projectDir: string, platform: AppPlatform, config: Config) {
  const id = config.app?.id
  if (!id || !validId(id))
    throw new Error(
      `Set app.id in synreact.config.ts to your own reverse domain, such as 'com.example.shop' (${platform} needs it). ` +
        'Parts are letters, digits and hyphens, there are at least two, and none is a Java keyword.',
    )
  const packageFile = path.join(projectDir, 'package.json')
  const info = readJson(packageFile)
  const target = path.join(projectDir, 'src-tauri')
  if (!fs.existsSync(target)) {
    copyTemplate('tauri', target)
    const file = path.join(target, 'tauri.conf.json')
    const conf = readJson(file)
    const name = config.app?.name ?? info.name?.split('/').pop() ?? path.basename(path.resolve(projectDir))
    // Tauri reads the version from package.json, so that a new version there is the app's.
    Object.assign(conf, { productName: name, version: info.version ? '../package.json' : '0.1.0', identifier: id })
    conf.app.windows[0].title = name
    writeJson(file, conf)
  }
  // Gradle runs `npm run tauri`.
  info.scripts = { ...info.scripts, tauri: 'tauri' }
  info.devDependencies = { '@tauri-apps/cli': tauriCli, ...info.devDependencies }
  writeJson(packageFile, info)
}
