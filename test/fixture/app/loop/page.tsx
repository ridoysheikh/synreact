import { redirect } from 'synreact'

export async function load() {
  redirect('/loop')
}

export default function Loop() {
  return null
}
