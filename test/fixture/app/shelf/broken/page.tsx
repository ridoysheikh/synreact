export const load = async () => {
  await new Promise((done) => setTimeout(done, 100))
  throw new Error('SHELF_BROKEN')
}

export default function Broken() {
  return <h1>never shown</h1>
}
