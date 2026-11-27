import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {snapshotBlocks} from '../src/snapshot-delta.js';

async function fixture(t,{provider='supabase-delta',releaseBusy=0,stageBusy=0,commitBusy=0,loseCommit=false,large=false}={}){
 const names=['ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY','SNAPSHOT_COMPANY','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'];
 const before=Object.fromEntries(names.map(name=>[name,process.env[name]])),originalFetch=globalThis.fetch;
 const directory=mkdtempSync(join(tmpdir(),'atenva-busy-lease-')),file=join(directory,'fixture.sqlite');
 let db=new DatabaseSync(file);db.exec('CREATE TABLE fixture(value TEXT,payload BLOB)');db.prepare('INSERT INTO fixture VALUES(?,?)').run('before',Buffer.alloc(large?1_600_000:100));db.close();
 let bytes=readFileSync(file),initial=snapshotBlocks(bytes),head={...initial.manifest,version:1},blocks=new Map(initial.blocks),lease=null;
 const state={events:[],releases:[],commits:[],stages:[],acquires:0,accepted:0};
 for(const name of names)delete process.env[name];
 Object.assign(process.env,{SNAPSHOT_COMPANY:'busy-lease-fixture',...(provider==='supabase-delta'?{ATENVA_SNAPSHOT_PROVIDER:provider,SUPABASE_DELTA_URL:'https://busy-lease.invalid/snapshot',SUPABASE_ANON_KEY:'sb_publishable_busy_fixture',SNAPSHOT_SYNC_KEY:'synthetic-busy-lease-fixture-key-only'}:{ORACLE_SNAPSHOT_URL:'https://busy-lease.invalid/snapshot',ORACLE_SNAPSHOT_KEY:'synthetic-busy-lease-fixture-key-only'})});
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input),action=url.searchParams.get('action')||'head';assert.equal(url.hostname,'busy-lease.invalid');assert.equal(url.searchParams.get('company'),'busy-lease-fixture');state.events.push(action);
  if(action==='acquire'){assert.equal(lease,null);lease=JSON.parse(options.body).owner;state.acquires++;return Response.json({lease,version:head.version,...(provider==='supabase-delta'?{head,lease_until:new Date(Date.now()+300_000).toISOString()}: {})});}
  if(action==='release'){const token=options.headers['x-atenva-snapshot-lease'];state.releases.push(token);assert.equal(token,lease);if(releaseBusy-->0)return Response.json({status:423},{status:423});lease=null;return Response.json({released:true});}
  if(action==='stage'||action==='commit'){
   const payload=JSON.parse(options.body),token=options.headers['x-atenva-snapshot-lease'];assert.equal(token,lease);state[action==='stage'?'stages':'commits'].push({token,payload});
   if(action==='stage'&&stageBusy-->0||action==='commit'&&commitBusy-->0)return Response.json({status:423},{status:423});
   for(const[hash,value]of Object.entries(payload.blocks||{}))blocks.set(hash,Buffer.from(value,'base64'));
   if(action==='stage')return Response.json({staged:true});
   if(payload.base===head.version){head={...payload.manifest,version:head.version+1};bytes=Buffer.concat(head.hashes.map(hash=>blocks.get(hash)));state.accepted++;}
   else assert.equal(payload.base,head.version-1,'only replay the exact already-committed base');
   if(loseCommit){loseCommit=false;throw new TypeError('synthetic lost commit response');}
   return Response.json({version:head.version});
  }
  if(action==='blocks'){const hashes=JSON.parse(options.body);return Response.json({blocks:Object.fromEntries(hashes.map(hash=>[hash,blocks.get(hash).toString('base64')]))});}
  if(provider==='oracle')return new Response(bytes,{headers:{etag:'"busy-oracle-1"','x-atenva-snapshot-max-bytes':'30000000'}});
  return Response.json(head);
 };
 const adapter=await import(`../src/remote-snapshot.js?busy-lease=${randomUUID()}`);
 t.after(()=>{try{db?.close();}catch{}globalThis.fetch=originalFetch;for(const name of names)before[name]===undefined?delete process.env[name]:process.env[name]=before[name];rmSync(directory,{recursive:true,force:true});});
 const operation=callback=>adapter.withSynchronizedDatabase({write:true,reload:async token=>{await adapter.hydrateDatabaseFile(file,token);db=new DatabaseSync(file);}},async()=>{
  try{if(callback)return await callback({db,adapter,file});return 'work complete';}finally{db.close();db=null;}
 });
 return {state,operation,get lease(){return lease;},get head(){return head;},get bytes(){return bytes;}};
}

