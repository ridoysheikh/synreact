// What importing an image gives. Add `/// <reference types="synreact/env" />` to a .d.ts of the project.
declare module '*.png' {
  const image: import('./images/url.ts').StaticImage
  export default image
}
declare module '*.jpg' {
  const image: import('./images/url.ts').StaticImage
  export default image
}
declare module '*.jpeg' {
  const image: import('./images/url.ts').StaticImage
  export default image
}
declare module '*.gif' {
  const image: import('./images/url.ts').StaticImage
  export default image
}
declare module '*.webp' {
  const image: import('./images/url.ts').StaticImage
  export default image
}
declare module '*.avif' {
  const image: import('./images/url.ts').StaticImage
  export default image
}
declare module '*.svg' {
  const image: import('./images/url.ts').StaticImage
  export default image
}
// The plain address of any file.
declare module '*?url' {
  const url: string
  export default url
}
declare module '*.css' {
  const classes: Record<string, string>
  export default classes
}
