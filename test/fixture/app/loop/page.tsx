import { redirect } from 'synjs'

export async function load() {
  redirect('/loop')
}

export default function Loop() {
  return null
}
