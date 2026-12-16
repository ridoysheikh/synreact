import type { HeadersContext } from 'synreact'

// A function gets what the page loaded. A host cannot run it, so an export leaves it out.
export const headers = ({ params }: HeadersContext) => ({ 'x-page': params.id ?? 'dashboard' })

export default function DashboardPage() {
  return <h1>Dashboard</h1>
}
