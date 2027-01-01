# Contributing to SynReact

Thank you for helping. This page says how to set the project up, what a change has to look
like, and how it gets into a release.

## Before you start

- A bug or a small fix: open a pull request. For a bug, a test that fails without your fix is the best report.
- A new feature or a change in behaviour: open an issue first and say what you want to do and why.
  It saves you work if the idea does not fit.
- A question about using SynReact: see the [docs](docs/start.md). Open an issue if they do not answer it.

## Set up

You need Node 22.18 or newer (not 23.0 to 23.5) and npm.

```sh
git clone https://github.com/ridoysheikh/synreact.git
cd synreact
npm install
npm test
```

`npm test` type-checks everything and runs the unit tests. It takes about a minute.

The end-to-end tests build real sites and open them in a browser:

```sh
node --test --test-concurrency=1 test/e2e/server.test.ts   # one file
npm run test:e2e                                           # all of them
```

They need `google-chrome` on your path, and Docker for `test/e2e/output.test.ts`, which checks a
build behind real nginx. Run only the files that touch what you changed while you work. Run
everything once before you open the pull request.

`npm run bench` compares weight and memory with Next.js, and fails when a figure no longer
supports what `test/bench/claims.ts` says. It downloads Next.js into `~/.cache/synreact-bench`,
needs `google-chrome` and Linux, and takes about ten minutes. Run it on a quiet machine.

## Where things are

| Folder | What is in it |
|---|---|
| `src/` | The framework: the CLI, the build, the dev server, rendering, and the runtime that runs in the browser |
| `docs/` | The guides users read |
| `templates/` | What `synreact create` and `synreact add` copy |
| `test/` | Unit tests, and the apps the tests build: `test/fixture` and `test/docs-app` |
| `scripts/` | Packaging and releasing |

## What a change has to follow

- **Pure TypeScript.** SynReact is `.ts` or `.tsx` in strict mode, with no JavaScript sources. The one exception is `src/pack/`, the bundler's JavaScript copied from `@utoo/pack` (see its README).
  Native code (Kotlin, Swift, Rust) goes only in separate native plugins, used through a TypeScript API.
- **Keep memory spikes low.** Compile and load only what is needed, limit work done in parallel, and
  stream instead of buffering. Look at peak memory, not only idle memory.
- **Short comments**, only where the code cannot say it, such as why something is done. No long
  comment blocks, and usually no file header.
- **DRY.** One place for each piece of logic or setting. Reuse before you write.
- **Tests.** A fix comes with a test that fails without it. A feature comes with tests for what it does
  and for what it refuses.
- **Docs.** A change that users can see is in `docs/`. A code block there with `title="app/x.tsx"` must be
  the same as that file in `test/docs-app`, and `npm test` checks it. A block without a title is a
  shell command or a folder tree.
- **No examples in the repository.** Demo and showcase apps stay on your machine. Anything a test needs
  lives under `test/`.

## Commits

One change per commit, in this form:

```
type: short imperative summary
```

- `type` is `feat`, `fix`, `perf`, `docs`, `test` or `chore`. A breaking change is `feat!:` or
  `fix!:`, with a `BREAKING CHANGE:` line in the body that says what to do instead.
- `feat`, `fix` and `perf` are for what someone using SynReact can see: a new capability, a bug they hit,
  a faster build or server. Scripts, CI, the license, the README and the tests are `chore`, `docs` or `test`.
- Lowercase after the colon, no period, 72 characters at most.
- Say what changed in a few plain words: `fix: keep the server up when a page fails`. If the summary
  needs "and", it is two commits. Details go in the body.
- Do not name a phase, a plan or a review step, and do not use marketing words.

The subjects of `feat`, `fix` and `perf` commits are the changelog and decide the next version, so write them
for the person who reads the changelog. `scripts/release.sh`
refuses to release a commit that does not follow the format.

## Pull requests

1. Fork the repository and make a branch named for the change, such as `proxy-redirects`.
2. Make your commits as above, and keep the branch on top of the current `main`.
3. Run `npm test`, and the end-to-end files for what you touched.
4. Open the pull request and say what it changes and why. Link the issue if there is one.

A maintainer will review it. Small, focused pull requests are reviewed faster than large ones.

## Releases

Maintainers release from `main` with `scripts/release.sh`:

```sh
scripts/release.sh --dry-run   # the version and the notes, and nothing is changed
scripts/release.sh             # the version comes from the commits since the last tag
scripts/release.sh minor       # or patch, major, or a number such as 1.4.0
```

It checks that the tree is clean and up to date, that every subject follows the format, and that the
tests pass. Then it sets the version, writes [CHANGELOG.md](CHANGELOG.md), commits, tags `vX.Y.Z`,
pushes, creates the GitHub release, and publishes the package to npm. For that you must be signed in
with `npm login`, and npm asks for your second factor, so run it in a terminal. `--e2e` also runs the
end-to-end tests, `--no-release` leaves out the GitHub release, and `--no-publish` leaves out npm.

`feat` makes a minor version, `fix` and `perf` a patch, and a breaking change a major one (a minor one
before 1.0). `CHANGELOG.md` is written by the script, so fix a wrong entry by fixing the commit subject before
the release. The 0.1.0 entry is the only one written by hand.
