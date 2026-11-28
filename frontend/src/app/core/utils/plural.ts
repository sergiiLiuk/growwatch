/** `{key}One` for exactly one, else `key` (keys follow the `plants.plantCountOne` convention). */
export function pluralKey(key: string, n: number): string {
  return n === 1 ? `${key}One` : key;
}
