import { Component, useEffect, type ComponentType, type ReactNode } from 'react'
import { reportError } from './devtools/events.ts'
import { isSignal, NotFoundSignal, Redirect } from './signals.ts'

export type ErrorProps = { error: Error; retry(): void }

export const DefaultNotFound = () => <h1>Not found</h1>
export const DefaultError = ({ error, retry }: ErrorProps) => (
  <>
    <h1>Something went wrong</h1>
    <p>{error.message}</p>
    <button onClick={retry}>Retry</button>
  </>
)

// `view` counts navigations and retries.
type Props = ErrorHandlers & { children?: ReactNode; thrown?: unknown; view: number }
type ErrorHandlers = {
  ErrorPage: ComponentType<ErrorProps>
  NotFound: ComponentType
  retry(): void
  redirect(href: string): void
}

function Follow({ href, redirect }: { href: string; redirect(href: string): void }) {
  useEffect(() => redirect(href), [href, redirect])
  return null
}

// Shows what `load` threw (`thrown`) or what a child throws while rendering.
export class Boundary extends Component<Props, { caught?: unknown }> {
  state: { caught?: unknown } = {}
  static getDerivedStateFromError(caught: unknown) {
    return { caught }
  }
  // A retry renders the children again. Only an error already shown is cleared, so that
  // one thrown by this very update is not thrown twice.
  componentDidUpdate(previous: Props, before: { caught?: unknown }) {
    if (previous.view !== this.props.view && before.caught !== undefined) this.setState({ caught: undefined })
  }
  componentDidCatch(error: unknown) {
    if (process.env.NODE_ENV === 'development' && !isSignal(error))
      reportError({ error, fatal: this.props.ErrorPage === DefaultError, logged: true })
  }
  render() {
    const { thrown = this.state.caught, ErrorPage, NotFound, retry, redirect, children } = this.props
    if (thrown === undefined) return children
    if (thrown instanceof Redirect) return <Follow href={thrown.href} redirect={redirect} />
    if (thrown instanceof NotFoundSignal) return <NotFound />
    return <ErrorPage error={thrown instanceof Error ? thrown : new Error(String(thrown))} retry={retry} />
  }
}
