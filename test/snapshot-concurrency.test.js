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

test('writers revalidate under their lease while readers can finish during reservation', async () => {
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
    assert.equal(events.filter(event=>event==='reload-read').length,2);
    assert.ok(events.indexOf('acquire')<events.indexOf('reload-write'));
    assert.ok(events.indexOf('reload-write')<events.indexOf('write'));
    assert.ok(events.indexOf('write')<events.indexOf('release'));
    assert.ok(events.indexOf('read-before')<events.indexOf('read-after'));
    await withSynchronizedDatabase({reload},()=>events.push('read-committed'));
    assert.equal(events.filter(event=>event==='reload-read').length,3);
    assert.equal(events.at(-1),'read-committed');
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

test('reads continue after persistence while lease release is slow; later writers wait',async()=>{
 const original=globalThis.fetch,keys=['SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'],env=keys.map(key=>process.env[key]);Object.assign(process.env,{SUPABASE_SNAPSHOT_URL:'https://snapshot.invalid/test',SUPABASE_ANON_KEY:'test',SNAPSHOT_SYNC_KEY:'test'});
 const gate=deferred(),releasing=deferred();let acquisitions=0,releases=0;
 globalThis.fetch=async(url,options)=>{if(options.method==='POST'){acquisitions++;return Response.json({lease:'lease-'+acquisitions});}releases++;if(releases===1){releasing.resolve();await gate.promise;}return Response.json({released:true});};
 try{
  let settled=false;const first=withSynchronizedDatabase({write:true,reload:async()=>{}},()=>true).then(()=>{settled=true;});await releasing.promise;
  assert.equal(await withSynchronizedDatabase({reload:async()=>{}},()=>42),42);assert.equal(settled,false);
  const next=withSynchronizedDatabase({write:true,reload:async()=>{}},()=>true);await new Promise(resolve=>setTimeout(resolve,20));assert.equal(acquisitions,1);
  gate.resolve();await Promise.all([first,next]);assert.equal(acquisitions,2);
 }finally{gate.resolve();globalThis.fetch=original;keys.forEach((key,index)=>{if(env[index]===undefined)delete process.env[key];else process.env[key]=env[index];});}
});

test('timing observers cannot interrupt database callbacks or poison the queue',async()=>{
 assert.equal(await withSynchronizedDatabase({reload:async()=>{},onTiming:()=>{throw Error('observer');}},()=>7),7);
 assert.equal(await withSynchronizedDatabase({reload:async()=>{}},()=>8),8);
});


test('a slow distributed reservation does not block a read of committed data',async()=>{
 const original=globalThis.fetch,keys=['SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'],env=keys.map(key=>process.env[key]);Object.assign(process.env,{SUPABASE_SNAPSHOT_URL:'https://snapshot.invalid/test',SUPABASE_ANON_KEY:'test',SNAPSHOT_SYNC_KEY:'test'});
 const waiting=deferred(),gate=deferred();let written=false;
 globalThis.fetch=async(url,options)=>{if(options.method==='POST'){waiting.resolve();await gate.promise;return Response.json({lease:'slow-lease'});}return Response.json({released:true});};
 try{
  const writing=withSynchronizedDatabase({write:true,reload:async()=>{}},()=>{written=true;});await waiting.promise;
  let timer;const value=await Promise.race([withSynchronizedDatabase({reload:async()=>{}},()=>42),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('read blocked by reservation')),500);})]);clearTimeout(timer);
  assert.equal(value,42);assert.equal(written,false);gate.resolve();await writing;assert.equal(written,true);
 }finally{gate.resolve();globalThis.fetch=original;keys.forEach((key,index)=>{if(env[index]===undefined)delete process.env[key];else process.env[key]=env[index];});}
});

test('access writes can wait through longer contention while ordinary writers remain bounded and callbacks run once',async()=>{
 const originalFetch=globalThis.fetch,originalTimer=globalThis.setTimeout;
 const keys=['SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'];const original=keys.map(key=>process.env[key]);
 Object.assign(process.env,{SUPABASE_SNAPSHOT_URL:'https://snapshot.invalid/test',SUPABASE_ANON_KEY:'test',SNAPSHOT_SYNC_KEY:'test'});
 let acquires=0,callbacks=0,reloads=0;
 globalThis.setTimeout=(callback,delay,...args)=>originalTimer(callback,0,...args);
 globalThis.fetch=async(url,options)=>{
  if(options.method==='DELETE')return Response.json({released:true});
  acquires++;
  return acquires<=8?Response.json({error:'Snapshot ocupado.'},{status:423}):Response.json({lease:'access-lease'});
 };
 try{
  await assert.rejects(()=>withSynchronizedDatabase({write:true,reload:()=>reloads++},()=>callbacks++),error=>error.code==='SNAPSHOT_BUSY'&&error.statusCode===503);
  assert.equal(acquires,8);assert.equal(reloads,0);assert.equal(callbacks,0);
  acquires=0;
  await withSynchronizedDatabase({write:true,leaseWaitMs:45_000,reload:token=>{assert.equal(token,'access-lease');reloads++;}},()=>callbacks++);
  assert.equal(acquires,9);assert.equal(reloads,1);assert.equal(callbacks,1);
 }finally{globalThis.fetch=originalFetch;globalThis.setTimeout=originalTimer;keys.forEach((key,index)=>{if(original[index]===undefined)delete process.env[key];else process.env[key]=original[index];});}
});
