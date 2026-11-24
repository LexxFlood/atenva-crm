import assert from 'node:assert/strict';
import test from 'node:test';
import { createWhatsAppWebhookBatch } from '../src/whatsapp-webhook-batch.js';

test('queued notifications share a durable save and confirm success after it', async () => {
  const lease = Promise.withResolvers(), upload = Promise.withResolvers(), uploading = Promise.withResolvers();
  let writes = 0, saves = 0;
  const confirmed = [], processed = [];
  const receive = createWhatsAppWebhookBatch({
    withWrite: async callback => { writes++; await lease.promise; await callback(); },
    stage: process => process(),
    persist: async () => { saves++; uploading.resolve(); await upload.promise; }
  });
  const notification = id => receive(() => { processed.push(id); return id; }, id => confirmed.push(id));
  const tasks = [notification(1), notification(2), receive(() => undefined, () => assert.fail('invalid webhook confirmed')), notification(3)];
  lease.resolve();
  await uploading.promise;
  assert.deepEqual(processed, [1, 2, 3]);
  assert.deepEqual(confirmed, []);
  upload.resolve();
  await Promise.all(tasks);
  assert.deepEqual(confirmed, [1, 2, 3]);
  assert.equal(writes, 1);
  assert.equal(saves, 1);
});

test('a persist failure cannot confirm a notification and the next batch recovers', async () => {
  let fail = true;
  const receive = createWhatsAppWebhookBatch({
    withWrite: async callback => callback(),
    stage: async callback => callback(),
    persist: async () => { if (fail) throw new Error('snapshot unavailable'); }
  });
  await assert.rejects(receive(() => ({ okay: true }), () => assert.fail('uncommitted webhook confirmed')), /snapshot unavailable/);
  fail = false;
  let confirmed = false;
  await receive(() => ({ okay: true }), () => { confirmed = true; });
  assert.equal(confirmed, true);
});
