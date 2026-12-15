import fs from 'node:fs'
import path from 'node:path'
import { readJson, writeJson } from './json.ts'

// The package's own folder: this one beside src, and the published one beside its compiled files.
export function packageRoot(from = import.meta.dirname): string {
  if (fs.existsSync(path.join(from, 'package.json'))) return from
  return packageRoot(path.dirname(from))
}

// A template of the package copied into `dir`.
export function copyTemplate(name: string, dir: string) {
  fs.cpSync(path.join(packageRoot(), 'templates', name), dir, { recursive: true })
  // npm leaves a file called .gitignore out of a package.
  fs.renameSync(path.join(dir, 'gitignore'), path.join(dir, '.gitignore'))
}

// A new app in `dir`, which is made if it is not there, and must be empty if it is.
export function createApp(dir: string) {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error(`${dir} is not empty`)
  const root = packageRoot()
  const { version, dependencies, peerDependencies, devDependencies } = readJson(path.join(root, 'package.json'))
  fs.mkdirSync(dir, { recursive: true })
  copyTemplate('app', dir)
  const pick = (from: Record<string, string>, names: string[]) => Object.fromEntries(names.map((name) => [name, from[name]]))
  const info = {
    name: path.basename(path.resolve(dir)),
    private: true,
    type: 'module',
    scripts: { dev: 'synjs dev', build: 'synjs build', 'build:static': 'synjs build --static', start: 'synjs start' },
    dependencies: { synjs: `^${version}`, ...pick({ ...dependencies, ...peerDependencies }, ['react', 'react-dom']) },
    devDependencies: pick(devDependencies, ['typescript', '@types/node', '@types/react', '@types/react-dom']),
  }
  writeJson(path.join(dir, 'package.json'), info)
}
