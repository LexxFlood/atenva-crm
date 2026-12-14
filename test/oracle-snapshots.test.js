import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync, copyFileSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import { randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { initializeSnapshotStore, SnapshotStore, backupSnapshotStore, exportSnapshot, digest } from '../deploy/oracle-snapshots/store.mjs';
import { createSnapshotServer } from '../deploy/oracle-snapshots/server.mjs';

async function fixture(t, options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'atenva-oracle-store-test-'));
  const source = join(root, 'source.sqlite'), path = join(root, 'store.sqlite');
  const seeded = new DatabaseSync(source);
  for (const table of ['company_profiles','users','user_company_memberships','sessions','contacts','conversations','messages']) {
    seeded.exec(`CREATE TABLE ${table}(id INTEGER PRIMARY KEY, value TEXT); INSERT INTO ${table} VALUES (1,'original');`);
  }
  seeded.close();
  const initial = readFileSync(source), company = 'isolated-test', key = randomBytes(48).toString('base64url');
  initializeSnapshotStore({ path, sourcePath: source, company, version: 7, expectedSha256: digest(initial) });
  let store, server, base;
  async function start() {
    store = new SnapshotStore({ path, company, ...options });
    server = createSnapshotServer({ store, key, company });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  }
  async function stop() {
    if (server) { const closing = new Promise(resolve => server.close(resolve)); server.closeAllConnections(); await closing; server = null; }
    if (store) { store.close(); store = null; }
  }
  await start();
  t.after(async () => { await stop(); rmSync(root, { recursive: true, force: true }); });
  return { root, source, path, company, key, initial, get store() { return store; }, get base() { return base; },
    request(action = '', options = {}) {
      return fetch(base + '/snapshot?company=' + company + (action ? '&action=' + action : ''),
        { ...options, headers: { 'x-atenva-sync-key': key, ...options.headers }, signal: AbortSignal.timeout(10000) });
    },
    async acquire(owner = 'test-writer') { const r = await this.request('acquire', { method: 'POST', body: JSON.stringify({ owner }) }); return { status: r.status, ...await r.json() }; },
    changedBytes() { const p = join(root, 'changed.sqlite'); copyFileSync(source, p); const d = new DatabaseSync(p); d.exec("UPDATE contacts SET value='persisted change' WHERE id=1"); d.close(); return readFileSync(p); },
    async restart() { await stop(); await start(); }
  };
}

test('Oracle snapshots authenticate cache hits, scope the database and preserve gzip/ETag semantics', async t => {
  const f = await fixture(t);
  assert.equal((await fetch(f.base + '/healthz')).status, 200);
  for (const method of ['GET','PUT','POST','DELETE']) {
    const response = await fetch(f.base + '/snapshot?company=' + f.company, { method });
    assert.equal(response.status, 403); await response.arrayBuffer();
  }
  assert.equal((await fetch(f.base + '/snapshot?company=other', { headers: { 'x-atenva-sync-key': f.key } })).status, 403);
  const response = await f.request();
  const etag = response.headers.get('etag');
  assert.equal(response.status, 200); assert.equal(response.headers.get('content-encoding'), 'gzip');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), f.initial);
  assert.equal((await f.request('', { headers: { 'if-none-match': etag } })).status, 304);
  assert.equal((await fetch(f.base + '/snapshot?company=' + f.company, { headers: { 'if-none-match': etag } })).status, 403);
  assert.equal((await f.request('', { method: 'PATCH' })).status, 405);
});

