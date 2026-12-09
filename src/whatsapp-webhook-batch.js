// A batch only stays open while it waits for the writer. Keep just one writer
// ticket in flight: a burst must not start multiple admission clocks behind
// the same snapshot upload. Nothing is acknowledged before durable persistence.
export function createWhatsAppWebhookBatch({ withWrite, stage, persist, maxBatch = 12, maxPending = 48, maxWaitMs = 20_000, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout }) {
  if (!Number.isSafeInteger(maxBatch) || maxBatch < 1 || !Number.isSafeInteger(maxPending) || maxPending < 1 || !Number.isSafeInteger(maxWaitMs) || maxWaitMs < 1) throw new TypeError('Limites de recebimento de webhook inválidos.');
  let collecting = null, running = false, pending = 0;
  const waiting = [];
  const unavailable = code => Object.assign(new Error('Recebimento de mensagens ocupado. Tente novamente.'), { code, statusCode:503, retryable:true, phase:'webhook_queue' });
  function settle(job, error) {
    if (job.settled) return;
    job.settled = true;
    clearTimer(job.timer);
    pending--;
    if (error) job.reject(error); else job.resolve();
  }
  function expired(job, at = now()) {
    if (!job.settled && job.deadline <= at) settle(job, unavailable('WEBHOOK_QUEUE_TIMEOUT'));
    return job.settled;
  }
  function startNext() {
    if (running) return;
    const batch = [];
    while (waiting.length && batch.length < maxBatch) {
      const job = waiting.shift();
      if (!expired(job)) batch.push(job);
    }
    if (!batch.length) return;
    collecting = batch;
    running = true;
    void commit(batch);
  }

  async function writeBatch(batch, markAdmitted) {
    const admissionAt = now();
    for (let index = batch.length - 1; index >= 0; index--) {
      if (expired(batch[index], admissionAt)) batch.splice(index, 1);
    }
    if (!batch.length) {
      if (collecting === batch) collecting = null;
      return;
    }
    // Each arrival retains its own deadline. An older expired notification
    // must not consume the remaining admission budget of a later peer.
    const leaseWaitMs = Math.max(...batch.map(job => job.deadline)) - admissionAt;
    await withWrite(async () => {
      markAdmitted();
      if (collecting === batch) collecting = null;
      // Only work waiting for the write lease can expire.
      const admitted = batch.filter(job => !expired(job));
      for (const job of admitted) clearTimer(job.timer);
      const accepted = [];
      for (const [index, job] of admitted.entries()) {
        try {
          const result = await stage(job.process, index);
          if (result) accepted.push({ job, result });
        } catch (error) {
          settle(job, error);
        }
      }
      if (!accepted.length) return;
      await persist();
      for (const { job, result } of accepted) {
        try { job.confirm(result); }
        catch (error) { settle(job, error); }
      }
    }, {leaseWaitMs});
  }

  async function commit(batch) {
    let admitted = false;
    const markAdmitted = () => { admitted = true; };
    try {
      try {
        await writeBatch(batch, markAdmitted);
      } catch (error) {
        // A busy admission never ran the transaction. Give the same batch a
        // second opportunity, keeping each request's original deadline.
        if (admitted || error?.code !== 'SNAPSHOT_BUSY' || !batch.filter(job => !expired(job)).length) throw error;
        await writeBatch(batch, markAdmitted);
      }
      for (const job of batch) settle(job);
    } catch (error) {
      for (const job of batch) settle(job, error);
    } finally {
      if (collecting === batch) collecting = null;
      running = false;
      startNext();
    }
  }

  return function receive(process, confirm) {
    if (pending >= maxPending) return Promise.reject(unavailable('WEBHOOK_QUEUE_FULL'));
    const completion = Promise.withResolvers();
    const job = { process, confirm, ...completion, settled:false, deadline:now()+maxWaitMs, timer:null };
    pending++;
    job.timer = setTimer(() => {
      settle(job, unavailable('WEBHOOK_QUEUE_TIMEOUT'));
      const index = waiting.indexOf(job);
      if (index !== -1) waiting.splice(index, 1);
    }, maxWaitMs);
    job.timer?.unref?.();
    if (collecting && collecting.length < maxBatch) {
      collecting.push(job);
    } else {
      waiting.push(job);
    }
    startNext();
    return completion.promise;
  };
}
