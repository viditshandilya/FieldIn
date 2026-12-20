import { isTest } from '../config/env.js';

// Tiny in-process TTL cache with "single flight": if 500 requests ask for the same
// expensive thing at once, the database is hit ONCE and everyone shares the answer.
interface Entry<T> { at: number; value?: T; inflight?: Promise<T> }

export function ttlCache<T>(ttlMs: number, maxKeys = 500) {
  const store = new Map<string, Entry<T>>();
  return async function get(key: string, load: () => Promise<T>): Promise<T> {
    if (isTest) return load(); // tests always see fresh data
    const now = Date.now();
    const hit = store.get(key);
    if (hit?.value !== undefined && now - hit.at < ttlMs) return hit.value;
    if (hit?.inflight) return hit.inflight;
    const inflight = load().then((value) => {
      store.set(key, { at: Date.now(), value });
      return value;
    }).catch((e) => { store.delete(key); throw e; });
    // Serve slightly stale data while refreshing, so users never wait on a recompute.
    if (hit?.value !== undefined) {
      store.set(key, { ...hit, inflight });
      inflight.catch(() => {});
      return hit.value;
    }
    store.set(key, { at: now, inflight });
    if (store.size > maxKeys) { // simple eviction: drop the oldest entry
      const oldest = store.keys().next().value; if (oldest !== undefined && oldest !== key) store.delete(oldest);
    }
    return inflight;
  };
}
