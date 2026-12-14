import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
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

const flush = async () => { for (let turn = 0; turn < 12; turn++) await Promise.resolve(); };
function fakeClock() {
  let at = 0, next = 0;
  const timers = new Map();
  return {
    now: () => at,
    setTimer(callback, delay) { const id = ++next; timers.set(id, { at: at + delay, callback }); return id; },
    clearTimer: id => timers.delete(id),
    advance(milliseconds) {
      at += milliseconds;
      for (const [id, timer] of [...timers]) if (timer.at <= at) { timers.delete(id); timer.callback(); }
    },
    get timers() { return timers.size; }
  };
}

test('a burst of 100 webhooks has one writer ticket at a time and no success before each durable batch', async () => {
  const lease = Promise.withResolvers(), upload = Promise.withResolvers(), uploading = Promise.withResolvers();
  let writes = 0, saves = 0, active = 0, maximum = 0;
  const staged = [], confirmed = [], durable = new Set();
  const receive = createWhatsAppWebhookBatch({
    maxPending: 120,
    withWrite: async callback => {
      writes++; maximum = Math.max(maximum, ++active);
      try { await lease.promise; await callback(); } finally { active--; }
    },
    stage: process => process(),
    persist: async () => {
      saves++;
      if (saves === 1) { uploading.resolve(); await upload.promise; }
      for (const id of staged) durable.add(id);
    }
  });
  const tasks = Array.from({ length: 100 }, (_, index) => receive(() => {
    staged.push(index + 1); return index + 1;
  }, id => { assert.ok(durable.has(id)); confirmed.push(id); }));
  assert.equal(writes, 1, 'backlog does not enqueue 9 competing writer tickets');
  lease.resolve(); await uploading.promise;
  assert.equal(writes, 1); assert.equal(staged.length, 12); assert.deepEqual(confirmed, []);
  upload.resolve(); await Promise.all(tasks);
  assert.equal(maximum, 1); assert.equal(writes, 9); assert.equal(saves, 9);
  assert.deepEqual(staged, Array.from({ length: 100 }, (_, index) => index + 1));
  assert.deepEqual(confirmed, staged);
});

test('a bounded backlog rejects excess webhooks before processing and frees capacity after a successful batch', async () => {
  const lease = Promise.withResolvers(), processed = [], confirmed = [];
  let writes = 0, saves = 0;
  const receive = createWhatsAppWebhookBatch({
    maxBatch: 2, maxPending: 3,
    withWrite: async callback => { writes++; await lease.promise; await callback(); },
    stage: process => process(), persist: async () => { saves++; }
  });
  const notification = id => receive(() => { processed.push(id); return id; }, id => confirmed.push(id));
  const accepted = [notification(1), notification(2), notification(3)];
  await assert.rejects(notification(4), error => error.code === 'WEBHOOK_QUEUE_FULL' && error.statusCode === 503 && error.retryable);
  assert.equal(writes, 1); assert.deepEqual(processed, []); assert.deepEqual(confirmed, []);
  lease.resolve(); await Promise.all(accepted); await notification(5);
  assert.deepEqual(processed, [1, 2, 3, 5]); assert.deepEqual(confirmed, processed);
  assert.equal(writes, 3); assert.equal(saves, 3);
});

test('expired collecting and queued webhooks never execute or confirm after a late writer admission', async () => {
  const clock = fakeClock(), lease = Promise.withResolvers();
  let writes = 0, saves = 0;
  const processed = [], confirmed = [];
  const receive = createWhatsAppWebhookBatch({
    ...clock, maxBatch: 1, maxWaitMs: 20_000,
    withWrite: async callback => { writes++; await lease.promise; await callback(); },
    stage: process => process(), persist: async () => { saves++; }
  });
  const notification = id => receive(() => { processed.push(id); return id; }, id => confirmed.push(id));
  const results = Promise.allSettled([notification(1), notification(2)]);
  assert.equal(writes, 1); clock.advance(20_001);
  for (const result of await results) { assert.equal(result.status, 'rejected'); assert.equal(result.reason.code, 'WEBHOOK_QUEUE_TIMEOUT'); }
  lease.resolve(); await flush();
  assert.deepEqual(processed, []); assert.deepEqual(confirmed, []); assert.equal(saves, 0); assert.equal(writes, 1);
  await notification(3); assert.deepEqual(processed, [3]); assert.deepEqual(confirmed, [3]); assert.equal(writes, 2); assert.equal(clock.timers, 0);
});

