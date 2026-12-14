import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';

const source = transformSync(readFileSync(new URL('../supabase/functions/database-snapshot-delta/index.ts', import.meta.url), 'utf8'), {
  loader: 'ts', format: 'esm', target: 'es2022'
}).code;
const company = 'snapshot-test-012345abcdef';
const key = 'synthetic-owner-key-with-32-characters-only';
const owner = '01234567-89ab-4cde-8fab-0123456789ab';
const otherOwner = '98765432-10ab-4cde-8fab-0123456789ab';

function edge(fetch, logs = []) {
  let handler;
  runInNewContext(source, {
    URL, Request, Response, Headers, TextEncoder, TextDecoder, ReadableStream, AbortController, performance, setTimeout, clearTimeout,
    crypto: webcrypto, fetch, console: { error: (...args) => logs.push(args) },
    Deno: {
      env: { get: name => ({ SUPABASE_URL: 'https://project.invalid', SUPABASE_SERVICE_ROLE_KEY: 'private-service-role-key' })[name] },
      serve: callback => { handler = callback; }
    }
  });
  return handler;
}

function acquire(body, headers = {}) {
  return new Request(`https://edge.invalid?company=${company}&action=acquire`, {
    method: 'POST', headers: { 'x-atenva-sync-key': key, ...headers },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) })
  });
}

test('Edge acquire forwards the validated owner in the authenticated scoped RPC and negotiates replay safety', async () => {
  const expected = { lease: owner, version: 42, lease_until: '2026-11-27T22:00:00Z', head: { version: 42 } };
  const calls = [], handler = edge(async (url, options) => {
    calls.push(url);
    assert.equal(url, 'https://project.invalid/rest/v1/rpc/atenva_snapshot_delta_authorized');
    assert.deepEqual(JSON.parse(options.body), {
      p_company: company, p_action: 'acquire', p_lease: owner,
      p_secret_hash: createHash('sha256').update(key).digest('hex')
    });
    return Response.json(expected);
  });
  const response = await handler(acquire({ owner, company: 'foreign-company' }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-atenva-snapshot-lease-owner'), 'v1');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), expected);
  assert.equal(calls.length, 1);
});

test('Edge acquire rejects malformed owners and bounded invalid JSON before any upstream request', async () => {
  let calls = 0;
  const handler = edge(async () => { calls++; throw new Error('must not fetch'); });
  for (const body of [{ owner: null }, { owner: 42 }, { owner: [] }, { owner: 'invalid' }, { owner: 'a'.repeat(36) }, [], null, '{', ' '.repeat(1025)]) {
    const response = await handler(acquire(body));
    assert.equal(response.status, 400, `invalid acquire body: ${JSON.stringify(body).slice(0, 80)}`);
    assert.equal(response.headers.has('x-atenva-snapshot-lease-owner'), false);
  }
  assert.equal(calls, 0);
});

test('Edge acquire normalizes UUID case while never treating a lease header as a replay owner', async () => {
  const observed = [], handler = edge(async (_url, options) => {
    observed.push(JSON.parse(options.body).p_lease);
    return Response.json({ lease: owner });
  });
  const normalized = await handler(acquire({ owner: owner.toUpperCase() }));
  assert.equal(normalized.headers.get('x-atenva-snapshot-lease-owner'), 'v1');
  const legacy = await handler(acquire({}, { 'x-atenva-snapshot-lease': owner }));
  assert.equal(legacy.headers.has('x-atenva-snapshot-lease-owner'), false);
  assert.deepEqual(observed, [owner, null]);
});

test('Edge acquire keeps empty-body legacy clients compatible without promising idempotent replay', async () => {
  let calls = 0;
  const handler = edge(async (_url, options) => {
    calls++;
    assert.equal(JSON.parse(options.body).p_lease, null);
    return Response.json({ lease: otherOwner, version: 1 });
  });
  for (const body of [undefined, '', '   ', {}]) {
    const response = await handler(acquire(body));
    assert.equal(response.status, 200);
    assert.equal(response.headers.has('x-atenva-snapshot-lease-owner'), false);
  }
  assert.equal(calls, 4);
});

test('Edge acquire does not advertise owner replay with old SQL or a rejected active lease', async () => {
  for (const data of [{ lease: otherOwner, version: 3 }, { status: 423 }, { status: 403 }]) {
    const handler = edge(async () => Response.json(data));
    const response = await handler(acquire({ owner }));
    assert.equal(response.status, data.status || 200);
    assert.equal(response.headers.has('x-atenva-snapshot-lease-owner'), false);
  }
});

test('Edge acquire errors expose neither owner nor credential and never negotiate a failed response', async () => {
  const logs = [], handler = edge(async () => Response.json({
    code: '57014', message: `${owner} ${key}`, details: 'private-service-role-key'
  }, { status: 500 }), logs);
  const response = await handler(acquire({ owner }));
  assert.equal(response.status, 503);
  assert.equal(response.headers.has('x-atenva-snapshot-lease-owner'), false);
  const output = JSON.stringify(logs) + await response.text();
  for (const secret of [owner, key, company, 'private-service-role-key']) assert.equal(output.includes(secret), false);
  assert.equal(logs.length, 1);
  assert.equal(JSON.parse(logs[0][1]).action, 'acquire');
});
