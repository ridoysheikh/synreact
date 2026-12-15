import { configureStore, createSlice } from '@reduxjs/toolkit'
import { useState, type ReactNode } from 'react'
import { Provider } from 'react-redux'

const counter = createSlice({ name: 'counter', initialState: 0, reducers: { add: (state) => state + 1 } })

export default function ReduxLayout({ children }: { children: ReactNode }) {
  // Made for each page view, not once for the process: on a server one process answers every visitor.
  const [store] = useState(() => configureStore({ reducer: { counter: counter.reducer } }))
  return <Provider store={store}>{children}</Provider>
}
