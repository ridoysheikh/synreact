# Apps

The same pages run as an Android, iOS or Windows app. The app is the output of
`synjs build --app`, packed into [Tauri 2](https://v2.tauri.app/), so there is no server
and no address to host.

Only Android has been run by us, in an emulator. The Windows and iOS projects are made
the same way, but have not been built or run.

## Make one

Give the app an id in `synjs.config.ts`, as `app: { id: 'com.example.shop', name: 'Shop' }`
(see [Config](config.md)). The id is a domain of yours, written backwards. Then:

```sh
npx synjs add android
npm install
npx synjs build --app android
```

`add` writes a `src-tauri/` folder (keep it in git), and puts the Tauri CLI in your
`devDependencies`. A second `add` for another platform keeps `src-tauri/` as you edited it.
`build --app` builds the web files into `dist/app`, then has Tauri make the app, and
tells you first, before building anything, what you are missing.

The result is a debug app, which can be installed as it is. For Android:
`src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk`.
`--release` makes a release app, which is not signed: signing is up to you.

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

- Every page renders in the browser. There is no server, so `proxy.server.ts` stops the build, as in a static build.
- `platform` is `android`, `ios` or `windows`, so code for other platforms is removed from the bundle.
- An address with no page shows `not-found.tsx`, and a reload on any address works.
- The Back button goes back through the pages, and leaves the app at the first one.
- The app has no web origin, so `load` needs `apiBase` as a full address, and your API must
  allow the app's origin: `http://tauri.localhost` on Android.
  Cookies are unreliable in a web view, so use a token.

## Limits

- Notifications, camera helpers, biometrics and other device features are not part of SynJS yet.
- Apple can refuse an app that is only a website. It needs app-like features, such as working offline.
- A web view is weaker than native UI for heavy animation and very long lists.