test('competing writers cannot lose updates; expired leases cannot read cached data or unlock a new owner', async t => {
  let now = Date.now();
  const f = await fixture(t, { now: () => now, leaseMilliseconds: 1000 });
  const competitors = await Promise.all(Array.from({ length: 8 }, (_, i) => f.acquire('writer-' + i)));
  assert.equal(competitors.filter(x => x.status === 200).length, 1);
  assert.equal(competitors.filter(x => x.status === 423).length, 7);
  const old = competitors.find(x => x.status === 200).lease;
  const cached = await f.request('', { headers: { 'x-atenva-snapshot-lease': old } });
  const etag = cached.headers.get('etag'); await cached.arrayBuffer();
  now += 1001;
  const fresh = await f.acquire('new-owner'); assert.equal(fresh.status, 200);
  assert.equal((await f.request('', { headers: { 'x-atenva-snapshot-lease': old, 'if-none-match': etag } })).status, 409);
  const bytes = f.changedBytes();
  assert.equal((await f.request('', { method: 'PUT', headers: { 'x-atenva-snapshot-lease': old }, body: bytes })).status, 409);
  assert.equal((await f.request('release', { method: 'DELETE', headers: { 'x-atenva-snapshot-lease': old } })).status, 404);
  const saved = await f.request('', { method: 'PUT', headers: { 'x-atenva-snapshot-lease': fresh.lease }, body: bytes });
  assert.equal(saved.status, 200); assert.equal((await saved.json()).version, 8);
  const repeated = await f.request('', { method: 'PUT', headers: { 'x-atenva-snapshot-lease': fresh.lease }, body: bytes });
  assert.equal((await repeated.json()).version, 8);
  assert.deepEqual(Buffer.from(await (await f.request()).arrayBuffer()), bytes);
  assert.equal((await f.request('release', { method: 'DELETE', headers: { 'x-atenva-snapshot-lease': fresh.lease } })).status, 200);
});

test('invalid snapshots and unleased writes preserve the committed database', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('', { method: 'PUT', body: f.initial })).status, 409);
  const lease = (await f.acquire()).lease;
  const headers = { 'x-atenva-snapshot-lease': lease };
  assert.equal((await f.request('', { method: 'PUT', headers, body: Buffer.alloc(10) })).status, 413);
  assert.equal((await f.request('', { method: 'PUT', headers, body: Buffer.alloc(1024) })).status, 400);
  const incomplete = join(f.root, 'incomplete.sqlite'); const d = new DatabaseSync(incomplete); d.exec('CREATE TABLE unrelated(id)'); d.close();
  assert.equal((await f.request('', { method: 'PUT', headers, body: readFileSync(incomplete) })).status, 400);
  assert.deepEqual(Buffer.from(await (await f.request()).arrayBuffer()), f.initial);
  assert.equal(f.store.head().version, 7);
  assert.throws(() => initializeSnapshotStore({ path: f.path, sourcePath: f.source, company: f.company, version: 7, expectedSha256: digest(f.initial) }), /EEXIST/);
});

test('committed bytes, live lease, native backup and exported application data survive restart', async t => {
  const f = await fixture(t);
  const lease = (await f.acquire()).lease, bytes = f.changedBytes();
  const saved = await f.request('', { method: 'PUT', headers: { 'x-atenva-snapshot-lease': lease }, body: bytes });
  assert.equal(saved.status, 200); await saved.arrayBuffer();
  await f.restart();
  assert.equal((await f.acquire('other-writer')).status, 423);
  assert.deepEqual(Buffer.from(await (await f.request('', { headers: { 'x-atenva-snapshot-lease': lease } })).arrayBuffer()), bytes);
  const report = await backupSnapshotStore({ path: f.path, company: f.company, directory: join(f.root, 'backups') });
  assert.equal(report.version, 8); assert.equal(report.sha256, digest(readFileSync(report.file)));
  assert.equal(statSync(report.file).mode & 0o777, 0o600);
  const exported = join(f.root, 'exported.sqlite');
  exportSnapshot({ path: report.file, company: f.company, destination: exported });
  assert.deepEqual(readFileSync(exported), bytes);
  const restored = new DatabaseSync(exported, { readOnly: true });
  assert.equal(restored.prepare('SELECT value FROM contacts WHERE id=1').get().value, 'persisted change'); restored.close();
});

