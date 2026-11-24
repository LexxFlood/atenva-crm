import assert from 'node:assert/strict';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';

const directory = mkdtempSync(join(tmpdir(), 'atenva-wa-media-'));
process.env.DATABASE_PATH = join(directory, 'fixture.db');
process.env.INTEGRATION_ENCRYPTION_KEY = 'whatsapp-media-test-key';
for (const name of ['ORACLE_SNAPSHOT_URL', 'ORACLE_SNAPSHOT_KEY', 'SUPABASE_SNAPSHOT_URL']) {
  delete process.env[name];
}
const { closeDatabase, run } = await import('../src/db.js');
const { prepareMetaMedia, prepareMetaMediaStream } = await import('../src/whatsapp.js');
after(() => {
  closeDatabase();
  rmSync(directory, { recursive: true, force: true });
});

function connect(companyId, token, ...phoneIds) {
  const secret = createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secret, iv);
  const numbers = phoneIds.map(phoneNumberId => ({ phoneNumberId, accessToken: token }));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify({ numbers })), cipher.final()]);
  const value = ['v1', ...[iv, cipher.getAuthTag(), encrypted].map(bytes => bytes.toString('base64url'))].join('.');
  run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [
    `integration:meta-whatsapp:${companyId}`, value
  ]);
}
connect(1, 'test-a', '100', '101');
connect(2, 'test-b', '200');

const location = path => Response.json({
  url: `https://lookaside.fbsbx.com/${path}`, mime_type: 'audio/ogg', file_size: 4
});
const audio = () => new Response(Uint8Array.of(1, 2, 3, 4));

test('streaming and buffered WhatsApp downloads share one metadata lookup and keep independent responses', async context => {
  let lookups = 0;
  const ranges = [];
  context.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    if (url.hostname === 'graph.facebook.com') {
      lookups++;
      assert.equal(url.searchParams.get('phone_number_id'), '100');
      return location('shared');
    }
    ranges.push(options.headers.Range);
    return audio();
  });
  const download = prepareMetaMedia('10', 1, '100');
  const stream = prepareMetaMediaStream('10', 1, '100');
  const [file, partial] = await Promise.all([download(), stream({ range: 'bytes=0-1' })]);
  assert.deepEqual(file, { base64: 'AQIDBA==', mimeType: 'audio/ogg', fileSize: 4 });
  assert.equal((await partial.arrayBuffer()).byteLength, 4);
  assert.deepEqual(await download(), file);
  assert.equal(lookups, 1);
  assert.deepEqual(ranges.sort(), ['bytes=0-1', undefined, undefined]);
});

test('concurrent stale URL responses share one refresh', { timeout: 2_000 }, async context => {
  let lookups = 0;
  let expiredRequests = 0;
  const bothExpired = Promise.withResolvers();
  context.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input);
    if (url.hostname === 'graph.facebook.com') return location(++lookups === 1 ? 'expired' : 'fresh');
    if (url.pathname === '/expired') {
      if (++expiredRequests === 2) bothExpired.resolve();
      await bothExpired.promise;
      return new Response('expired', { status: 404 });
    }
    return audio();
  });
  const [file, stream] = await Promise.all([
    prepareMetaMedia('11', 1, '100')(),
    prepareMetaMediaStream('11', 1, '100')()
  ]);
  assert.equal(file.fileSize, 4);
  assert.equal((await stream.arrayBuffer()).byteLength, 4);
  assert.equal(expiredRequests, 2);
  assert.equal(lookups, 2);
});

test('a lookup never crosses company, number or token boundaries', async context => {
  const lookups = [];
  context.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    if (url.hostname !== 'graph.facebook.com') return audio();
    lookups.push([url.searchParams.get('phone_number_id'), options.headers.Authorization]);
    return location('isolated');
  });
  assert.throws(() => prepareMetaMedia('12', 2, '100'), { statusCode: 404 });
  for (const [companyId, phoneId] of [[1, '100'], [1, '101'], [2, '200']]) {
    await prepareMetaMedia('12', companyId, phoneId)();
  }
  connect(1, 'test-new', '100', '101');
  await prepareMetaMedia('12', 1, '100')();
  assert.deepEqual(lookups, [
    ['100', 'Bearer test-a'], ['101', 'Bearer test-a'],
    ['200', 'Bearer test-b'], ['100', 'Bearer test-new']
  ]);
});

test('a failed lookup is retryable and a stricter caller can reuse metadata without opening the file', async context => {
  let lookups = 0;
  let downloads = 0;
  context.mock.method(globalThis, 'fetch', async input => {
    if (new URL(input).hostname === 'graph.facebook.com') {
      return ++lookups === 1 ? new Response(null, { status: 503 }) : location('found');
    }
    downloads++;
    return audio();
  });
  await assert.rejects(prepareMetaMedia('13', 1, '100')(), { statusCode: 502 });
  const stream = await prepareMetaMediaStream('13', 1, '100')();
  await stream.arrayBuffer();
  await assert.rejects(prepareMetaMedia('13', 1, '100', { maxBytes: 2 })(), { statusCode: 413 });
  assert.equal(lookups, 2);
  assert.equal(downloads, 1);
});
