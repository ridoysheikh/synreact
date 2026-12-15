import { configureStore } from '@reduxjs/toolkit'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Provider } from 'react-redux'
import { counter } from './counter'

export default function Libs({ children }: { children: ReactNode }) {
  // Made for each page view, so that no request sees another's state.
  const [store] = useState(() => configureStore({ reducer: { counter: counter.reducer } }))
  const [client] = useState(() => new QueryClient())
  return (
    <Provider store={store}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </Provider>
  )
}