test('an admitted mutation is not timed out during persistence while queued work keeps its own deadline', async () => {
  const clock = fakeClock(), upload = Promise.withResolvers(), uploading = Promise.withResolvers();
  let saves = 0, writes = 0, firstSettled = false;
  const processed = [], confirmed = [];
  const receive = createWhatsAppWebhookBatch({
    ...clock, maxBatch: 1,
    withWrite: async callback => { writes++; await callback(); }, stage: process => process(),
    persist: async () => { if (++saves === 1) { uploading.resolve(); await upload.promise; } }
  });
  const notification = id => receive(() => { processed.push(id); return id; }, id => confirmed.push(id));
  const first = notification(1); first.then(() => { firstSettled = true; }, () => { firstSettled = true; }); await uploading.promise;
  const expired = assert.rejects(notification(2), error => error.code === 'WEBHOOK_QUEUE_TIMEOUT');
  clock.advance(20_001); await expired;
  assert.equal(firstSettled, false); assert.equal(writes, 1); assert.deepEqual(confirmed, []);
  const next = notification(3); upload.resolve(); await Promise.all([first, next]);
  assert.deepEqual(processed, [1, 3]); assert.deepEqual(confirmed, [1, 3]); assert.equal(writes, 2); assert.equal(saves, 2); assert.equal(clock.timers, 0);
});

test('a failed admission rejects its own batch without dropping a later batch or retrying an ambiguous write', async () => {
  const admission = Promise.withResolvers(), processed = [], confirmed = [];
  let writes = 0, saves = 0;
  const receive = createWhatsAppWebhookBatch({
    maxBatch: 2,
    withWrite: async callback => { if (++writes === 1) { await admission.promise; throw Error('writer unavailable'); } await callback(); },
    stage: process => process(), persist: async () => { saves++; }
  });
  const notification = id => receive(() => { processed.push(id); return id; }, id => confirmed.push(id));
  const results = Promise.allSettled([notification(1), notification(2), notification(3)]);
  assert.equal(writes, 1); admission.resolve();
  const completed = await results; assert.deepEqual(completed.map(result => result.status), ['rejected', 'rejected', 'fulfilled']);
  assert.deepEqual(processed, [3]); assert.deepEqual(confirmed, [3]); assert.equal(writes, 2); assert.equal(saves, 1);
});

