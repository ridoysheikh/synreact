import type { PageProps } from 'synreact'

export const load = () => '</script><script>window.pwned = 1</script><!--'

export default function Unsafe({ data }: PageProps<string>) {
  return <p id="data">{data}</p>
}
