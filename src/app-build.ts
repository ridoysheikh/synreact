import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import type { AppPlatform } from './config.ts'

type Env = Record<string, string | undefined>

const home = (env: Env) => env.HOME ?? env.USERPROFILE ?? os.homedir()
// A program is a plain file, or `.exe` on Windows.
const has = (dir: string, name: string) => ['', '.exe'].some((ext) => fs.existsSync(path.join(dir, name + ext)))
// Rust installs itself into ~/.cargo/bin, which a shell may not have on its path.
const cargoBin = (env: Env) => path.join(home(env), '.cargo/bin')
const onPath = (name: string, env: Env) => [...(env.PATH ?? '').split(path.delimiter), cargoBin(env)].some((dir) => has(dir, name))

// Where each system keeps the Android SDK when ANDROID_HOME is not set.
const sdkHomes = (env: Env, host: NodeJS.Platform) =>
  [
    env.ANDROID_HOME,
    path.join(home(env), host === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk'),
    path.join(env.LOCALAPPDATA ?? '', 'Android/Sdk'),
  ].filter((dir): dir is string => !!dir && fs.existsSync(dir))

// Versions as numbers, so that 29.0.2 is newer than 9.0.0.
const byVersion = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })

// The Tauri CLI, from the project's node_modules or one above it. Run with Node, so that no shell is needed.
export function tauriEntry(projectDir: string): string | undefined {
  try {
    return createRequire(path.join(projectDir, 'package.json')).resolve('@tauri-apps/cli/tauri.js')
  } catch {
    return undefined
  }
}

// What a build needs and does not have, and the variables the Tauri tools read.
export function appEnvironment(projectDir: string, platform: AppPlatform, env: Env, host: NodeJS.Platform = process.platform) {
  const problems: string[] = []
  const found: Record<string, string> = {}
  if (!tauriEntry(projectDir)) problems.push('The Tauri CLI is not installed. Run `npm install`.')
  if (!onPath('cargo', env)) problems.push('Rust is not installed. Get it from https://rustup.rs.')
  found.PATH = [cargoBin(env), env.PATH].filter(Boolean).join(path.delimiter)
  if (platform === 'windows' && host !== 'win32') problems.push('A Windows app is built on Windows, or in CI.')
  if (platform === 'ios' && host !== 'darwin') problems.push('An iOS app is built on a Mac with Xcode.')
  if (platform === 'android') {
    if (!env.JAVA_HOME && !onPath('java', env)) problems.push('Java was not found. Install a JDK and set JAVA_HOME (the one inside Android Studio, its jbr folder, will do).')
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

// Android and iOS projects are made by the Tauri CLI, once. Windows has none.
function steps(projectDir: string, platform: AppPlatform, command: string, ...flags: string[]) {
  if (platform === 'windows') return [[command, ...flags]]
  const run = [platform, command, ...flags]
  return fs.existsSync(path.join(projectDir, 'src-tauri/gen', platform)) ? [run] : [[platform, 'init', '--ci'], run]
}

export const tauriCommands = (projectDir: string, platform: AppPlatform, release: boolean) =>
  steps(projectDir, platform, 'build', ...(release ? [] : ['--debug']), ...(platform === 'android' ? ['--apk'] : []))

// Tauri's dev mode shows the dev server at `url`, which is already running.
export const tauriDevCommands = (projectDir: string, platform: AppPlatform, url: string) =>
  steps(projectDir, platform, 'dev', '--config', JSON.stringify({ build: { devUrl: url } }))

const run = (projectDir: string, args: string[], env: Env) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [tauriEntry(projectDir)!, ...args], { cwd: projectDir, env: { ...process.env, ...env }, stdio: 'inherit' })
    // Told to stop, synreact stops what it started, or the build and the app would go on without it.
    let stopped = false
    const stop = (signal: NodeJS.Signals) => {
      stopped = true
      child.kill(signal)
    }
    const signals = ['SIGINT', 'SIGTERM'] as const
    signals.forEach((signal) => process.on(signal, stop))
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      signals.forEach((name) => process.off(name, stop))
      if (code === 0 || stopped) resolve()
      else reject(new Error(`tauri ${args.join(' ')} failed (${signal ?? `exit ${code}`})`))
    })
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

// The app on a device, until it is stopped.
export async function devApp(projectDir: string, platform: AppPlatform, url: string, env: Env) {
  for (const args of tauriDevCommands(projectDir, platform, url)) await run(projectDir, args, env)
}
