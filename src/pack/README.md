# Bundler layer

The JavaScript that drives the bundler, copied from `@utoo/pack` and `@utoo/pack-shared` 1.6.21
(https://github.com/utooland/utoo, MIT, see `LICENSE`). It is CommonJS, so it stays `.js` and has
its own `package.json` with `"type": "commonjs"`.

What was changed:

- `shared/` is `@utoo/pack-shared`, and `cjs/` requires it by path.
- The analyzer commands and their files are left out.
- The dev server no longer renames the process, and the messages say SynReact.
- A build error is printed once, without the bundler's own stack, and is sent to the browser in colour.
- Closing the dev server waits for a running build, as the engine's shutdown never returns during one.
- A saved cache that makes the engine fail is removed at the next start.
- The handle of the dev server says whether a build is running, so that a page can wait for it.

The Turbopack engine itself is native code, which is not copied: it comes from the
`@utoo/pack-<platform>` packages that `package.json` lists as optional dependencies, and
`cjs/binding.js` loads it. Update them together, and check `binding.js` for the version it expects.
