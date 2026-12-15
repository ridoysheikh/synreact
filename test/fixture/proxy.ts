import { redirect, rewrite, type ProxyContext } from 'synjs'

export default function proxy({ url }: ProxyContext) {
  if (url.pathname === '/moved') redirect('/server')
  if (url.pathname === '/alias') rewrite('/products/5')
  if (url.pathname === '/peek') rewrite('/unsafe')
  // Only the browser knows this, so on a first load it works only in builds without a server.
  if (url.pathname === '/measure' && typeof window !== 'undefined' && localStorage.getItem('away')) redirect('/server')
}
