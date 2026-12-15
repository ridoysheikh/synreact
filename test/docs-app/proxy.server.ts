import { redirect, type ServerProxyContext } from 'synjs'

// Only where there is a server: `dev` and `synjs build`. Runs before proxy.ts.
export default function proxy({ url, cookies, responseHeaders }: ServerProxyContext) {
  responseHeaders.set('x-app', 'docs')
  if (url.pathname.startsWith('/account') && !cookies.session) redirect('/')
}