test('Oracle adapter takes precedence without forwarding Supabase credentials or accepting insecure remote URLs', async t => {
  const f = await fixture(t);
  const names = ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY','SNAPSHOT_COMPANY'];
  const original = Object.fromEntries(names.map(n => [n, process.env[n]]));
  const originalFetch = globalThis.fetch; const calls = [];
  t.after(() => { for (const n of names) original[n] === undefined ? delete process.env[n] : process.env[n] = original[n]; globalThis.fetch = originalFetch; });
  Object.assign(process.env, { ORACLE_SNAPSHOT_URL: f.base + '/snapshot', ORACLE_SNAPSHOT_KEY: f.key,
    SNAPSHOT_COMPANY: f.company, SUPABASE_SNAPSHOT_URL: 'https://must-not-be-used.invalid/snapshot',
    SUPABASE_ANON_KEY: 'legacy-unused', SNAPSHOT_SYNC_KEY: 'legacy-unused' });
  globalThis.fetch = (url, options) => { calls.push({ url: String(url), headers: options.headers }); assert.ok(String(url).startsWith(f.base)); return originalFetch(url, options); };
  const adapter = await import('../src/remote-snapshot.js?oracle-adapter-test');
  const worker = join(f.root, 'worker.sqlite');
  assert.equal(await adapter.hydrateDatabaseFile(worker), true);
  assert.deepEqual(readFileSync(worker), f.initial);
  assert.equal(await adapter.hydrateDatabaseFile(worker), false);
  assert.ok(calls.every(c => !c.headers.apikey && !c.headers.authorization));
  assert.ok(calls.every(c => c.headers['x-atenva-sync-key'] === f.key));
  process.env.ORACLE_SNAPSHOT_URL = 'http://remote.example/snapshot';
  await assert.rejects(adapter.hydrateDatabaseFile(worker), /transporte seguro/);
  process.env.ORACLE_SNAPSHOT_URL = f.base + '/snapshot'; process.env.ORACLE_SNAPSHOT_KEY = '';
  await assert.rejects(adapter.hydrateDatabaseFile(worker), /incompleta/);
});

test('snapshot service starts and restarts through the deployment current symlink', async t => {
  const f = await fixture(t);
  const current = join(f.root, 'current');
  symlinkSync(fileURLToPath(new URL('../', import.meta.url)), current, 'dir');
  const portProbe = createServer();
  await new Promise(resolve => portProbe.listen(0, '127.0.0.1', resolve));
  const port = portProbe.address().port;
  await new Promise(resolve => portProbe.close(resolve));
  let child;
  async function stop() {
    if (!child || child.exitCode !== null) return;
    const done = new Promise(resolve => child.once('exit', resolve));
    child.kill('SIGTERM');
    await done;
  }
  t.after(stop);
  for (let restart = 0; restart < 2; restart++) {
    child = spawn(process.execPath, [resolve(current, 'deploy/oracle-snapshots/server.mjs')], {
      env: { ...process.env, SNAPSHOT_HOST: '127.0.0.1', SNAPSHOT_PORT: String(port),
        SNAPSHOT_STORE_PATH: f.path, SNAPSHOT_COMPANY: f.company, SNAPSHOT_ACCESS_KEY: f.key },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Deployment service did not become ready')), 10000);
      child.once('error', reject);
      child.once('exit', code => { clearTimeout(timer); reject(new Error('Deployment service exited before readiness: ' + code)); });
      child.stdout.on('data', data => {
        if (data.toString().includes('snapshot service ready on loopback')) { clearTimeout(timer); resolve(); }
      });
    });
    const base = `http://127.0.0.1:${port}`;
    assert.equal((await fetch(base + '/healthz')).status, 200);
    const response = await fetch(base + '/snapshot?company=' + f.company, { headers: { 'x-atenva-sync-key': f.key } });
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), f.initial);
    await stop();
  }
});

