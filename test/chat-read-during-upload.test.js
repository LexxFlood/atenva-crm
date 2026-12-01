import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { snapshotBlocks } from '../src/snapshot-delta.js';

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

test('Supabase chat reads use only the revalidated committed version while a write uploads', {timeout:5000},async()=>{
  const folder=mkdtempSync(join(tmpdir(),'atenva-delta-chat-read-'));
  const envKeys=['DATABASE_PATH','ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'];
  const beforeEnv=Object.fromEntries(envKeys.map(key=>[key,process.env[key]]));
  for(const key of envKeys)delete process.env[key];
  process.env.DATABASE_PATH=join(folder,'fixture.db');
  const database=await import('../src/db.js?delta-chat-read');
  const {get,run,closeDatabase,reloadDatabaseFromSnapshot,withChatDatabaseRead}=database;
  const {withSynchronizedDatabase,persistDatabaseSnapshot}=await import('../src/remote-snapshot.js');
  run('CREATE TABLE delta_chat_read(value TEXT)');
  run("INSERT INTO delta_chat_read VALUES ('committed')");
  database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
  const initial=snapshotBlocks(readFileSync(process.env.DATABASE_PATH));
  let head={...initial.manifest,version:1};
  const writeAtCommit=Promise.withResolvers(),reply=Promise.withResolvers(),headChanged=Promise.withResolvers();
  const objects=new Map(initial.blocks);
  const originalFetch=globalThis.fetch;
  Object.assign(process.env,{ATENVA_SNAPSHOT_PROVIDER:'supabase-delta',SUPABASE_DELTA_URL:'https://chat-fixture.invalid/snapshot',
   SUPABASE_ANON_KEY:'sb_publishable_chat',SNAPSHOT_SYNC_KEY:'synthetic-key-for-delta-chat-read-only'});
  globalThis.fetch=async(url,options={})=>{
    const action=new URL(url).searchParams.get('action')||'head';
    const etag=`"delta-${head.version}-${head.sha256.slice(0,16)}"`;
    if(action==='head'){
      if(head.version>1)headChanged.resolve();
      return Response.json(options.headers['x-atenva-snapshot-known']===etag?{unchanged:true,etag}:{...head,etag});
    }
    if(action==='acquire')return Response.json({lease:'fixture',head,version:head.version,lease_until:new Date(Date.now()+60000).toISOString()});
    if(action==='release')return Response.json({released:true});
    if(action==='blocks')return Response.json({blocks:Object.fromEntries(JSON.parse(options.body).map(hash=>[hash,objects.get(hash).toString('base64')]))});
    const payload=JSON.parse(options.body);
    for(const [hash,bytes] of Object.entries(payload.blocks))objects.set(hash,Buffer.from(bytes,'base64'));
    if(action==='stage')return Response.json({staged:true});
    if(action==='commit'){
      writeAtCommit.resolve(()=>{head={...payload.manifest,version:head.version+1};});
      await reply.promise;
      return Response.json({version:head.version});
    }
    assert.fail(`Unexpected action ${action}`);
  };
  const write=withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{
    run("UPDATE delta_chat_read SET value='new value'");
    await persistDatabaseSnapshot(process.env.DATABASE_PATH,database.db);
  });
  try{
    const confirm=await writeAtCommit.promise;
    const value=()=>get('SELECT value FROM delta_chat_read').value,timings=[];
    assert.equal(await withChatDatabaseRead(value,name=>timings.push(name)),'committed');
    assert.deepEqual(timings,['chat_snapshot_read']);
    confirm();
    let completed=false;
    const read=withChatDatabaseRead(value).then(result=>{completed=true;return result;});
    await headChanged.promise;
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(completed,false,'A newer authoritative head must wait for the verified database');
    reply.resolve();
    await write;
    assert.equal(await read,'new value');
  }finally{
    reply.resolve();
    await write.catch(()=>{});
    globalThis.fetch=originalFetch;
    closeDatabase();
    for(const [key,value] of Object.entries(beforeEnv))if(value===undefined)delete process.env[key];else process.env[key]=value;
    rmSync(folder,{recursive:true,force:true});
  }
});
