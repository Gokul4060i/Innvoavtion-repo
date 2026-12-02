/**
 * Tiny in-process TTL cache for hot, public, read-only responses (catalogue listing, product pages)
 * and expensive admin aggregates (dashboard). Entries are grouped by namespace so writes can drop a
 * whole group at once, e.g. any stock or product change calls invalidate('catalog').
 *
 * Per-instance only: with several API instances each keeps its own copy, which is fine for short TTLs.
 */
const store = new Map();
const MAX = 1000;

export function cached(namespace, key, ttlMs, compute) {
  const k = `${namespace}:${key}`;
  const hit = store.get(k);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = Promise.resolve().then(compute);
  store.set(k, { value, expires: Date.now() + ttlMs });
  value.catch(() => store.delete(k)); // never cache failures
  if (store.size > MAX) store.delete(store.keys().next().value);
  return value;
}

export function invalidate(namespace) {
  for (const k of store.keys()) if (k.startsWith(`${namespace}:`)) store.delete(k);
}
