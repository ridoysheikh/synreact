import { Head } from 'synjs'

export default function SeoPage() {
  return (
    <>
      <Head keywords={['from', 'component']} />
      <h1>Seo page</h1>
      <a id="child" href="/seo/child">Child</a>
    </>
  )
}
