import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {snapshotBlocks} from '../src/snapshot-delta.js';
const root=mkdtempSync(join(tmpdir(),'atenva-delta-sync-')),originalFetch=globalThis.fetch;
const keys=['ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY','SNAPSHOT_COMPANY','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY'];
const original=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
Object.assign(process.env,{ATENVA_SNAPSHOT_PROVIDER:'supabase-delta',SUPABASE_DELTA_URL:'https://delta-sync.invalid/snapshot',SUPABASE_ANON_KEY:'sb_publishable_fixture',SNAPSHOT_SYNC_KEY:'synthetic-delta-sync-only-key-long-enough',SNAPSHOT_COMPANY:'tenant-one',ORACLE_SNAPSHOT_URL:'https://oracle-must-not-be-called.invalid/snapshot',ORACLE_SNAPSHOT_KEY:'synthetic-unused-oracle-only-key-long-enough'});
after(()=>{globalThis.fetch=originalFetch;for(const key of keys)original[key]===undefined?delete process.env[key]:process.env[key]=original[key];rmSync(root,{recursive:true,force:true});});
const deferred=()=>Promise.withResolvers();
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function bytes(value){const file=join(root,`${randomUUID()}.sqlite`),db=new DatabaseSync(file);try{db.exec('CREATE TABLE fixture(value TEXT)');db.prepare('INSERT INTO fixture VALUES(?)').run(value);}finally{db.close();}return readFileSync(file);}
async function fixture({attest=true,headLatency=0,corrupt=null}={}){
 const adapter=await import(`../src/remote-snapshot.js?delta-sync=${randomUUID()}`),file=join(root,`${randomUUID()}.worker`),objects=new Map(),events=[];
 let current,lease=null,acquires=0,headCalls=0,blockCalls=0,releaseCalls=0;
 function replace(value){const source=bytes(value),split=snapshotBlocks(source);for(const[hash,block]of split.blocks)objects.set(hash,block);current={...split.manifest,version:(current?.version||0)+1};return source;}
 replace('initial');
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input),action=url.searchParams.get('action')||'head';assert.equal(url.hostname,'delta-sync.invalid');assert.equal(url.searchParams.get('company'),process.env.SNAPSHOT_COMPANY);assert.equal(options.headers.accept,action==='blocks'?'application/octet-stream':undefined);events.push(action);
  if(action==='acquire'){
   assert.equal(lease,null);lease=`lease-${++acquires}`;
   let head={...current};if(corrupt==='version')head.version++;if(corrupt==='manifest')head.hashes=['not-a-hash'];
   return Response.json({lease,version:current.version,...(attest?{head,lease_until:corrupt==='expired'?'2000-01-01T00:00:00Z':new Date(Date.now()+300000).toISOString()}:{} )});
  }
  if(action==='release'){assert.equal(options.headers['x-atenva-snapshot-lease'],lease);lease=null;releaseCalls++;return Response.json({released:true});}
  if(action==='head'){
   headCalls++;if(headLatency)await delay(headLatency);
   if(options.headers['x-atenva-snapshot-lease'])assert.equal(options.headers['x-atenva-snapshot-lease'],lease);
   const etag=`"delta-${current.version}-${current.sha256.slice(0,16)}"`;
   return Response.json(options.headers['x-atenva-snapshot-known']===etag?{unchanged:true,etag}:{...current,etag});
  }
  if(action==='blocks'){
   blockCalls++;const hashes=JSON.parse(options.body);return Response.json({blocks:Object.fromEntries(hashes.map(hash=>[hash,objects.get(hash).toString('base64')]))});
  }
  if(action==='stage'){
   assert.equal(options.headers['x-atenva-snapshot-lease'],lease);for(const[hash,encoded]of Object.entries(JSON.parse(options.body).blocks))objects.set(hash,Buffer.from(encoded,'base64'));return Response.json({staged:true});
  }
  if(action==='commit'){
   assert.equal(options.headers['x-atenva-snapshot-lease'],lease);const payload=JSON.parse(options.body);assert.equal(payload.base,current.version);for(const[hash,encoded]of Object.entries(payload.blocks))objects.set(hash,Buffer.from(encoded,'base64'));current={...payload.manifest,version:current.version+1};return Response.json({version:current.version});
  }
  assert.fail(`unexpected action ${action}`);
 };
 const reload=token=>adapter.hydrateDatabaseFile(file,token);
 const read=()=>adapter.withSynchronizedDatabase({reload},()=>{const db=new DatabaseSync(file,{readOnly:true});try{return db.prepare('SELECT value FROM fixture').get().value;}finally{db.close();}});
 const write=value=>adapter.withSynchronizedDatabase({write:true,reload},async()=>{const db=new DatabaseSync(file);try{db.prepare('UPDATE fixture SET value=?').run(value);await adapter.persistDatabaseSnapshot(file,db);}finally{db.close();}});
 return {adapter,file,events,reload,read,write,replace,get current(){return current;},get counts(){return {acquires,headCalls,blockCalls,releaseCalls};}};
}

