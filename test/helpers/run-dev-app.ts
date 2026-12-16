import { devApp } from '../../src/app-build.ts'

// Runs the Tauri dev mode of the project given, as `synreact dev --app` does, and ends when it ends.
await devApp(process.argv[2]!, 'windows', 'http://localhost:1', {}).catch(() => undefined)
process.exit(0)
