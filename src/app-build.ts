import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { AppPlatform } from './config.ts'

type Env = Record<string, string | undefined>

// A program is a plain file, or `.exe` or `.cmd` on Windows.
const has = (dir: string, name: string) => ['', '.exe', '.cmd'].some((ext) => fs.existsSync(path.join(dir, name + ext)))
// Rust installs itself into ~/.cargo/bin, which a shell may not have on its path.
const cargoBin = (env: Env) => path.join(env.HOME ?? '', '.cargo/bin')
const onPath = (name: string, env: Env) => [...(env.PATH ?? '').split(path.delimiter), cargoBin(env)].some((dir) => has(dir, name))

// Where each system keeps the Android SDK when ANDROID_HOME is not set.
const sdkHomes = (env: Env, host: NodeJS.Platform) =>
  [
    env.ANDROID_HOME,
    path.join(env.HOME ?? '', host === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk'),
    path.join(env.LOCALAPPDATA ?? '', 'Android/Sdk'),
  ].filter((dir): dir is string => !!dir && fs.existsSync(dir))

// Versions as numbers, so that 29.0.2 is newer than 9.0.0.
const byVersion = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })

// What a build needs and does not have, and the variables the Tauri tools read.
export function appEnvironment(projectDir: string, platform: AppPlatform, env: Env, host: NodeJS.Platform = process.platform) {
  const problems: string[] = []
  const found: Record<string, string> = {}
  if (!fs.existsSync(path.join(projectDir, 'src-tauri'))) problems.push(`No src-tauri folder. Run \`synjs add ${platform}\` first.`)
  if (!has(path.join(projectDir, 'node_modules/.bin'), 'tauri')) problems.push('The Tauri CLI is not installed. Run `npm install`.')
  if (!onPath('cargo', env)) problems.push('Rust is not installed. Get it from https://rustup.rs.')
  found.PATH = [cargoBin(env), env.PATH].filter(Boolean).join(path.delimiter)
  if (platform === 'windows' && host !== 'win32') problems.push('A Windows app is built on Windows, or in CI.')
  if (platform === 'ios' && host !== 'darwin') problems.push('An iOS app is built on a Mac with Xcode.')
  if (platform === 'android') {
    if (!env.JAVA_HOME && !onPath('java', env)) problems.push('Java is not installed. Install a JDK, or Android Studio, which has one.')
    const [sdk] = sdkHomes(env, host)
    const ndks = sdk && fs.existsSync(path.join(sdk, 'ndk')) ? fs.readdirSync(path.join(sdk, 'ndk')).sort(byVersion) : []
    if (!sdk) problems.push('The Android SDK was not found. Install Android Studio, or set ANDROID_HOME.')
    else if (!env.NDK_HOME && !ndks.length) problems.push('The Android NDK is not installed. Add "NDK (Side by side)" in the SDK Manager.')
    else {
      found.ANDROID_HOME = sdk
      found.NDK_HOME = env.NDK_HOME ?? path.join(sdk, 'ndk', ndks.at(-1)!)
    }
  }
  return { problems, env: found }
}

// Android and iOS projects are made by the Tauri CLI, once.
export function tauriCommands(projectDir: string, platform: AppPlatform, release: boolean) {
  const flags = release ? [] : ['--debug']
  if (platform === 'windows') return [['build', ...flags]]
  const made = fs.existsSync(path.join(projectDir, 'src-tauri/gen', platform))
  const build = [platform, 'build', ...flags, ...(platform === 'android' ? ['--apk'] : [])]
  return made ? [build] : [[platform, 'init', '--ci'], build]
}

const run = (projectDir: string, args: string[], env: Env) =>
  new Promise<void>((resolve, reject) => {
    const bin = path.join(projectDir, 'node_modules/.bin/tauri')
    const child = spawn(bin, args, { cwd: projectDir, env: { ...process.env, ...env }, stdio: 'inherit', shell: process.platform === 'win32' })
    child.on('error', reject)
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`tauri ${args.join(' ')} failed (exit ${code})`))))
  })

// Checked before the web files are built, so that a missing tool does not cost a build.
export function checkApp(projectDir: string, platform: AppPlatform) {
  const { problems, env } = appEnvironment(projectDir, platform, process.env)
  if (problems.length) throw new Error(problems.join('\n'))
  return env
}

// The app, made from the web files already built in dist/app.
export async function buildApp(projectDir: string, platform: AppPlatform, release: boolean, env: Env) {
  for (const args of tauriCommands(projectDir, platform, release)) await run(projectDir, args, env)
}
