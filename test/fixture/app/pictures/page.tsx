import { Image } from 'synreact'
import photo from './photo.png'
import './pictures.css'

export default function Pictures() {
  return (
    <>
      <h1>Pictures</h1>
      <Image id="imported" src={photo} alt="Imported" width={300} priority />
      <Image id="public" src="/hero image.jpg" alt="From public/" width={400} height={225} />
      <div className="frame">
        <Image id="filled" src={photo} alt="Filled" fill sizes="320px" />
      </div>
      <div className="backdrop" />
    </>
  )
}
