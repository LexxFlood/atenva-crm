import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { inspectMigratedDatabase, validateVpsEnvironment } from '../deploy/vps/preflight.mjs';
import { createDatabaseBackup } from '../deploy/vps/backup.mjs';
import { runCronTask } from '../deploy/vps/cron.mjs';

function environment() {
  return { APP_STORAGE_MODE: 'local', NODE_ENV: 'production', SESSION_SECRET: 'preserved-test-secret', ADMIN_EMAIL: 'admin@example.test', ADMIN_PASSWORD_B64: 'c3ludGhldGlj', HOST: '127.0.0.1', TRUST_PROXY: 'true', PORT: '3210', DATABASE_PATH: '/var/lib/atenva/production.sqlite', PUBLIC_URL: 'https://atenva.example.test' };
}

function fixture(path) {
  const database = new DatabaseSync(path);
  database.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE company_profiles (id INTEGER PRIMARY KEY, slug TEXT);
    CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, password_hash TEXT);
    CREATE TABLE user_company_memberships (company_id INTEGER REFERENCES company_profiles(id), user_id INTEGER REFERENCES users(id));
    CREATE TABLE sessions (id INTEGER PRIMARY KEY);
    CREATE TABLE contacts (id INTEGER PRIMARY KEY, company_id INTEGER REFERENCES company_profiles(id), name TEXT);
    CREATE TABLE conversations (id INTEGER PRIMARY KEY, company_id INTEGER REFERENCES company_profiles(id));
    CREATE TABLE messages (id INTEGER PRIMARY KEY, conversation_id INTEGER REFERENCES conversations(id), body TEXT);
    INSERT INTO company_profiles VALUES (1,'one'),(2,'two');
    INSERT INTO users VALUES (1,'admin@example.test','synthetic-existing-hash');
    INSERT INTO user_company_memberships VALUES (1,1),(2,1);
    INSERT INTO contacts VALUES (1,1,'First tenant'),(2,2,'Second tenant');
    INSERT INTO conversations VALUES (1,1),(2,2);
    INSERT INTO messages VALUES (1,1,'Committed WAL message'),(2,2,'Other tenant message');`);
  return database;
}

test('VPS environment requires persistent storage, existing session configuration and a loopback HTTPS proxy', () => {
  const env = environment();
  assert.deepEqual(validateVpsEnvironment(env), { databasePath: env.DATABASE_PATH, port: 3210, publicUrl: env.PUBLIC_URL });
  for (const changed of [{ SESSION_SECRET: '' }, { APP_STORAGE_MODE: '' }, { NODE_ENV: 'development' }, { HOST: '0.0.0.0' }, { TRUST_PROXY: 'false' }, { RESET_ADMIN_PASSWORD: 'true' }, { DATABASE_PATH: '/var/tmp/lost-on-reboot.db' }, { DATABASE_PATH: 'relative.db' }, { PUBLIC_URL: 'http://insecure.test' }, { PUBLIC_URL: 'https://user:secret@example.test' }, { PORT: '3210/path' }]) {
    assert.throws(() => validateVpsEnvironment({ ...env, ...changed }));
  }
  assert.equal(env.SESSION_SECRET, 'preserved-test-secret');
});

test('migration inspection refuses missing, partial and corrupt databases without creating replacements', () => {
  const directory = mkdtempSync(join(tmpdir(), 'atenva-vps-inspect-'));
  try {
    const path = join(directory, 'missing.sqlite');
    assert.throws(() => inspectMigratedDatabase(path), /nenhum banco novo/);
    assert.equal(existsSync(path), false);
    const database = new DatabaseSync(path); database.exec('CREATE TABLE users (id INTEGER)'); database.close();
    assert.throws(() => inspectMigratedDatabase(path), /Banco incompleto/);
    const invalid = join(directory, 'invalid.sqlite'); writeFileSync(invalid, Buffer.alloc(4096, 5));
    assert.throws(() => inspectMigratedDatabase(invalid));
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('migration inspection preserves all tenant counts and refuses an administrator absent from the imported database', () => {
  const directory = mkdtempSync(join(tmpdir(), 'atenva-vps-tenants-'));
  const path = join(directory, 'production.sqlite'), database = fixture(path);
  try {
    const report = inspectMigratedDatabase(path, { adminEmail: 'ADMIN@example.test' });
    assert.equal(report.counts.company_profiles, 2); assert.equal(report.counts.contacts, 2); assert.equal(report.counts.messages, 2);
    assert.throws(() => inspectMigratedDatabase(path, { adminEmail: 'missing@example.test' }), /administrador configurado/);
    assert.equal(database.prepare('SELECT password_hash FROM users WHERE id=1').get().password_hash, 'synthetic-existing-hash');
    database.exec('PRAGMA foreign_keys=OFF; INSERT INTO contacts VALUES (3,99,\'Orphan\')');
    assert.throws(() => inspectMigratedDatabase(path), /referências inválidas/);
  } finally { database.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('consistent backup includes committed WAL data, verifies restoration and never replaces a previous backup', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'atenva-vps-backup-'));
  const path = join(directory, 'production.sqlite'), destination = join(directory, 'backups'), database = fixture(path);
  try {
    assert.ok(existsSync(`${path}-wal`));
    const first = await createDatabaseBackup(path, destination);
    const file = join(destination, first.file), restored = new DatabaseSync(file, { readOnly: true });
    try {
      assert.equal(restored.prepare('SELECT count(*) AS n FROM company_profiles').get().n, 2);
      assert.equal(restored.prepare('SELECT body FROM messages WHERE id=1').get().body, 'Committed WAL message');
      assert.equal(restored.prepare('SELECT password_hash FROM users WHERE id=1').get().password_hash, 'synthetic-existing-hash');
    } finally { restored.close(); }
    assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.equal(first.sha256, createHash('sha256').update(readFileSync(file)).digest('hex'));
    assert.deepEqual(JSON.parse(readFileSync(`${file}.json`, 'utf8')), first);
    database.exec("INSERT INTO messages VALUES (3,2,'Arrived after first backup')");
    const second = await createDatabaseBackup(path, destination);
    assert.notEqual(second.file, first.file); assert.equal(second.counts.messages, 3); assert.equal(first.counts.messages, 2);
    assert.equal(readFileSync(file).length, first.bytes);
    assert.equal(readdirSync(destination).some(name => name.endsWith('.partial')), false);
    assert.equal(database.prepare('SELECT count(*) AS n FROM messages').get().n, 3);
  } finally { database.close(); rmSync(directory, { recursive: true, force: true }); }
});

test('VPS cron authenticates only to the local application, rejects redirects and never exposes the response or secret', async () => {
  let called;
  const result = await runCronTask('scheduled-messages', { env: { PORT: '3210', CRON_SECRET: 'synthetic-cron-secret', PUBLIC_URL: 'https://untrusted.test' }, fetchImpl: async (url, options) => {
    called = { url, options }; return new Response('{"private_provider_information":"not-for-logs"}');
  } });
  assert.equal(called.url, 'http://127.0.0.1:3210/api/cron/scheduled-messages');
  assert.equal(called.options.headers.authorization, 'Bearer synthetic-cron-secret');
  assert.equal(called.options.redirect, 'error');
  assert.deepEqual(result, { task: 'scheduled-messages', status: 200 });
  await assert.rejects(runCronTask('arbitrary-path', { env: {} }), /desconhecido/);
  await assert.rejects(runCronTask('google-ads', { env: {} }), /CRON_SECRET/);
  await assert.rejects(runCronTask('google-ads', { env: { CRON_SECRET: 'secret', PORT: '3210' }, fetchImpl: async () => new Response('sensitive text', { status: 503 }) }), error => error.message.includes('503') && !error.message.includes('sensitive'));
});
