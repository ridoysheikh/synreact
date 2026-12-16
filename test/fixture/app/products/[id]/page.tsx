import { useRouter, useSearchParams, type MetaContext, type PageProps } from 'synreact'
import styles from './product.module.css'

export const staticParams = () => [{ id: '1' }, { id: '2' }]

export const meta = ({ params }: MetaContext) => ({
  title: `Product ${params.id}`,
  description: `Product number ${params.id}`,
})

export default function Product({ params }: PageProps) {
  const router = useRouter()
  return (
    <>
      <h1 className={styles.title}>PRODUCT_PAGE {params.id}</h1>
      <p id="tab">{useSearchParams().get('tab')}</p>
      <button id="next" onClick={() => router.push(`/products/${Number(params.id) + 1}`)}>
        Next
      </button>
      <button id="swap" onClick={() => router.replace('/products/100')}>
        Swap
      </button>
      <button id="back" onClick={() => router.back()}>
        Back
      </button>
    </>
  )
}
