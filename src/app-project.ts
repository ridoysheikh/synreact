import fs from 'node:fs'
import path from 'node:path'
import type { AppPlatform, Config } from './config.ts'
import { packageRoot } from './create.ts'

const tauriCli = '^2.13.1'
// Tauri refuses its own sample id, and the stores need one that belongs to you.
const validId = (id: string) => /^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*)+$/i.test(id) && id !== 'com.tauri.dev'

const readJson = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'))
const writeJson = (file: string, value: unknown) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)

// The Tauri project for apps, made once; a later platform reuses it.
export function addPlatform(projectDir: string, platform: AppPlatform, config: Config) {
  const id = config.app?.id
  if (!id || !validId(id))
    throw new Error(`Set app.id in synjs.config.ts to your own reverse domain, such as 'com.example.shop' (${platform} needs it).`)
  const packageFile = path.join(projectDir, 'package.json')
  const info = readJson(packageFile)
  const target = path.join(projectDir, 'src-tauri')
  if (!fs.existsSync(target)) {
    fs.cpSync(path.join(packageRoot(), 'templates/tauri'), target, { recursive: true })
    // npm leaves a file called .gitignore out of a package.
    fs.renameSync(path.join(target, 'gitignore'), path.join(target, '.gitignore'))
    const file = path.join(target, 'tauri.conf.json')
    const conf = readJson(file)
    const name = config.app?.name ?? info.name
    Object.assign(conf, { productName: name, version: info.version ?? '0.1.0', identifier: id })
    conf.app.windows[0].title = name
    writeJson(file, conf)
  }
  // Gradle runs `npm run tauri`.
  info.scripts = { ...info.scripts, tauri: 'tauri' }
  info.devDependencies = { ...info.devDependencies, '@tauri-apps/cli': tauriCli }
  writeJson(packageFile, info)
}
