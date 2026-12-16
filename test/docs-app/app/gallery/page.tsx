import { Image } from 'synreact'
import photo from './photo.png'

export default function Gallery() {
  return (
    <>
      <h1>Gallery</h1>
      {/* An imported image brings its own width and height. */}
      <Image src={photo} alt="A photo" width={300} priority />
      {/* One from public/ needs them. */}
      <Image src="/hero.jpg" alt="The hero" width={400} height={225} />
    </>
  )
}
