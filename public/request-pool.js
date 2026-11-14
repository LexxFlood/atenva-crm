// Default reads are fresh; selected reference data can opt into a short memory cache.
// Clearing a session or tenant discards both in-flight work and cached values.
export function createRequestPool({ now = Date.now, maxEntries = 32 } = {}) {
  const pending = new Map();
  const cached = new Map();
  let generation = 0;
  let cacheVersion = 0;
  return {
    read(key, execute, { maxAge = 0 } = {}) {
      const hit = cached.get(key);
      if (maxAge > 0 && hit && now() - hit.at < maxAge) {
        cached.delete(key); cached.set(key, hit);
        return Promise.resolve(structuredClone(hit.value));
      }
      cached.delete(key);
      if (pending.has(key)) return pending.get(key).promise;
      const controller = new AbortController();
      const started = generation;
      const cacheStarted = cacheVersion;
      const entry = { controller, promise: null };
      const stale = () => Object.assign(new Error('O ambiente foi alterado.'), { staleRequest: true });
      entry.promise = Promise.resolve().then(() => execute(controller.signal)).then(
        value => {
          if (started !== generation) throw stale();
          if (maxAge > 0 && cacheStarted === cacheVersion && maxEntries > 0) {
            cached.set(key, { at: now(), value: structuredClone(value) });
            while (cached.size > maxEntries) cached.delete(cached.keys().next().value);
          }
          return value;
        },
        error => { if (started !== generation) throw stale(); throw error; }
      ).finally(() => { if (pending.get(key) === entry) pending.delete(key); });
      pending.set(key, entry);
      return entry.promise;
    },
    clearCache(predicate = () => true) {
      cacheVersion += 1;
      for(const key of cached.keys())if(predicate(key))cached.delete(key);
      // A read started before a write must not satisfy a later refresh.
      // Existing callers may finish, but cannot restore the invalidated cache.
      for(const key of pending.keys())if(predicate(key))pending.delete(key);
    },
    invalidate() {
      generation += 1;
      for (const entry of pending.values()) entry.controller.abort();
      this.clearCache();
      pending.clear();
    }
  };
}