test('expanded Oracle capacity persists data above 30 MB through the app, restart and compacted backup', async t => {
  const f = await fixture(t);
  const names = ['ORACLE_SNAPSHOT_URL', 'ORACLE_SNAPSHOT_KEY', 'SNAPSHOT_COMPANY'];
  const original = Object.fromEntries(names.map(name => [name, process.env[name]]));
  t.after(() => { for (const name of names) original[name] === undefined ? delete process.env[name] : process.env[name] = original[name]; });
  Object.assign(process.env, { ORACLE_SNAPSHOT_URL: f.base + '/snapshot', ORACLE_SNAPSHOT_KEY: f.key, SNAPSHOT_COMPANY: f.company });
  const adapter = await import('../src/remote-snapshot.js?expanded-capacity');
  const worker = join(f.root, 'expanded-worker.sqlite');
  const originalFetch = globalThis.fetch;
  let wireBytes = 0;
  globalThis.fetch = (url, options) => {
    if (options?.method === 'PUT') {
      assert.equal(options.headers['content-encoding'], 'gzip');
      wireBytes = options.body.length;
      assert.deepEqual(gunzipSync(options.body), readFileSync(worker));
    }
    return originalFetch(url, options);
  };
  try {
    await adapter.withSynchronizedDatabase({ write: true, reload: token => adapter.hydrateDatabaseFile(worker, token) }, async () => {
      const db = new DatabaseSync(worker);
      try {
        db.exec('CREATE TABLE capacity_fixture(payload BLOB); INSERT INTO capacity_fixture VALUES (zeroblob(30500000));');
        assert.equal(await adapter.persistDatabaseSnapshot(worker, db), true);
      } finally { db.close(); }
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.ok(wireBytes > 0 && wireBytes < 500_000);
  assert.ok(f.store.head().size > 30_000_000);
  const saved = f.store.head();
  const lease = (await f.acquire()).lease;
  const oversized = await f.request('', { method: 'PUT', headers: { 'x-atenva-snapshot-lease': lease }, body: Buffer.alloc(50_000_001) });
  assert.equal(oversized.status, 413); await oversized.arrayBuffer();
  const compressedHeaders = { 'x-atenva-snapshot-lease': lease, 'content-encoding': 'gzip' };
  const inflated = await f.request('', { method: 'PUT', headers: compressedHeaders, body: gzipSync(Buffer.alloc(50_000_001)) });
  assert.equal(inflated.status, 413);
  const invalid = await f.request('', { method: 'PUT', headers: compressedHeaders, body: Buffer.from('invalid gzip') });
  assert.equal(invalid.status, 400);
  assert.equal(f.store.head().digest, saved.digest);
  await f.restart();
  const response = await f.request();
  assert.equal(response.headers.get('x-atenva-snapshot-max-bytes'), '50000000');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), readFileSync(worker));
  const conditional = await f.request('', { headers: { 'if-none-match': saved.etag } });
  assert.equal(conditional.status, 304);
  assert.equal(conditional.headers.get('x-atenva-snapshot-max-bytes'), '50000000');
  assert.equal(conditional.headers.get('x-atenva-snapshot-upload-encoding'), 'gzip');
  // Simulate free pages retained by previous large snapshots. Backup must
  // compact its private destination, not modify this authoritative store.
  f.store.db.exec('CREATE TABLE backup_free_pages(value BLOB); INSERT INTO backup_free_pages VALUES(zeroblob(35000000)); DELETE FROM backup_free_pages; PRAGMA wal_checkpoint(TRUNCATE);');
  const liveBytes=statSync(f.path).size,liveHash=digest(readFileSync(f.path)),liveRow={...f.store.db.prepare('SELECT company,size,version,digest,updated_at,lease_token,lease_holder,lease_expires FROM snapshots').get()};
  assert.ok(liveBytes>64_000_000);
  const report = await backupSnapshotStore({ path: f.path, company: f.company, directory: join(f.root, 'expanded-backups') });
  assert.ok(report.bytes < 64_000_000);
  assert.ok(report.bytes<liveBytes);assert.equal(statSync(f.path).size,liveBytes);assert.equal(digest(readFileSync(f.path)),liveHash);
  assert.equal(report.counts.contacts,1);assert.equal(report.counts.messages,1);
  t.diagnostic(`synthetic snapshot=${saved.size}B, gzip=${wireBytes}B, backup ${liveBytes}B -> ${report.bytes}B; live file/lease unchanged`);
  assert.deepEqual({...f.store.db.prepare('SELECT company,size,version,digest,updated_at,lease_token,lease_holder,lease_expires FROM snapshots').get()},liveRow);
  const copy=new DatabaseSync(report.file,{readOnly:true});try{assert.deepEqual({...copy.prepare('SELECT company,size,version,digest,updated_at,lease_token,lease_holder,lease_expires FROM snapshots').get()},liveRow);assert.equal(copy.prepare('PRAGMA freelist_count').get().freelist_count,0);}finally{copy.close();}
  assert.equal(f.store.head(lease).digest,saved.digest);
  const restored = join(f.root, 'expanded-restored.sqlite');
  exportSnapshot({ path: report.file, company: f.company, destination: restored });
  const db = new DatabaseSync(restored, { readOnly: true });
  try {
    assert.equal(db.prepare('PRAGMA quick_check').get().quick_check, 'ok');
    assert.equal(db.prepare('SELECT length(payload) AS bytes FROM capacity_fixture').get().bytes, 30_500_000);
    assert.equal(db.prepare('SELECT value FROM contacts WHERE id=1').get().value, 'original');
  } finally { db.close(); }
});

test('a 50 MB capable client still honors an older server advertising only 30 MB',async t=>{
 const f=await fixture(t,{maximumBytes:30_000_000}),names=['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SNAPSHOT_COMPANY'],original=Object.fromEntries(names.map(name=>[name,process.env[name]]));
 t.after(()=>{for(const name of names)original[name]===undefined?delete process.env[name]:process.env[name]=original[name];});
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:f.base+'/snapshot',ORACLE_SNAPSHOT_KEY:f.key,SNAPSHOT_COMPANY:f.company});
 const adapter=await import('../src/remote-snapshot.js?legacy-thirty-capacity'),worker=join(f.root,'legacy-worker.sqlite'),before=f.store.head();
 await assert.rejects(()=>adapter.withSynchronizedDatabase({write:true,reload:token=>adapter.hydrateDatabaseFile(worker,token)},async()=>{
  const db=new DatabaseSync(worker);try{db.exec('CREATE TABLE capacity_fixture(payload BLOB); INSERT INTO capacity_fixture VALUES(zeroblob(30500000));');await adapter.persistDatabaseSnapshot(worker,db);}finally{db.close();}
 }),error=>error.code==='SNAPSHOT_TOO_LARGE'&&error.statusCode===507);
 assert.equal(f.store.head().digest,before.digest);assert.equal(f.store.head().version,before.version);const read=await f.request();assert.equal(read.headers.get('x-atenva-snapshot-max-bytes'),'30000000');await read.arrayBuffer();
});

