// Sets `key` as the newest, and drops the oldest beyond `limit`.
export function keepRecent<K, V>(map: Map<K, V>, key: K, value: V, limit: number) {
  map.delete(key)
  map.set(key, value)
  if (map.size > limit) map.delete(map.keys().next().value!)
}
