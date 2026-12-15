import { Link } from 'synjs'

export default function Home() {
  return (
    <>
      <h1 className="text-3xl font-bold">SynJS home</h1>
      <div style={{ height: 2000 }} />
      <Link id="deep" href="/products/8">
        Product 8
      </Link>
    </>
  )
}
