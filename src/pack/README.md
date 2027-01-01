# Bundler layer

The JavaScript that drives the bundler, copied from `@utoo/pack` and `@utoo/pack-shared` 1.6.21
(https://github.com/utooland/utoo, MIT, see `LICENSE`). It is CommonJS, so it stays `.js` and has
its own `package.json` with `"type": "commonjs"`.

What was changed:

- `shared/` is `@utoo/pack-shared`, and `cjs/` requires it by path.
- The analyzer commands and their files are left out, and so are the HTML pages, the proxy, HTTPS and the
  forwarding of the browser's console, none of which SynReact uses.
- The dev server listens on no port. SynReact serves the built files, and hands it the reload socket.
- `find-up`, `nanoid` and `browserslist` are replaced by a few lines of Node.
- The dev server asks the engine for small preallocations, to hold less memory.
- The dev server no longer renames the process, and the messages say SynReact.
- A build error is printed once, without the bundler's own stack, and is sent to the browser in colour.
- Closing the dev server waits for a running build, as the engine's shutdown never returns during one.
- A build error in the first build no longer ends the dev server.
- A saved cache that makes the engine fail is removed at the next start.
- The handle of the dev server says whether a build is running, so that a page can wait for it.

The Turbopack engine itself is native code, which is not copied: it comes from the
`@utoo/pack-<platform>` packages that `package.json` lists as optional dependencies, and
`cjs/binding.js` loads it. Update them together, and check `binding.js` for the version it expects.
