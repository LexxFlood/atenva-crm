import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {snapshotBlocks,deltaBlockBytes} from '../src/snapshot-delta.js';

const contextKey=Symbol.for('@vercel/request-context');
async function fixture(t,{status=202,background=true}={}){
 const directory=mkdtempSync(join(tmpdir(),'atenva-old-baseline-')),path=join(directory,'source.sqlite'),local=join(directory,'local.sqlite');
 let db=new DatabaseSync(path);db.exec('CREATE TABLE fixture(value TEXT,payload BLOB)');db.prepare('INSERT INTO fixture VALUES(?,?)').run('old',randomBytes(deltaBlockBytes*4));db.close();
 const baselineBytes=readFileSync(path),old=snapshotBlocks(baselineBytes),currentBytes=Buffer.from(baselineBytes);currentBytes[deltaBlockBytes+100]^=1;
 const current=snapshotBlocks(currentBytes),baseline={...old.manifest,version:10,cachedAt:'2001-01-01T00:00:00.000Z',source:'cache'};
 let head={...current.manifest,version:25,baseline},baselineBody=baselineBytes,blockFailure=false,headDenied=false,prepareGate=null;
 const blocks=new Map(current.blocks),calls={head:0,baseline:0,prepare:0,blocks:[],replace:0},tasks=[];
 const names=['ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY','SNAPSHOT_COMPANY','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY'];
 const before=Object.fromEntries(names.map(name=>[name,process.env[name]])),originalFetch=globalThis.fetch,originalContext=globalThis[contextKey];
 Object.assign(process.env,{ATENVA_SNAPSHOT_PROVIDER:'supabase-delta',SUPABASE_DELTA_URL:'https://old-baseline.invalid/snapshot',SUPABASE_ANON_KEY:'sb_publishable_old_baseline_fixture',SNAPSHOT_SYNC_KEY:'synthetic-old-baseline-key-long-enough',SNAPSHOT_COMPANY:'baseline-reuse-one'});delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;
 if(background)globalThis[contextKey]={get:()=>({waitUntil:promise=>tasks.push(promise)})};else delete globalThis[contextKey];
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input),action=url.searchParams.get('action')||'head';assert.ok(['old-baseline.invalid','other-baseline.invalid'].includes(url.hostname));
  if(action==='head'){calls.head++;if(headDenied)return Response.json({error:'synthetic forbidden'},{status:403});return Response.json(head,{headers:{'x-atenva-baseline-warm':'v1'}});}
  assert.equal(options.headers['x-atenva-sync-key'],'synthetic-old-baseline-key-long-enough');assert.equal(url.searchParams.get('company'),'baseline-reuse-one');
  if(action==='prepare-baseline'){calls.prepare++;assert.deepEqual(JSON.parse(options.body),{version:head.version,sha256:head.sha256,size:head.size});if(prepareGate)await prepareGate.promise;return Response.json({state:'warming'},{status});}
  if(action==='baseline'){calls.baseline++;return new Response(baselineBody);}
  assert.equal(action,'blocks');const hashes=JSON.parse(options.body);calls.blocks.push(...hashes);if(blockFailure)return Response.json({error:'synthetic block failure'},{status:400});
  return new Response(Buffer.concat(hashes.map(hash=>blocks.get(hash))),{headers:{'content-type':'application/octet-stream'}});
 };
 const adapter=await import(`../src/remote-snapshot.js?baseline-reuse=${randomUUID()}`);
 const hydrate=()=>adapter.hydrateDatabaseFile(local,'',{beforeReplace:()=>calls.replace++});
 t.after(async()=>{prepareGate?.resolve();await Promise.allSettled(tasks);globalThis.fetch=originalFetch;originalContext===undefined?delete globalThis[contextKey]:globalThis[contextKey]=originalContext;for(const name of names)before[name]===undefined?delete process.env[name]:process.env[name]=before[name];rmSync(directory,{recursive:true,force:true});});
 return {local,baselineBytes,currentBytes,baseline,current,calls,tasks,hydrate,get head(){return head;},set head(value){head=value;},set baselineBody(value){baselineBody=value;},set blockFailure(value){blockFailure=value;},set headDenied(value){headDenied=value;},set prepareGate(value){prepareGate=value;}};
}

test('old baselines below ninety-percent coverage restore the current head immediately while background preparation reports 202 or423',async t=>{
 for(const status of [202,423])await t.test(String(status),async sub=>{
  const f=await fixture(sub,{status});const matching=f.head.hashes.filter(hash=>f.baseline.hashes.includes(hash));assert.ok(matching.length>0);assert.ok(matching.length/f.head.hashes.length<.9);
  await f.hydrate();await Promise.all(f.tasks);assert.equal(f.calls.prepare,1);assert.equal(f.tasks.length,1);assert.equal(f.calls.baseline,1);assert.equal(f.calls.blocks.length,1);assert.equal(f.calls.replace,1);assert.deepEqual(readFileSync(f.local),f.currentBytes);assert.notDeepEqual(readFileSync(f.local),f.baselineBytes);assert.equal(snapshotBlocks(readFileSync(f.local)).manifest.sha256,f.head.sha256);
 });
});

