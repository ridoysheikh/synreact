import { Link } from 'synreact'

export const meta = () => ({ title: 'Home', description: 'A SynReact app' })

export default function Home() {
  return (
    <>
      <h1>Welcome to SynReact</h1>
      <p>Edit app/page.tsx and save.</p>
      <p>
        <Link href="/gallery">Gallery</Link>: pictures that are resized for you.
      </p>
    </>
  )
}
