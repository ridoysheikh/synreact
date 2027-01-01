import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { readJson, writeJson } from '../src/json.ts'

const root = path.resolve(import.meta.dirname, '..')

const compiled = (file: string) => file.replace(/^\.\/src\//, './').replace(/\.tsx?$/, '.js')

function exportsOf(map: Record<string, string>) {
  const entry = ([name, file]: [string, string]) =>
    file.endsWith('.d.ts')
      ? [name, { types: file.replace('./src/', './') }]
      : [name, { types: compiled(file).replace(/\.js$/, '.d.ts'), default: compiled(file) }]
  return Object.fromEntries(Object.entries(map).map(entry))
}

// The package as it is published: compiled files, and a package.json that points at them.
export function buildPackage(out = path.join(root, 'dist')) {
  fs.rmSync(out, { recursive: true, force: true })
  const tsc = path.join(root, 'node_modules/typescript/bin/tsc')
  execFileSync(process.execPath, [tsc, '-p', path.join(root, 'tsconfig.build.json'), '--outDir', out], { stdio: 'inherit' })
  fs.cpSync(path.join(root, 'templates'), path.join(out, 'templates'), { recursive: true })
  fs.cpSync(path.join(root, 'docs'), path.join(out, 'docs'), { recursive: true })
  // Plain JavaScript, so tsc does not carry it. A build of this repository leaves its cache beside it.
  fs.cpSync(path.join(root, 'src/pack'), path.join(out, 'pack'), { recursive: true, filter: (file) => path.basename(file) !== '.turbopack' })
  for (const file of ['README.md', 'LICENSE']) fs.copyFileSync(path.join(root, file), path.join(out, file))
  // Types that are only declarations are not compiled, so they are copied, as `.js` imports.
  fs.writeFileSync(path.join(out, 'env.d.ts'), fs.readFileSync(path.join(root, 'src/env.d.ts'), 'utf8').replaceAll(".ts'", ".js'"))
  const { name, version, description, keywords, homepage, bugs, repository, license, type, exports, engines, dependencies, optionalDependencies, devDependencies } = readJson(path.join(root, 'package.json'))
  // React belongs to the app, so that the app and SynReact share one copy.
  const { react, 'react-dom': reactDom, ...own } = dependencies
  const peerDependencies = { react, 'react-dom': reactDom }
  const info = { name, version, description, keywords, homepage, bugs, repository, license, type, bin: { synreact: './cli.js' }, exports: exportsOf(exports), engines, dependencies: own, optionalDependencies, peerDependencies, devDependencies }
  writeJson(path.join(out, 'package.json'), info)
  return out
}

if (process.argv[1] === import.meta.filename) console.log(`Built ${buildPackage()}`)
