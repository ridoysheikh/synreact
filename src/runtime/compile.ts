import { publicPath } from '../paths.ts'

// Dev only. Asks the server to add a file to the entry, which then arrives as a hot update,
// so the promise only settles when asking fails.
export const compile = (file: string) => () =>
  new Promise<never>((_, reject) => {
    fetch(`${publicPath}compile?file=${encodeURIComponent(file)}`, { method: 'POST' }).then(
      (response) => response.ok || reject(new Error(`Could not compile ${file}`)),
      reject,
    )
  })
