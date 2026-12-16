# Apps

The same pages run as an Android, iOS or Windows app. The app is the output of
`synreact export --target`, packed into [Tauri 2](https://v2.tauri.app/), so there is no server
and no address to host.

Only Android has been run by us, in an emulator. The Windows and iOS projects are made
the same way, but have not been built or run.

## Make one

Give the app an id in `synreact.config.ts`, as `app: { id: 'com.example.shop', name: 'Shop' }`
(see [Config](config.md)). The id is a domain of yours, written backwards. Then:

```sh
npx synreact add android
npm install
npx synreact export --target android
```

`add` writes a `src-tauri/` folder (keep it in git), and puts the Tauri CLI in your
`devDependencies`. A second `add` for another platform keeps `src-tauri/` as you edited it. The id and name are written
once: change them later in `src-tauri/tauri.conf.json`. The version is read from `package.json`.
The icons are Tauri's own: make yours with `npx tauri icon my-logo.png`.
`export --target` builds the web files into `dist/app`, then has Tauri make the app. First it checks
Rust, Java, the Android SDK and NDK and the Tauri CLI, and says what is missing. Other gaps, such as
the Rust Android targets, Xcode or the Windows C++ Build Tools, show when Tauri runs.
Without `src-tauri/`, it stops after the web files.

The result is a debug app, which can be installed as it is. For Android:
`src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk`.
`--release` makes a release app, which is not signed: signing is up to you.

## Pages for an app

A page or layout can say which platforms have it, with `export const platforms = ['web']`, so that a
landing page stays on the web. An app that has no `/` page opens on `app.entry` in the config, such as
`/home`. See [Routing](routing.md#platforms).

## On a device while you work

```sh
npx synreact dev --app android
```

starts the dev server and shows it in the app on the Android emulator that is running. `platform` is the app's.
Stop it with Ctrl+C. An edit shows when the app loads the page again, so close and open the app: the live
update of the browser does not reach it, as Tauri's dev proxy does not pass WebSockets, and neither does
the build error overlay. A phone or tablet was not tried. Run one dev server for a project at a time,
this one or `synreact dev`, as both write to the project's `.synreact` folder.

## What you need

| App | Needs |
|---|---|
| Android | Rust with the Android targets, a JDK, the Android SDK and its NDK. `ANDROID_HOME` and `NDK_HOME` are found in the usual places when not set |
| Windows | Rust and the Microsoft C++ Build Tools, on Windows or in CI |
| iOS | Rust and Xcode, on a Mac |

The Rust Android targets come from `rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`.
Gradle may add parts of the Android SDK by itself during the first build.
A debug build holds all four processor types and is large (about 500 MB); it is for trying the app.

## How it differs from the web

- Every page renders in the browser. There is no server, so `proxy.ts` stops the build, as in any export.
- `platform` is `android`, `ios` or `windows`, so code for other platforms is removed from the bundle.
- An address with no page shows `not-found.tsx`, and a reload on any address works.
- The Back button goes back through the pages, and leaves the app at the first one.
- The app has no web origin, so `load` needs `apiBase` as a full address, and your API must
  allow the app's origin: `http://tauri.localhost` on Android.
  Cookies are unreliable in a web view, so use a token.

## Limits

- Notifications, camera helpers, biometrics and other device features are not part of SynReact yet.
- Apple can refuse an app that is only a website. It needs app-like features, such as working offline.
- A web view is weaker than native UI for heavy animation and very long lists.
