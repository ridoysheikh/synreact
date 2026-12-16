import { Head } from 'synreact'

export default function Blog() {
  return (
    <>
      {/* Any component can add to the head. The deepest one wins. */}
      <Head robots={{ index: true }} />
      <h1>Blog</h1>
    </>
  )
}