test('acquire-attested manifest removes the redundant HEAD, stays fresh across versions and does not escape its lease',async()=>{
 const f=await fixture();assert.equal(await f.read(),'initial');assert.equal(f.counts.headCalls,1);
 await f.write('first durable');assert.equal(f.counts.headCalls,1);assert.equal(f.counts.acquires,1);assert.equal(f.counts.releaseCalls,1);
 f.replace('external committed');await f.write('fresh second durable');assert.equal(f.counts.headCalls,1);assert.equal(f.current.version,4);assert.equal(await f.read(),'fresh second durable');assert.equal(f.counts.headCalls,2,'a later reader still revalidates against the authoritative service');
 const saved=readFileSync(f.file);const head=f.current;assert.equal(snapshotBlocks(saved).manifest.sha256,head.sha256);
});

test('older servers and expired acquire proofs still require a current HEAD',async()=>{
 for(const options of [{attest:false},{corrupt:'expired'}]){const f=await fixture(options);await f.write('saved after verified head');assert.equal(f.counts.headCalls,1);assert.equal(f.counts.acquires,1);assert.equal(f.counts.releaseCalls,1);}
});

test('a corrupt acquire manifest fails before the callback and releases the acquired lease',async()=>{
 for(const corrupt of ['version','manifest']){const f=await fixture({corrupt});let calls=0;await assert.rejects(()=>f.adapter.withSynchronizedDatabase({write:true,reload:f.reload},()=>calls++),/manifesto|Manifesto/);assert.equal(calls,0);assert.equal(f.counts.releaseCalls,1);assert.equal(f.counts.headCalls,0);}
});

test('delta writers do not acquire a distributed lease while an existing local read is still loading',async()=>{
 const f=await fixture(),entered=deferred(),gate=deferred();
 const reader=f.adapter.withSynchronizedDatabase({reload:async()=>{entered.resolve();await gate.promise;}},()=> 'read complete');await entered.promise;
 const writer=f.write('write after local read');await delay(20);assert.equal(f.counts.acquires,0);gate.resolve();assert.equal(await reader,'read complete');await writer;assert.equal(f.counts.acquires,1);assert.equal(f.counts.releaseCalls,1);
});

test('an admission deadline passed during local loading never acquires or runs the expired write later',async()=>{
 const f=await fixture(),entered=deferred(),gate=deferred(),before=Object.getOwnPropertyDescriptor(performance,'now');let clock=0,calls=0;
 Object.defineProperty(performance,'now',{configurable:true,value:()=>clock});
 try{
  const reader=f.adapter.withSynchronizedDatabase({reload:async()=>{entered.resolve();await gate.promise;}},()=>null);await entered.promise;
  const writer=f.adapter.withSynchronizedDatabase({write:true,reload:f.reload},()=>calls++);await Promise.resolve();clock=20001;gate.resolve();await reader;
  await assert.rejects(writer,error=>error.code==='SNAPSHOT_BUSY'&&error.phase==='write_queue');assert.equal(f.counts.acquires,0);assert.equal(calls,0);
 }finally{gate.resolve();before?Object.defineProperty(performance,'now',before):delete performance.now;}
 await f.write('later ticket remains usable');assert.equal(f.counts.acquires,1);
});

