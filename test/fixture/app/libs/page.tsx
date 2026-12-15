import * as Tabs from '@radix-ui/react-tabs'
import { useQuery } from '@tanstack/react-query'
import { useDispatch, useSelector } from 'react-redux'
import { create } from 'zustand'
import { counter, type RootState } from './counter'

const useBears = create<{ bears: number; add(): void }>((set) => ({
  bears: 0,
  add: () => set((state) => ({ bears: state.bears + 1 })),
}))

export default function Libs() {
  const { bears, add } = useBears()
  const count = useSelector((state: RootState) => state.counter.value)
  const dispatch = useDispatch()
  const { data } = useQuery({ queryKey: ['hello'], queryFn: async () => 'from query', initialData: 'initial query' })
  return (
    <>
      <p id="libs-bears">Bears {bears}</p>
      <button id="libs-bear" onClick={add}>Add bear</button>
      <p id="libs-count">Count {count}</p>
      <button id="libs-inc" onClick={() => dispatch(counter.actions.increment())}>Add one</button>
      <p id="libs-query">{data}</p>
      <Tabs.Root defaultValue="one">
        <Tabs.List>
          <Tabs.Trigger id="t1" value="one">One</Tabs.Trigger>
          <Tabs.Trigger id="t2" value="two">Two</Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="one">First tab</Tabs.Content>
        <Tabs.Content value="two">Second tab</Tabs.Content>
      </Tabs.Root>
    </>
  )
}
