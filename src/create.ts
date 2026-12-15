import fs from 'node:fs'
import path from 'node:path'

// The package's own folder: this one beside src, and the published one beside its compiled files.
export function packageRoot(from = import.meta.dirname): string {
  if (fs.existsSync(path.join(from, 'package.json'))) return from
  return packageRoot(path.dirname(from))
}

// A new app in `dir`, which is made if it is not there, and must be empty if it is.
export function createApp(dir: string) {
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error(`${dir} is not empty`)
  const root = packageRoot()
  const { version, dependencies, peerDependencies, devDependencies } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  fs.mkdirSync(dir, { recursive: true })
  fs.cpSync(path.join(root, 'templates/app'), dir, { recursive: true })
  // npm leaves a file called .gitignore out of a package.
  fs.renameSync(path.join(dir, 'gitignore'), path.join(dir, '.gitignore'))
  const pick = (from: Record<string, string>, names: string[]) => Object.fromEntries(names.map((name) => [name, from[name]]))
  const info = {
    name: path.basename(path.resolve(dir)),
    private: true,
    type: 'module',
    scripts: { dev: 'synjs dev', build: 'synjs build', 'build:static': 'synjs build --static', start: 'synjs start' },
    dependencies: { synjs: `^${version}`, ...pick({ ...dependencies, ...peerDependencies }, ['react', 'react-dom']) },
    devDependencies: pick(devDependencies, ['typescript', '@types/node', '@types/react', '@types/react-dom']),
  }
  fs.writeFileSync(path.join(dir, 'package.json'), `${JSON.stringify(info, null, 2)}\n`)
}
