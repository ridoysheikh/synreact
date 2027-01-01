import { cached, type LoadContext, type PageProps } from 'synreact'

export const load = ({ fetch }: LoadContext) =>
  cached('offers', 60, async () => {
    const response = await fetch('/offers')
    if (!response.ok) throw new Error(`Offers: ${response.status}`)
    return (await response.json()) as string[]
  })

export default function Offers({ data }: PageProps<string[]>) {
  return (
    <ul>
      {data.map((offer) => (
        <li key={offer}>{offer}</li>
      ))}
    </ul>
  )
}