test('delta cleanup retries two NOWAIT conflicts with the exact owner, then admits the next writer',async t=>{
 const f=await fixture(t,{releaseBusy:2});assert.equal(await f.operation(),'work complete');assert.equal(f.lease,null);assert.equal(f.state.releases.length,3);assert.equal(new Set(f.state.releases).size,1);assert.equal(f.state.acquires,1);
 const first=f.state.releases[0];await f.operation();assert.equal(f.lease,null);assert.equal(f.state.acquires,2);assert.notEqual(f.state.releases.at(-1),first);
});

test('owned stage and commit conflicts retry exact payloads; an accepted lost commit remains idempotent and durable before acknowledgement',async t=>{
 const f=await fixture(t,{large:true,stageBusy:2,commitBusy:2,releaseBusy:1,loseCommit:true});let acknowledged=false;
 await f.operation(async({db,adapter,file})=>{
  db.exec("UPDATE fixture SET value='after',payload=randomblob(1600000)");await adapter.persistDatabaseSnapshot(file,db);
  assert.equal(f.state.accepted,1);assert.equal(f.head.version,2);assert.equal(snapshotBlocks(f.bytes).manifest.sha256,f.head.sha256);acknowledged=true;
 });
 assert.equal(acknowledged,true);assert.equal(f.lease,null);assert.ok(f.state.stages.length>=3);assert.equal(f.state.commits.length,4);assert.equal(f.state.accepted,1);
 assert.deepEqual(f.state.stages[0],f.state.stages[1]);assert.deepEqual(f.state.stages[1],f.state.stages[2]);for(const commit of f.state.commits)assert.deepEqual(commit,f.state.commits[0]);
 assert.equal(new Set([...f.state.stages,...f.state.commits].map(value=>value.token)).size,1);
});

test('Oracle cleanup keeps its existing one-attempt response to HTTP 423',async t=>{
 const f=await fixture(t,{provider:'oracle',releaseBusy:2}),originalError=console.error,errors=[];console.error=(...args)=>errors.push(args);
 try{assert.equal(await f.operation(),'work complete');assert.equal(f.state.releases.length,1);assert.notEqual(f.lease,null);assert.equal(errors.length,1);assert.match(String(errors[0]),/423/);}
 finally{console.error=originalError;}
});

function virtualRetry(statuses){
 const source=readFileSync(new URL('../src/remote-snapshot.js',import.meta.url),'utf8');
 const actual=source.slice(source.indexOf('async function fetchWithRetry('),source.indexOf('\nexport async function hydrateDatabaseFile('));
 let clock=0;const calls=[],waits=[];
 const signal=deadline=>({get aborted(){return clock>=deadline;},get reason(){return Error('synthetic deadline');},throwIfAborted(){if(this.aborted)throw this.reason;}});
 const context={AbortSignal:{timeout:ms=>signal(clock+ms),any:signals=>({get aborted(){return signals.some(value=>value.aborted);},throwIfAborted(){for(const value of signals)value.throwIfAborted();}})},retryDelays:[0,200,500,1000,2000],isTransientStatus:status=>[408,425,429,500,502,503,504].includes(status),
  wait:async(ms,current)=>{waits.push(ms);clock+=ms;current.throwIfAborted();},fetch:async(url,options)=>{calls.push({at:clock,options});return new Response(null,{status:statuses(clock,calls.length)});},Error};
 runInNewContext(`${actual}\nthis.retry=fetchWithRetry;`,context);
 return {retry:context.retry,calls,waits,get clock(){return clock;}};
}

test('actual retry helper survives an eight-second NOWAIT holder and stays within its unchanged fifteen-second budget',async()=>{
 const f=virtualRetry(clock=>clock<8000?423:200);const response=await f.retry('https://fixture.invalid',{}, {attemptTimeoutMs:2500,retryBusyLease:true});assert.equal(response.status,200);assert.equal(f.clock,9700);assert.equal(f.calls.length,8);assert.ok(f.waits.every(delay=>delay<=2000));
 const exhausted=virtualRetry(()=>423);await assert.rejects(()=>exhausted.retry('https://fixture.invalid',{}, {retryBusyLease:true}),error=>error.code==='SNAPSHOT_TIMEOUT');assert.ok(exhausted.calls.at(-1).at<15000);assert.equal(exhausted.calls.length,10);assert.ok(exhausted.waits.every(delay=>delay<=2000));
});

test('busy opt-in does not change ordinary five-attempt errors, and unowned 423 responses never retry',async()=>{
 for(const retryBusyLease of [false,true]){const f=virtualRetry(()=>503);assert.equal((await f.retry('https://fixture.invalid',{}, {retryBusyLease})).status,503);assert.equal(f.calls.length,5);assert.equal(f.clock,3700);}
 const plain=virtualRetry(()=>423);assert.equal((await plain.retry('https://fixture.invalid')).status,423);assert.equal(plain.calls.length,1);assert.equal(plain.clock,0);
});
