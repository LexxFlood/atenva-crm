import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('chat reads revalidate the committed snapshot and stay available during an Oracle upload', { timeout: 5000 }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'atenva-chat-read-'));
  process.env.DATABASE_PATH = join(folder, 'fixture.db');
  for (const name of ['ORACLE_SNAPSHOT_URL', 'ORACLE_SNAPSHOT_KEY', 'SUPABASE_SNAPSHOT_URL']) delete process.env[name];
  const database = await import('../src/db.js');
  const { get, run, closeDatabase, reloadDatabaseFromSnapshot, withChatDatabaseRead } = database;
  const { withSynchronizedDatabase, persistDatabaseSnapshot } = await import('../src/remote-snapshot.js');
  run('CREATE TABLE chat_read_fixture(value TEXT)');
  run('INSERT INTO chat_read_fixture VALUES (?)', ['committed']);
  database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();

  let stored = readFileSync(process.env.DATABASE_PATH);
  let version = '"old"';
  const writes = Promise.withResolvers();
  const release = Promise.withResolvers();
  const reads = [];
  const original = globalThis.fetch;
  process.env.ORACLE_SNAPSHOT_URL = 'http://127.0.0.1/snapshot';
  process.env.ORACLE_SNAPSHOT_KEY = 'fixture-private-key-for-storage-only';
  globalThis.fetch = async (url, options = {}) => {
    const action = new URL(url).searchParams.get('action');
    if (action === 'acquire') return Response.json({ lease: 'fixture-lease' });
    if (action === 'release') return Response.json({ released: true });
    if (options.method === 'PUT') {
      writes.resolve();
      await release.promise;
      stored = Buffer.from(options.body);
      version = '"new"';
      return Response.json({ saved: true }, { headers: { etag: version } });
    }
    reads.push(options.headers['If-None-Match']);
    if (options.headers['If-None-Match'] === version) return new Response(null, { status: 304, headers: { etag: version } });
    return new Response(stored, { headers: { etag: version } });
  };
  const write = withSynchronizedDatabase({ write: true, reload: reloadDatabaseFromSnapshot }, async () => {
    run('UPDATE chat_read_fixture SET value=?', ['committing']);
    await persistDatabaseSnapshot(process.env.DATABASE_PATH, database.db);
  });
  try {
    await writes.promise;
    const value = () => get('SELECT value FROM chat_read_fixture').value;
    const timings = [];
    assert.equal(await withChatDatabaseRead(value, name => timings.push(name)), 'committed');
    assert.deepEqual(timings, ['chat_snapshot_read']);
    assert.equal(await withChatDatabaseRead(value), 'committed');
    assert.equal(reads.at(-1), '"old"');
    await assert.rejects(withChatDatabaseRead(() => run('DELETE FROM chat_read_fixture')), /somente leitura/);
    release.resolve();
    await write;
    assert.equal(await withChatDatabaseRead(value), 'committing');
  } finally {
    release.resolve();
    await write.catch(() => {});
    globalThis.fetch = original;
    closeDatabase();
    rmSync(folder, { recursive: true, force: true });
  }
});
