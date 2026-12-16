import { createStore } from 'synreact'

// On a server the state belongs to the request, and the page hands it to the browser.
// `persist` keeps it between visits: in a cookie, so that the server knows it too.
const basket = createStore('basket', { items: [] as string[] }, { persist: 'cookie' })

export default function Basket() {
  const { items } = basket.use()
  return (
    <>
      <p>{items.length} in the basket</p>
      <button onClick={() => basket.set((current) => ({ items: [...current.items, 'tea'] }))}>Add tea</button>
    </>
  )
}
