import { redirect, rewrite, type ProxyContext } from 'synreact'

export default function proxy({ url }: ProxyContext) {
  if (url.pathname === '/moved') redirect('/server')
  if (url.pathname === '/alias') rewrite('/products/5')
  if (url.pathname === '/peek') rewrite('/unsafe')
}