test('one slow upload reserves decoding and a rejected concurrent attempt can retry without changing the lease',{timeout:15000},async t=>{
 const f=await fixture(t),lease=(await f.acquire()).lease,bytes=f.changedBytes(),received=Promise.withResolvers();
 const checked=Promise.withResolvers(),head=f.store.head.bind(f.store);f.store.head=value=>{const result=head(value);if(value===lease)checked.resolve();return result;};
 let first;
 const firstResponse=new Promise((resolve,reject)=>{
  first=httpRequest(f.base+'/snapshot?company='+f.company,{method:'PUT',headers:{'x-atenva-sync-key':f.key,'x-atenva-snapshot-lease':lease,'content-length':bytes.length}},response=>{
   const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve({status:response.statusCode,data:JSON.parse(Buffer.concat(chunks))}));
  });
  first.once('error',reject);first.write(bytes.subarray(0,100),()=>received.resolve());
 });
 t.after(()=>first?.destroy());await received.promise;await checked.promise;
 const rejected=await f.request('',{method:'PUT',headers:{'x-atenva-snapshot-lease':lease},body:bytes});assert.equal(rejected.status,503);await rejected.arrayBuffer();assert.equal(f.store.head(lease).version,7);
 first.end(bytes.subarray(100));const accepted=await firstResponse;assert.equal(accepted.status,200);assert.equal(accepted.data.version,8);
 const retry=await f.request('',{method:'PUT',headers:{'x-atenva-snapshot-lease':lease,'content-encoding':'gzip'},body:gzipSync(bytes)});assert.equal(retry.status,200);assert.equal((await retry.json()).version,8);assert.equal(f.store.head(lease).digest,digest(bytes));
 assert.equal((await f.request('release',{method:'DELETE',headers:{'x-atenva-snapshot-lease':lease}})).status,200);
});