test('new readers stay free to validate committed data while the delta writer waits for its remote lease',async()=>{
 const f=await fixture(),fetchBefore=globalThis.fetch,entered=deferred(),gate=deferred();
 globalThis.fetch=async(url,options)=>{if(new URL(url).searchParams.get('action')==='acquire'){entered.resolve();await gate.promise;}return fetchBefore(url,options);};
 const writing=f.write('saved after reservation');await entered.promise;
 try{assert.equal(await f.read(),'initial');assert.equal(f.counts.acquires,0);}finally{gate.resolve();await writing;}
 assert.equal(await f.read(),'saved after reservation');
});

test('a contended writer warms committed blocks without the lease and rechecks the granted version',async()=>{
 for(const concurrentCommit of [false,true]){
  const f=await fixture();await f.read();f.replace('committed during contention');
  const fetchBefore=globalThis.fetch,blockLeases=[];let attempts=0;
  globalThis.fetch=async(url,options)=>{
   const action=new URL(url).searchParams.get('action');
   if(action==='acquire'){
    if(++attempts<=2)return Response.json({busy:true},{status:423});
    if(concurrentCommit)f.replace('committed just before acquire');
   }else if(action==='blocks')blockLeases.push(Boolean(options.headers['x-atenva-snapshot-lease']));
   return fetchBefore(url,options);
  };
  const observed=await f.adapter.withSynchronizedDatabase({write:true,reload:f.reload},()=>{
   const db=new DatabaseSync(f.file,{readOnly:true});
   try{return db.prepare('SELECT value FROM fixture').get().value;}finally{db.close();}
  });
  assert.equal(observed,concurrentCommit?'committed just before acquire':'committed during contention');
  assert.deepEqual(blockLeases,concurrentCommit?[false,true]:[false]);
  assert.equal(f.counts.acquires,1);assert.equal(f.counts.releaseCalls,1);
 }
});

test('the retry backoff stops at its existing deadline and never leaves a later request queued',async()=>{
 const f=await fixture(),fetchBefore=globalThis.fetch,timeoutBefore=AbortSignal.timeout,setBefore=globalThis.setTimeout,clearBefore=globalThis.clearTimeout;
 let backoff=null,cancelled=false,fired=false,calls=0;
 AbortSignal.timeout=ms=>timeoutBefore(ms===15000?50:ms);
 globalThis.setTimeout=(callback,ms,...args)=>{const timer=setBefore(()=>{if(ms===200)fired=true;callback(...args);},ms);if(ms===200)backoff=timer;return timer;};
 globalThis.clearTimeout=timer=>{if(timer===backoff)cancelled=true;return clearBefore(timer);};
 globalThis.fetch=async()=>{calls++;return Response.json({error:'temporary'},{status:503});};
 try{await assert.rejects(f.read(),error=>error.code==='SNAPSHOT_TIMEOUT');assert.equal(calls,1);assert.equal(fired,false);assert.equal(cancelled,true);}
 finally{AbortSignal.timeout=timeoutBefore;globalThis.setTimeout=setBefore;globalThis.clearTimeout=clearBefore;globalThis.fetch=fetchBefore;}
 assert.equal(await f.read(),'initial');
});

test('attested HEAD eliminates its actual transport latency without changing writes or reads',async t=>{
 const rows=[];
 for(const attest of [false,true]){const f=await fixture({attest,headLatency:100});await f.read();const start=performance.now();await f.write('measured durable value');rows.push({attest,elapsed:performance.now()-start,counts:f.counts});assert.equal(await f.read(),'measured durable value');}
 assert.equal(rows[0].counts.headCalls,2);assert.equal(rows[1].counts.headCalls,1);assert.equal(rows[0].counts.acquires,rows[1].counts.acquires);assert.equal(rows[0].counts.releaseCalls,rows[1].counts.releaseCalls);
 assert.ok(rows[0].elapsed>=90);t.diagnostic(JSON.stringify({fixture:'local synthetic transport; head latency100ms; same lease/commit protocol',rows}));
});
