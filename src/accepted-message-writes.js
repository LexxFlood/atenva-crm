// Collect accepted sends while the writer waits for a database reservation.
export function createAcceptedMessageWrites({ withWrite, finish, persist, maxBatch = 16 }) {
  let collecting = null;

  function commit(batch) {
    return withWrite(async () => {
      if (collecting === batch) collecting = null;
      const ready = [];
      for (const job of batch) {
        try {
          ready.push({ job, payload: finish(job.input, job.sent) });
        } catch (error) {
          job.reject(error);
        }
      }
      if (!ready.length) return;
      const started = performance.now();
      try {
        await persist();
      } finally {
        for (const { job } of ready) job.timing('message_commit', performance.now() - started);
      }
      for (const { job, payload } of ready) job.resolve(payload);
    }, (name, duration) => {
      for (const job of batch) job.timing(name, duration);
    }).catch(error => {
      if (collecting === batch) collecting = null;
      for (const job of batch) job.reject(error);
    });
  }

  return function record(input, sent, timing = () => {}) {
    const completion = Promise.withResolvers();
    if (collecting && collecting.length < maxBatch) {
      collecting.push({ input, sent, timing, ...completion });
    } else {
      const batch = [{ input, sent, timing, ...completion }];
      collecting = batch;
      void commit(batch);
    }
    return completion.promise;
  };
}
