// Share reads only while they are in flight. Never cache tenant data between sessions.
export function createRequestPool() {
  const pending = new Map();
  let generation = 0;
  return {
    read(key, execute) {
      if (pending.has(key)) return pending.get(key).promise;
      const controller = new AbortController();
      const started = generation;
      const entry = { controller, promise: null };
      const stale = () => Object.assign(new Error('O ambiente foi alterado.'), { staleRequest: true });
      entry.promise = Promise.resolve().then(() => execute(controller.signal)).then(
        value => { if (started !== generation) throw stale(); return value; },
        error => { if (started !== generation) throw stale(); throw error; }
      ).finally(() => { if (pending.get(key) === entry) pending.delete(key); });
      pending.set(key, entry);
      return entry.promise;
    },
    invalidate() {
      generation += 1;
      for (const entry of pending.values()) entry.controller.abort();
      pending.clear();
    }
  };
}
