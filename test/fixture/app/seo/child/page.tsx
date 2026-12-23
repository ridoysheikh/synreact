export const meta = () => ({ lang: 'de', title: 'Child', description: 'From the page' })

export const headers = ({ url }: { url: URL }) => ({ 'x-both': `page ${url.pathname}` })

export default function Child() {
  return <h1>Seo child</h1>
}
