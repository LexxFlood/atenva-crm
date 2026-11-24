// A batch only stays open while it waits for the writer. The first webhook
// never waits on a timer, and the batch confirms success only after persistence.
export function createWhatsAppWebhookBatch({ withWrite, stage, persist, maxBatch = 12 }) {
  let collecting = null;

  async function commit(batch) {
    try {
      await withWrite(async () => {
        if (collecting === batch) collecting = null;
        const accepted = [];
        for (const [index, job] of batch.entries()) {
          try {
            const result = await stage(job.process, index);
            if (result) accepted.push({ job, result });
          } catch (error) {
            job.reject(error);
          }
        }
        if (!accepted.length) return;
        await persist();
        for (const { job, result } of accepted) {
          try { job.confirm(result); }
          catch (error) { job.reject(error); }
        }
      });
      for (const job of batch) job.resolve();
    } catch (error) {
      if (collecting === batch) collecting = null;
      for (const job of batch) job.reject(error);
    }
  }

  return function receive(process, confirm) {
    const completion = Promise.withResolvers();
    const job = { process, confirm, ...completion };
    if (collecting && collecting.length < maxBatch) {
      collecting.push(job);
    } else {
      const batch = [job];
      collecting = batch;
      void commit(batch);
    }
    return completion.promise;
  };
}
