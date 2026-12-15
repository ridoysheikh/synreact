import { redirect, rewrite, type ProxyContext } from 'synjs'

// Runs on the server for a first load and in the browser for each navigation.
export default function proxy({ url }: ProxyContext) {
  if (url.pathname === '/old-shop') redirect('/shop')
  if (url.pathname === '/tea') rewrite('/products/1')
}