test('a slow refresh stays registered with waitUntil without delaying the foreground restore',async t=>{
 const f=await fixture(t),gate=Promise.withResolvers();f.prepareGate=gate;let finished=false;
 await f.hydrate();assert.equal(f.tasks.length,1);f.tasks[0].then(()=>{finished=true;});await Promise.resolve();assert.equal(finished,false);assert.deepEqual(readFileSync(f.local),f.currentBytes);
 gate.resolve();await f.tasks[0];assert.equal(finished,true);
});

test('verified old baseline reuse works without a background runtime and never fires an untracked refresh',async t=>{
 const f=await fixture(t,{background:false});f.head={...f.head,baseline:{...f.baseline,cachedAt:null}};
 await f.hydrate();assert.equal(f.calls.prepare,0);assert.equal(f.tasks.length,0);assert.equal(f.calls.blocks.length,1);assert.deepEqual(readFileSync(f.local),f.currentBytes);
});

test('a runtime that refuses background registration cannot start an untracked refresh or block verified restoration',async t=>{
 const f=await fixture(t);globalThis[contextKey]={get:()=>({waitUntil(){throw Error('synthetic closed runtime');}})};
 await f.hydrate();assert.equal(f.calls.prepare,0);assert.equal(f.calls.blocks.length,1);assert.deepEqual(readFileSync(f.local),f.currentBytes);
});

test('zero-overlap, future, and malformed older baselines retain the cold gate and cannot replace local SQLite',async t=>{
 for(const change of ['zero-overlap','future','hashes','size','digest'])await t.test(change,async sub=>{
  const f=await fixture(sub);const previous=Buffer.from(f.baselineBytes);writeFileSync(f.local,previous);
  const bad={...f.baseline};if(change==='zero-overlap')bad.hashes=bad.hashes.map(()=> 'f'.repeat(64));if(change==='future')bad.version=f.head.version+1;if(change==='hashes')bad.hashes=null;if(change==='size')bad.size=-1;if(change==='digest')bad.sha256='invalid';f.head={...f.head,baseline:bad};
  await assert.rejects(f.hydrate(),error=>error.code==='SNAPSHOT_WARMING');assert.equal(f.tasks.length,0);assert.equal(f.calls.prepare,1);assert.equal(f.calls.baseline,0);assert.equal(f.calls.blocks.length,0);assert.equal(f.calls.replace,0);assert.deepEqual(readFileSync(f.local),previous);
 });
});

test('corrupt old baseline bytes recover only from the authoritative blocks, with the current full digest still required',async t=>{
 const f=await fixture(t);const corrupt=Buffer.from(f.baselineBytes);corrupt[deltaBlockBytes*2+100]^=1;f.baselineBody=corrupt;
 await f.hydrate();assert.equal(f.calls.baseline,1);assert.equal(f.calls.blocks.length,new Set(f.head.hashes).size);assert.deepEqual(readFileSync(f.local),f.currentBytes);
});

test('a refreshed private baseline pointer returning the exact current file skips PG despite older size metadata',async t=>{
 const f=await fixture(t),next=join(f.local+'.advanced');writeFileSync(next,f.currentBytes);
 const db=new DatabaseSync(next);try{db.prepare('INSERT INTO fixture VALUES(?,?)').run('new row',randomBytes(16384));}finally{db.close();}
 const nextBytes=readFileSync(next),nextManifest=snapshotBlocks(nextBytes).manifest;assert.notEqual(nextBytes.length,f.baseline.size);assert.ok(nextManifest.hashes.some(hash=>f.baseline.hashes.includes(hash)));
 // HEAD still describes the older valid baseline, but its private Storage
 // pointer advances to the current complete SQLite before the download.
 f.head={...nextManifest,version:f.head.version+1,baseline:f.baseline};f.baselineBody=nextBytes;
 await f.hydrate();assert.equal(f.calls.baseline,1);assert.equal(f.calls.blocks.length,0);assert.deepEqual(readFileSync(f.local),nextBytes);assert.equal(snapshotBlocks(readFileSync(f.local)).manifest.sha256,f.head.sha256);
});

test('a missing required current block never replaces local state with the old baseline',async t=>{
 const f=await fixture(t);writeFileSync(f.local,f.baselineBytes);f.blockFailure=true;
 await assert.rejects(f.hydrate());assert.equal(f.calls.replace,0);assert.equal(f.calls.blocks.length,1);assert.deepEqual(readFileSync(f.local),f.baselineBytes);
 f.blockFailure=false;await f.hydrate();assert.equal(f.calls.blocks.length,2,'retry retains the verified baseline blocks');assert.deepEqual(readFileSync(f.local),f.currentBytes);
});

test('fresh head authorization is mandatory even with a complete local cache and another credential or company scope',async t=>{
 for(const scope of ['key','company','endpoint'])await t.test(scope,async sub=>{
  const f=await fixture(sub);await f.hydrate();await Promise.all(f.tasks);const before=readFileSync(f.local),reads=f.calls.head;
  if(scope==='key')process.env.SNAPSHOT_SYNC_KEY='different-synthetic-key-long-enough';if(scope==='company')process.env.SNAPSHOT_COMPANY='another-company';if(scope==='endpoint')process.env.SUPABASE_DELTA_URL='https://other-baseline.invalid/snapshot';f.headDenied=true;
  await assert.rejects(f.hydrate(),error=>error.code==='SNAPSHOT_UNAVAILABLE');assert.equal(f.calls.head,reads+1);assert.equal(f.calls.replace,1);assert.deepEqual(readFileSync(f.local),before);
 });
});
