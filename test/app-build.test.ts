import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { until } from './helpers/chrome.ts'
import { appEnvironment, tauriCommands, tauriDevCommands, tauriEntry } from '../src/app-build.ts'
import { tree } from './helpers/files.ts'

// A project that has what a build needs, and a toolchain on the path.
function ready(extra: Record<string, string> = {}) {
  const home = tree({ 'bin/cargo': '', 'bin/java': '', 'sdk/ndk/28.0.1/.keep': '', 'sdk/ndk/29.0.2/.keep': '', 'sdk/ndk/9.0.0/.keep': '' })
  const project = tree({ 'src-tauri/tauri.conf.json': '{}', 'node_modules/@tauri-apps/cli/tauri.js': '', ...extra })
  const env = { PATH: path.join(home, 'bin'), ANDROID_HOME: path.join(home, 'sdk'), HOME: home }
  return { project, env, home }
}
const problems = (project: string, platform: 'android' | 'ios' | 'windows', env: Record<string, string>, host: NodeJS.Platform = 'linux') =>
  appEnvironment(project, platform, env, host).problems

test('an Android build with everything in place has no problems, and finds the newest NDK', () => {
  const { project, env } = ready()
  const found = appEnvironment(project, 'android', env, 'linux')
  assert.deepEqual(found.problems, [])
  assert.equal(found.env.NDK_HOME, path.join(env.ANDROID_HOME, 'ndk/29.0.2'))
  assert.equal(found.env.ANDROID_HOME, env.ANDROID_HOME)
})

test('finds Rust in its own folder, and puts it on the path of the tools it starts', () => {
  const { project, env, home } = ready()
  fs.mkdirSync(path.join(home, '.cargo/bin'), { recursive: true })
  fs.renameSync(path.join(home, 'bin/cargo'), path.join(home, '.cargo/bin/cargo'))
  const found = appEnvironment(project, 'android', env, 'linux')
  assert.deepEqual(found.problems, [])
  assert.ok(found.env.PATH.split(path.delimiter).includes(path.join(home, '.cargo/bin')))
})

test('says what to do for each thing that is missing', () => {
  const { env } = ready()
  const bare = tree([])
  const all = problems(bare, 'android', { PATH: '', HOME: bare })
  assert.equal(all.length, 4)
  for (const [i, word] of ['npm install', 'Rust', 'JAVA_HOME', 'Android SDK'].entries()) assert.match(all[i], new RegExp(word), word)
  const { project } = ready()
  fs.rmSync(path.join(env.ANDROID_HOME, 'ndk'), { recursive: true })
  assert.match(problems(project, 'android', env).join(), /NDK/)
})

test('finds the Tauri CLI where npm put it, also above the project in a monorepo', () => {
  const { project } = ready()
  assert.equal(tauriEntry(project), path.join(project, 'node_modules/@tauri-apps/cli/tauri.js'))
  const root = tree({ 'node_modules/@tauri-apps/cli/tauri.js': '', 'packages/shop/package.json': '{}' })
  assert.equal(tauriEntry(path.join(root, 'packages/shop')), path.join(root, 'node_modules/@tauri-apps/cli/tauri.js'))
  assert.equal(tauriEntry(tree([])), undefined)
})

test('Windows is built on Windows, and iOS on a Mac', () => {
  const { project, env } = ready()
  assert.match(problems(project, 'windows', env, 'linux').join(), /on Windows/)
  assert.match(problems(project, 'ios', env, 'linux').join(), /on a Mac/)
  assert.deepEqual(problems(project, 'windows', env, 'win32'), [])
})

test('the Tauri commands: set up the platform once, then build, a debug build unless a release is asked for', () => {
  const dir = tree(['src-tauri/gen/android/.keep'])
  assert.deepEqual(tauriCommands(dir, 'android', false), [['android', 'build', '--debug', '--apk']])
  assert.deepEqual(tauriCommands(dir, 'android', true), [['android', 'build', '--apk']])
  assert.deepEqual(tauriCommands(tree([]), 'android', false), [['android', 'init', '--ci'], ['android', 'build', '--debug', '--apk']])
  assert.deepEqual(tauriCommands(tree([]), 'ios', true), [['ios', 'init', '--ci'], ['ios', 'build']])
  assert.deepEqual(tauriCommands(tree([]), 'windows', false), [['build', '--debug']])
})

test('the dev commands run the Tauri dev mode against the dev server that is already running', () => {
  const config = '{"build":{"devUrl":"http://localhost:3000"}}'
  const made = tree(['src-tauri/gen/android/.keep'])
  assert.deepEqual(tauriDevCommands(made, 'android', 'http://localhost:3000'), [['android', 'dev', '--config', config]])
  assert.deepEqual(tauriDevCommands(tree([]), 'android', 'http://localhost:3000'), [['android', 'init', '--ci'], ['android', 'dev', '--config', config]])
  assert.deepEqual(tauriDevCommands(tree([]), 'windows', 'http://localhost:3000'), [['dev', '--config', config]])
})

test('a stopped synreact stops the Tauri CLI it started, whichever signal it got', async () => {
  const alive = (pid: number) => {
    try {
      return process.kill(pid, 0)
    } catch {
      return false
    }
  }
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    const project = tree({
      'node_modules/@tauri-apps/cli/tauri.js': "require('node:fs').writeFileSync('pid.txt', String(process.pid)); setInterval(() => {}, 1000)",
    })
    const runner = spawn(process.execPath, [path.join(import.meta.dirname, 'helpers/run-dev-app.ts'), project], { stdio: 'inherit' })
    const pidFile = path.join(project, 'pid.txt')
    await until(() => fs.existsSync(pidFile) && fs.readFileSync(pidFile, 'utf8') !== '')
    const child = Number(fs.readFileSync(pidFile, 'utf8'))
    const exited = new Promise((resolve) => runner.on('exit', resolve))
    runner.kill(signal)
    await exited
    const gone = await until(() => !alive(child), 5000)
    if (!gone) process.kill(child, 'SIGKILL')
    assert.ok(gone, `${signal} left the Tauri CLI running`)
  }
})
