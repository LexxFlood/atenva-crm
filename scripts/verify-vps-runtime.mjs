import {createServer} from 'node:http';
import {spawn, spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {initializeSnapshotStore, SnapshotStore, digest} from '../deploy/oracle-snapshots/store.mjs';
import {createSnapshotServer} from '../deploy/oracle-snapshots/server.mjs';

// A new directory and explicit environment keep production data and credentials out.
const source = resolve(process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..'));
const oracleMode = process.env.ATENVA_VERIFY_MODE === 'oracle';
const qaRoot = resolve(process.env.ATENVA_QA_STORAGE_ROOT || join(source, '.runtime-qa'));
mkdirSync(qaRoot, {recursive: true});
const directory = mkdtempSync(join(qaRoot, 'fixture-'));
for (const path of ['src', 'public', 'deploy', 'server.js', 'package.json']) {
  cpSync(join(source, path), join(directory, path), {recursive: true});
}
mkdirSync(join(directory, 'state'));
symlinkSync(join(source, 'node_modules'), join(directory, 'node_modules'), 'dir');
const password = `A!${randomBytes(24).toString('hex')}9`;
let snapshotCalls = 0, child, logs = '', peakRss = 0, oracleStore, oracleServer, oracleRequests = 0;
const storage = createServer((_req, res) => {
  snapshotCalls++;
  res.writeHead(503);
  res.end('Snapshot access must not be required.');
});
await new Promise(resolve => storage.listen(0, '127.0.0.1', resolve));
const probe = createServer();
await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const env = {
  PATH: process.env.PATH, NODE_OPTIONS: '--max-old-space-size=384',
  NODE_ENV: 'production', APP_STORAGE_MODE: 'local', HOST: '127.0.0.1',
  PORT: String(port), TRUST_PROXY: 'true', DATABASE_PATH: join(directory, 'state', 'qa.sqlite'),
  PUBLIC_URL: 'https://atenva.qa.invalid', SESSION_SECRET: randomBytes(32).toString('hex'),
  ADMIN_EMAIL: 'migration-qa@example.test', ADMIN_PASSWORD_B64: Buffer.from(password).toString('base64'),
  CRON_SECRET: randomBytes(24).toString('hex'), RESET_ADMIN_PASSWORD: 'false',
  SUPABASE_SNAPSHOT_URL: '', SUPABASE_ANON_KEY: 'synthetic-unused', SNAPSHOT_SYNC_KEY: 'synthetic-unused',
};
const seeded = spawnSync(process.execPath, ['--input-type=module', '-e',
  "import {closeDatabase} from './src/db.js';import {seed} from './src/seed.js';import {ensureAdminCredentials} from './src/auth.js';seed();ensureAdminCredentials();closeDatabase();"],
  {cwd: directory, env, encoding: 'utf8', timeout: 45000});
assert.equal(seeded.status, 0, seeded.stderr);
env.SUPABASE_SNAPSHOT_URL = `http://127.0.0.1:${storage.address().port}/unwanted-snapshot`;
const storePath = join(directory, 'state', 'snapshots.sqlite');
async function openOracleStore() {
  oracleStore = new SnapshotStore({path: storePath, company: 'oracle-synthetic-qa'});
  oracleServer = createSnapshotServer({store: oracleStore, company: 'oracle-synthetic-qa', key: env.ORACLE_SNAPSHOT_KEY});
  oracleServer.on('request', () => { oracleRequests++; });
  await new Promise(resolve => oracleServer.listen(0, '127.0.0.1', resolve));
  env.ORACLE_SNAPSHOT_URL = `http://127.0.0.1:${oracleServer.address().port}/snapshot`;
}
async function closeOracleStore() {
  if (oracleServer) {
    const closed = new Promise(resolve => oracleServer.close(resolve));
    oracleServer.closeAllConnections(); await closed; oracleServer = null;
  }
  if (oracleStore) { oracleStore.close(); oracleStore = null; }
}
env.ORACLE_SNAPSHOT_KEY = randomBytes(48).toString('base64url');
if (oracleMode) {
  delete env.APP_STORAGE_MODE;
  env.SUPABASE_SNAPSHOT_URL = '';
  env.SNAPSHOT_COMPANY = 'oracle-synthetic-qa';
  initializeSnapshotStore({path: storePath, sourcePath: env.DATABASE_PATH, company: env.SNAPSHOT_COMPANY,
    version: 1, expectedSha256: digest(readFileSync(env.DATABASE_PATH))});
  await openOracleStore();
} else env.ORACLE_SNAPSHOT_URL = `http://127.0.0.1:${storage.address().port}/unwanted-oracle-snapshot`;
function removeColdWorker() {
  if (oracleMode) for (const suffix of ['', '-wal', '-shm']) rmSync(env.DATABASE_PATH + suffix, {force: true});
}
const base = `http://127.0.0.1:${port}`;
const request = (path, options = {}) => fetch(base + path, {...options, signal: AbortSignal.timeout(20000)});
const sampling = setInterval(() => {
  if (!child?.pid || child.exitCode !== null) return;
  try {
    const match = readFileSync(`/proc/${child.pid}/status`, 'utf8').match(/^VmRSS:\s+(\d+)\s+kB/m);
    if (match) peakRss = Math.max(peakRss, Number(match[1]) * 1024);
  } catch {}
}, 100);
async function start() {
  logs = '';
  removeColdWorker();
  child = spawn(process.execPath, [oracleMode ? 'server.js' : 'deploy/vps/start.mjs'], {cwd: directory, env, stdio: ['ignore', 'pipe', 'pipe']});
  child.stdout.on('data', value => { logs += value; });
  child.stderr.on('data', value => { logs += value; });
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Application failed in synthetic fixture: ${logs}`);
    try { if ((await request('/api/auth/me')).status === 401) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Application startup timed out in synthetic fixture.');
}
async function stop() {
  if (child && child.exitCode === null) {
    const stopped = new Promise(resolve => child.once('exit', resolve));
    child.kill('SIGTERM');
    await stopped;
  }
}
try {
  const starting = performance.now();
  await start();
  const startup = performance.now() - starting;
  const login = await request('/api/auth/login', {method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify({email: env.ADMIN_EMAIL, password})});
  assert.equal(login.status, 200);
  const session = await login.json();
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const headers = {cookie, 'X-Atenva-Company': session.user.companySlug};
  const contacts = await (await request('/api/contacts', {headers})).json();
  assert.ok(contacts.length > 0);
  const edited = await request(`/api/contacts/${contacts[0].id}`, {method: 'PATCH',
    headers: {...headers, 'content-type': 'application/json', 'X-CSRF-Token': session.csrfToken},
    body: JSON.stringify({name: 'Persisted synthetic migration check'})});
  assert.equal(edited.status, 200);
  const paths = ['/api/dashboard', '/api/contacts', '/api/conversations'];
  const durations = [];
  for (let wave = 0; wave < 3; wave++) await Promise.all(Array.from({length: 20}, async (_, i) => {
    const started = performance.now();
    const response = await request(paths[i % paths.length], {headers});
    assert.equal(response.status, 200);
    await response.arrayBuffer();
    durations.push(performance.now() - started);
  }));
  if (oracleMode) {
    // A warm worker must reload another writer even with no legacy provider URL.
    const otherPath = join(directory, 'state', 'independent-writer.sqlite');
    writeFileSync(otherPath, oracleStore.read().body);
    const independent = new DatabaseSync(otherPath);
    independent.prepare('UPDATE contacts SET name=? WHERE id=?').run('Independent writer reloaded', contacts[1].id);
    independent.close();
    const lease = oracleStore.acquire('independent-writer').lease;
    try { oracleStore.save(readFileSync(otherPath), lease); }
    finally { oracleStore.release(lease); }
    const refreshed = await (await request('/api/contacts', {headers})).json();
    assert.ok(refreshed.some(contact => contact.name === 'Independent writer reloaded'), 'warm worker did not reload the independent writer');
  }
  await stop();
  if (oracleMode) { await closeOracleStore(); await openOracleStore(); }
  await start();
  assert.equal((await request('/api/auth/me', {headers})).status, 200);
  const after = await (await request('/api/contacts', {headers})).json();
  assert.ok(after.some(contact => contact.name === 'Persisted synthetic migration check'));
  assert.equal(snapshotCalls, 0);
  if (oracleMode) { assert.ok(oracleRequests > 0); assert.ok(oracleStore.head().version > 1); }
  durations.sort((a, b) => a - b);
  console.log(JSON.stringify({environment: process.env.ATENVA_VALIDATION_LABEL || 'isolated synthetic fixture',
    node: process.version, requests: durations.length, concurrency: 20, errors: 0,
    startup_ms: Math.round(startup), p50_ms: Math.round(durations[Math.floor(durations.length * .5)]),
    p95_ms: Math.round(durations[Math.floor(durations.length * .95)]), peak_rss_mb: peakRss ? Math.round(peakRss / 1048576) : null,
    session_survived_restart: true, edited_record_survived_restart: true, snapshot_requests: snapshotCalls,
    mode: oracleMode ? 'vercel-to-oracle' : 'local-vps', oracle_requests: oracleRequests,
    external_writer_reload_verified: oracleMode}));
} finally {
  clearInterval(sampling);
  await stop();
  await closeOracleStore();
  await new Promise(resolve => storage.close(resolve));
  rmSync(directory, {recursive: true, force: true});
}
