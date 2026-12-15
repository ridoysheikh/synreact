import { notFound, type LoadContext, type PageProps } from 'synjs'

type Product = { id: string; name: string }

const products: Product[] = [
  { id: '1', name: 'Tea' },
  { id: '2', name: 'Coffee' },
]

// The static build writes a page for each of these. Any other id is loaded in the browser.
export const staticParams = () => products.map(({ id }) => ({ id }))

// Runs on the server or the build machine first, and in the browser after that.
// Fetch your API here instead: `fetch('https://api.example.com/products/' + params.id)`.
export const load = ({ params }: LoadContext) => products.find(({ id }) => id === params.id) ?? notFound()

export const meta = ({ data }: { data: Product }) => ({ title: data.name })

export default function ProductPage({ data }: PageProps<Product>) {
  return <h1>{data.name}</h1>
}
