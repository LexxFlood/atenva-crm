import assert from 'node:assert/strict';
import test from 'node:test';
import { createAcceptedMessageWrites } from '../src/accepted-message-writes.js';

test('accepted sends waiting for the database share one durable commit in arrival order', async () => {
  const lease = Promise.withResolvers();
  const commit = Promise.withResolvers();
  const committing = Promise.withResolvers();
  const ids = [];
  let writes = 0, commits = 0, acknowledged = false;
  const record = createAcceptedMessageWrites({
    withWrite: async callback => { writes++; await lease.promise; return callback(); },
    finish: input => { ids.push(input.id); return input.id; },
    persist: async () => { commits++; committing.resolve(); await commit.promise; }
  });
  const first = record({ id: 1 }, {}).then(value => { acknowledged = true; return value; });
  const second = record({ id: 2 }, {});
  lease.resolve();
  await committing.promise;
  assert.deepEqual(ids, [1, 2]);
  assert.equal(acknowledged, false);
  commit.resolve();
  assert.deepEqual(await Promise.all([first, second]), [1, 2]);
  assert.equal(writes, 1);
  assert.equal(commits, 1);
});

test('a failed snapshot acknowledges none of the staged messages and a later batch can recover', async () => {
  const lease = Promise.withResolvers();
  let fail = true;
  const record = createAcceptedMessageWrites({
    withWrite: async callback => { await lease.promise; return callback(); },
    finish: input => input.id,
    persist: async () => { if (fail) throw new Error('Storage failed'); }
  });
  const first = assert.rejects(record({ id: 1 }, {}), /Storage failed/);
  const second = assert.rejects(record({ id: 2 }, {}), /Storage failed/);
  lease.resolve();
  await Promise.all([first, second]);
  fail = false;
  assert.equal(await record({ id: 3 }, {}), 3);
});
