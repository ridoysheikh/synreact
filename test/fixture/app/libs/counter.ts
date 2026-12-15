import { createSlice } from '@reduxjs/toolkit'

export const counter = createSlice({
  name: 'counter',
  initialState: { value: 0 },
  reducers: { increment: (state) => void (state.value += 1) },
})

export type RootState = { counter: { value: number } }
