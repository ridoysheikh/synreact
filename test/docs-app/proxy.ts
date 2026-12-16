import { redirect, rewrite, type ProxyContext } from 'synreact'

// Runs on the server, before the page, for a first load. Moving between pages in the browser skips it.
export default function proxy({ url, cookies, responseHeaders }: ProxyContext) {
  responseHeaders.set('x-app', 'docs')
  if (url.pathname === '/old-shop') redirect('/shop')
  if (url.pathname === '/tea') rewrite('/products/1')
  if (url.pathname.startsWith('/account') && !cookies.session) redirect('/')
}
