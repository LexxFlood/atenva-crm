import test from 'node:test';
import assert from 'node:assert/strict';
import { withSynchronizedDatabase } from '../src/remote-snapshot.js';

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('overlapping reads share one snapshot and later reads refresh', async () => {
  let reloads = 0;
  const gate = deferred();
  const reload = async () => { reloads += 1; await gate.promise; };
  const first = withSynchronizedDatabase({ reload }, () => 'first');
  const second = withSynchronizedDatabase({ reload }, () => 'second');
  gate.resolve();
  assert.deepEqual(await Promise.all([first, second]), ['first', 'second']);
  assert.equal(reloads, 1);
  await withSynchronizedDatabase({ reload }, () => 'later');
  assert.equal(reloads, 2);
});

test('writes separate read batches, reload under a lease and serialize callbacks', async () => {
  const originalFetch = globalThis.fetch;
  const keys = ['SUPABASE_SNAPSHOT_URL', 'SUPABASE_ANON_KEY', 'SNAPSHOT_SYNC_KEY'];
  const originalEnv = keys.map(key => process.env[key]);
  Object.assign(process.env, { SUPABASE_SNAPSHOT_URL: 'https://snapshot.invalid/test', SUPABASE_ANON_KEY: 'test', SNAPSHOT_SYNC_KEY: 'test' });
  const events = [];
  globalThis.fetch = async (url, options) => {
    if (options.method === 'POST') { events.push('acquire'); return Response.json({ lease: 'test-lease' }); }
    events.push('release');
    return Response.json({ released: true });
  };
  try {
    const gate = deferred();
    const reload = async token => { events.push(token ? 'reload-write' : 'reload-read'); await gate.promise; };
    const first = withSynchronizedDatabase({ reload }, () => events.push('read-before'));
    const write = withSynchronizedDatabase({ write: true, reload }, () => events.push('write'));
    const last = withSynchronizedDatabase({ reload }, () => events.push('read-after'));
    const extra = withSynchronizedDatabase({ reload }, () => events.push('read-after-shared'));
    gate.resolve();
    await Promise.all([first, write, last, extra]);
    assert.deepEqual(events, ['reload-read', 'read-before', 'acquire', 'reload-write', 'write', 'release', 'reload-read', 'read-after', 'read-after-shared']);
  } finally {
    globalThis.fetch = originalFetch;
    keys.forEach((key, index) => { if (originalEnv[index] === undefined) delete process.env[key]; else process.env[key] = originalEnv[index]; });
  }
});

test('a failed reload is retried by the next reader without poisoning the queue', async () => {
  let attempts = 0;
  const reload = async () => { if (++attempts === 1) throw new Error('unavailable'); };
  const failed = withSynchronizedDatabase({ reload }, () => assert.fail('must not read stale data'));
  const recovered = withSynchronizedDatabase({ reload }, () => 'recovered');
  await assert.rejects(failed, /unavailable/);
  assert.equal(await recovered, 'recovered');
  assert.equal(attempts, 2);
});

test('retries an interrupted release before the next writer acquires its lease', async () => {
  const originalFetch=globalThis.fetch;
  const keys=['SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'];
  const previous=keys.map(key=>process.env[key]);
  Object.assign(process.env,{SUPABASE_SNAPSHOT_URL:'https://snapshot.invalid/test',SUPABASE_ANON_KEY:'test',SNAPSHOT_SYNC_KEY:'test'});
  let releases=0,acquires=0;
  const events=[];
  globalThis.fetch=async(url,options)=>{
    if(options.method==='POST'){events.push('acquire');acquires++;return Response.json({lease:'test-lease'});}
    events.push('release');releases++;
    if(releases===1)return new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true}));
    return Response.json({released:true});
  };
  try{
    await Promise.all([withSynchronizedDatabase({write:true,reload:async()=>{}},()=>events.push('write')),withSynchronizedDatabase({write:true,reload:async()=>{}},()=>events.push('write'))]);
    assert.equal(acquires,2);assert.equal(releases,3);
    assert.deepEqual(events,['acquire','write','release','release','acquire','write','release']);
  }finally{globalThis.fetch=originalFetch;keys.forEach((key,index)=>{if(previous[index]===undefined)delete process.env[key];else process.env[key]=previous[index];});}
});