test('the actual server savepoint staging isolates invalid webhooks while valid peers await one durable save', async () => {
  const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const start = source.indexOf('const receiveWhatsAppWebhook=createWhatsAppWebhookBatch('), end = source.indexOf('\nconst requestHandler', start);
  assert.ok(start >= 0 && end > start, 'exercise the production webhook registration');
  const database = new DatabaseSync(':memory:'); database.exec('CREATE TABLE incoming(id INTEGER PRIMARY KEY, content TEXT)');
  const lease = Promise.withResolvers(), upload = Promise.withResolvers(), uploading = Promise.withResolvers();
  let saves = 0; const confirmed = [], durable = [];
  const receive = new Function('createWhatsAppWebhookBatch', 'withSynchronizedDatabase', 'reloadDatabaseFromSnapshot', 'db', 'persistDatabaseSnapshot', 'databasePath', source.slice(start, end) + ';return receiveWhatsAppWebhook;')(
    createWhatsAppWebhookBatch, async (options, callback) => { await lease.promise; return callback(); }, () => {}, database,
    async () => { saves++; uploading.resolve(); await upload.promise; durable.push(...database.prepare('SELECT id FROM incoming ORDER BY id').all().map(row => row.id)); }, ':memory:'
  );
  const insert = id => { database.prepare('INSERT INTO incoming VALUES(?,?)').run(id, `Fixture ${id}`); return { id }; };
  try {
    const tasks = [receive(() => insert(1), result => { assert.ok(durable.includes(result.id)); confirmed.push(result.id); }), receive(() => { insert(2); throw Error('invalid webhook'); }, () => assert.fail('invalid webhook confirmed')), receive(() => { insert(3); return null; }, () => assert.fail('unaccepted webhook confirmed')), receive(() => insert(4), result => { assert.ok(durable.includes(result.id)); confirmed.push(result.id); })];
    const completed = Promise.allSettled(tasks); lease.resolve(); await uploading.promise;
    assert.deepEqual(database.prepare('SELECT id FROM incoming ORDER BY id').all().map(row => row.id), [1, 4]); assert.deepEqual(confirmed, []);
    upload.resolve(); assert.deepEqual((await completed).map(result => result.status), ['fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
    assert.equal(saves, 1); assert.deepEqual(confirmed, [1, 4]); assert.deepEqual(durable, [1, 4]);
  } finally { upload.resolve(); lease.resolve(); database.close(); }
});

test('snapshot contention retries admission once and only acknowledges after saving', async () => {
  const clock = fakeClock();
  const saved = Promise.withResolvers(), startedSaving = Promise.withResolvers();
  const staged = [], confirmed = [], budgets = [];
  let attempts = 0;
  const receive = createWhatsAppWebhookBatch({
    ...clock, maxWaitMs: 45_000,
    withWrite: async (callback, options) => {
      budgets.push(options?.leaseWaitMs);
      if (++attempts === 1) {
        await Promise.resolve();
        clock.advance(20_000);
        throw Object.assign(new Error('writer busy'), {code: 'SNAPSHOT_BUSY'});
      }
      await callback();
    },
    stage: process => process(),
    persist: async () => { startedSaving.resolve(); await saved.promise; }
  });
  const notification = id => receive(() => { staged.push(id); return id; }, id => confirmed.push(id));
  const accepted = [notification(1), notification(2)];
  await startedSaving.promise;
  assert.equal(attempts, 2);
  assert.deepEqual(budgets, [45_000, 25_000], 're-admission spends the remaining original deadline');
  assert.deepEqual(staged, [1, 2]);
  assert.deepEqual(confirmed, []);
  saved.resolve();
  await Promise.all(accepted);
  assert.deepEqual(confirmed, [1, 2]);
});

test('a queued batch passes only its remaining admission budget after the prior durable write', async () => {
  const clock = fakeClock(), upload = Promise.withResolvers(), uploading = Promise.withResolvers();
  const budgets = [], staged = [], confirmed = [];
  let saves = 0;
  const receive = createWhatsAppWebhookBatch({
    ...clock, maxBatch: 1, maxWaitMs: 45_000,
    withWrite: async (callback, options) => { budgets.push(options?.leaseWaitMs); await callback(); },
    stage: process => process(),
    persist: async () => { if (++saves === 1) { uploading.resolve(); await upload.promise; } }
  });
  const notification = id => receive(() => { staged.push(id); return id; }, id => confirmed.push(id));
  const first = notification(1); await uploading.promise;
  clock.advance(7_000); const second = notification(2);
  clock.advance(13_000); upload.resolve();
  await Promise.all([first, second]);
  assert.deepEqual(budgets, [45_000, 32_000]);
  assert.deepEqual(staged, [1, 2]); assert.deepEqual(confirmed, staged); assert.equal(clock.timers, 0);
});

test('an expired earlier arrival cannot shorten a later joined webhook admission or reset its deadline', async () => {
  const clock = fakeClock(), admission = Promise.withResolvers(), upload = Promise.withResolvers(), uploading = Promise.withResolvers();
  const budgets = [], staged = [], confirmed = [];
  let attempts = 0, saves = 0, laterSettled = false;
  const receive = createWhatsAppWebhookBatch({
    ...clock, maxWaitMs: 45_000,
    withWrite: async (callback, options) => {
      budgets.push(options?.leaseWaitMs);
      if (++attempts === 1) { await admission.promise; throw Object.assign(Error('writer busy'), {code: 'SNAPSHOT_BUSY'}); }
      await callback();
    },
    stage: process => process(), persist: async () => { saves++; uploading.resolve(); await upload.promise; }
  });
  const notification = id => receive(() => { staged.push(id); return id; }, id => confirmed.push(id));
  const first = Promise.allSettled([notification(1)]);
  clock.advance(10_000);
  const later = notification(2); later.then(() => { laterSettled = true; }, () => { laterSettled = true; });
  clock.advance(35_000);
  assert.equal((await first)[0].reason.code, 'WEBHOOK_QUEUE_TIMEOUT');
  assert.equal(laterSettled, false);
  admission.resolve(); await uploading.promise;
  assert.deepEqual(budgets, [45_000, 10_000]);
  assert.deepEqual(staged, [2]); assert.deepEqual(confirmed, []); assert.equal(saves, 1);
  // After admission only durable persistence may settle the remaining request.
  clock.advance(20_000); await flush(); assert.equal(laterSettled, false);
  upload.resolve(); await later;
  assert.deepEqual(confirmed, [2]); assert.equal(clock.timers, 0);
});

test('re-admission keeps the later arrival original timeout and never processes it after expiry', async () => {
  const clock = fakeClock(), firstAdmission = Promise.withResolvers(), secondAdmission = Promise.withResolvers();
  const retrying = Promise.withResolvers(), budgets = [], staged = [], confirmed = [];
  let attempts = 0, saves = 0;
  const receive = createWhatsAppWebhookBatch({
    ...clock, maxWaitMs: 45_000,
    withWrite: async (callback, options) => {
      budgets.push(options?.leaseWaitMs);
      if (++attempts === 1) { await firstAdmission.promise; throw Object.assign(Error('writer busy'), {code: 'SNAPSHOT_BUSY'}); }
      retrying.resolve(); await secondAdmission.promise; await callback();
    },
    stage: process => process(), persist: async () => { saves++; }
  });
  const notification = id => receive(() => { staged.push(id); return id; }, id => confirmed.push(id));
  const first = Promise.allSettled([notification(1)]);
  clock.advance(10_000); const later = Promise.allSettled([notification(2)]);
  clock.advance(35_000); await first;
  firstAdmission.resolve(); await retrying.promise;
  assert.deepEqual(budgets, [45_000, 10_000]);
  clock.advance(10_000);
  assert.equal((await later)[0].reason.code, 'WEBHOOK_QUEUE_TIMEOUT');
  secondAdmission.resolve(); await flush();
  assert.deepEqual(staged, []); assert.deepEqual(confirmed, []); assert.equal(saves, 0);
  assert.equal(attempts, 2); assert.equal(clock.timers, 0);
});

test('snapshot-busy after admission cannot restart a mutation', async () => {
  let attempts = 0, staged = 0;
  const receive = createWhatsAppWebhookBatch({
    withWrite: async callback => { attempts++; await callback(); },
    stage: process => process(),
    persist: async () => { throw Object.assign(new Error('write result unknown'), {code: 'SNAPSHOT_BUSY'}); }
  });
  await assert.rejects(receive(() => ++staged, () => assert.fail('uncommitted webhook confirmed')), /write result unknown/);
  assert.equal(attempts, 1);
  assert.equal(staged, 1);
});

test('persistent contention gives up after the second admission attempt', async () => {
  let attempts = 0;
  const receive = createWhatsAppWebhookBatch({
    withWrite: async () => { attempts++; throw Object.assign(new Error('writer busy'), {code: 'SNAPSHOT_BUSY'}); },
    stage: process => process(),
    persist: () => assert.fail('no lease available')
  });
  await assert.rejects(receive(() => assert.fail('no lease available'), () => assert.fail('uncommitted webhook confirmed')), /writer busy/);
  assert.equal(attempts, 2);
});
