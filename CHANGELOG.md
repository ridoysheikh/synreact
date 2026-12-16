# Changelog

All notable changes, newest first. Written by scripts/release.sh from the commits.

## 0.1.0 - 2026-12-16

### Features

- add scripts/release.sh (`def07c0`)
- add the logic of a release (`11875b6`)
- name the dev, start and preview processes (`9a0fe7b`)
- rename the package and the CLI to synreact (`bdb2d40`)
- replace host config files with routes.json (`f03ba67`)
- add createStore for state shared by components (`8d33055`)
- add hooks that are safe to render on the server (`b568786`)
- add a loader for pages the browser renders (`00448bd`)
- let pages and layouts say which platforms have them (`0568c0b`)
- add headers to pages and layouts (`896e15b`)
- add cookies() for server and browser cookies (`51994be`)
- let layouts export load (`dcdfcee`)
- run proxy.ts on the server only (`eafeff2`)
- add metadata to layouts and components (`5425d63`)
- add render modes for pages and layouts (`ce33dad`)
- add synjs export in place of build --static and --app (`a2ca6aa`)
- add gallery, loading, error and not-found pages to the starter (`e8fb9b8`)
- add synjs dev --app to run the dev server in an app (`a336e55`)
- ship the README and guide in the package (`179f8ad`)
- add Android, iOS and Windows app builds (`47df5a8`)
- show build errors over the page in dev (`f4f4abc`)
- add synjs create to start an app (`6b97317`)
- compile SynJS into a package that installs with npm (`92d4901`)
- resize images at build time for static and app builds (`5eb8dbc`)
- resize images on request in the server build and dev (`c993a4a`)
- give imported images their width and height (`d0fde9d`)
- add the Image component (`200f609`)
- add proxy.ts and proxy.server.ts for redirects and rewrites (`799c0cd`)
- render pages on the dev server (`4e84028`)
- prerender static builds with staticParams (`207e0e5`)
- add server rendering with build and start (`28a80e0`)
- add page titles and meta tags (`6bdb5aa`)
- add a dev server that compiles pages as they are visited (`968c21a`)
- add host rules, app builds and a preview server (`48067a8`)
- add data loading with loading, error and not-found states (`35cc687`)
- add file-based routing and static builds (`6b859d5`)

### Fixes

- stop Tauri when synjs stops and refuse --release for dev (`6f75979`)
- refuse --release without --app and slow overlay reconnects (`4efc73a`)
- run the Tauri CLI without a shell and validate app ids (`574f1db`)
- use the app's own copy of React (`015985e`)
- serve images that cannot be resized as they are (`3f6ff56`)
- stop redirect rules from hiding built files on static hosts (`12b70e9`)
- render in the browser when load() fetches a relative path (`a52b82b`)
- keep browser-only pages out of server rendering (`b798308`)
- keep the server up when a page handler fails (`949db1d`)
- recover from missing scripts, blocked storage and reloads (`cdc823e`)

### Performance

- lower the running server's peak memory under load (`d35e563`)

### Documentation

- add the MIT license (`92cec1f`)
- add a contributing guide (`d817fd0`)
- describe the framework on the starter page (`417c4d4`)
- replace the logo (`835dba7`)
- add a logo to the README (`8de5fef`)
- add a guide to browser code, state and libraries (`c48b4ea`)
- link synlor.com as a site built with SynJS (`fa173fd`)
- add a guide to apps (`995db69`)
- say that SynJS is not on npm yet (`7ed50f7`)
- add a README and a guide (`4cd57f4`)
