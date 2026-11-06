import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequestPool } from '../public/request-pool.js';

test('concurrent reads share work, but later reads get fresh data', async () => {
  const pool = createRequestPool();
  let calls = 0;
  let finish;
  const first = pool.read('tenant:contacts', () => { calls++; return new Promise(resolve => { finish = resolve; }); });
  const second = pool.read('tenant:contacts', () => { calls++; });
  assert.equal(first, second);
  await Promise.resolve();
  finish({ count: 1 });
  assert.deepEqual(await second, { count: 1 });
  assert.equal(calls, 1);
  assert.equal(await pool.read('tenant:contacts', () => ++calls), 2);
});

test('switching companies discards late responses even when the transport ignores abort', async () => {
  const pool = createRequestPool();
  let finish;
  let signal;
  const old = pool.read('contacts', input => { signal = input; return new Promise(resolve => { finish = resolve; }); });
  await Promise.resolve();
  pool.invalidate();
  assert.equal(signal.aborted, true);
  const fresh = pool.read('contacts', () => 'new company');
  finish('old company');
  await assert.rejects(old, error => error.staleRequest === true);
  assert.equal(await fresh, 'new company');
});

test('a failed read can be retried and different tenants do not share responses', async () => {
  const pool = createRequestPool();
  await assert.rejects(pool.read('a:contacts', () => { throw new Error('offline'); }), /offline/);
  assert.deepEqual(await Promise.all([
    pool.read('a:contacts', () => 'a'), pool.read('b:contacts', () => 'b')
  ]), ['a', 'b']);
});
