import test,{after} from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {snapshotBlocks,deltaBlockBytes} from '../src/snapshot-delta.js';
const root=mkdtempSync(join(tmpdir(),'atenva-baseline-gate-')),fetchBefore=globalThis.fetch;
const keys=['ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY','SNAPSHOT_COMPANY','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY'],envBefore=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
after(()=>{globalThis.fetch=fetchBefore;for(const key of keys)envBefore[key]===undefined?delete process.env[key]:process.env[key]=envBefore[key];rmSync(root,{recursive:true,force:true});});
function bytes(length=deltaBlockBytes*3){const file=join(root,`${randomUUID()}.sqlite`),db=new DatabaseSync(file);try{db.exec('CREATE TABLE payload(data BLOB)');db.prepare('INSERT INTO payload VALUES(?)').run(randomBytes(length));}finally{db.close();}return readFileSync(file);}
async function fixture({protocol=true}={}){
 Object.assign(process.env,{ATENVA_SNAPSHOT_PROVIDER:'supabase-delta',SUPABASE_DELTA_URL:'https://baseline-gate.invalid/snapshot',SUPABASE_ANON_KEY:'sb_publishable_baseline_fixture',SNAPSHOT_SYNC_KEY:'synthetic-baseline-fixture-key-long-enough',SNAPSHOT_COMPANY:'baseline-fixture'});delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;
 const adapter=await import(`../src/remote-snapshot.js?baseline-gate=${randomUUID()}`),file=join(root,`${randomUUID()}.worker`),blocks=new Map(),baselines=new Map(),calls={head:0,prepare:0,baseline:0,blocks:0,replaced:0,acquire:0,release:0};
 let head,target,status=202,responseHead=null,failBlockAt=null;const replace=(value,version=(head?.version||6)+1)=>{target=value;const split=snapshotBlocks(value);for(const[key,block]of split.blocks)blocks.set(key,block);head={...split.manifest,version,baseline:null};};replace(bytes());
 function ready(value=head){return {...value,baseline:{size:value.size,sha256:value.sha256,hashes:[...value.hashes],version:value.version,cachedAt:new Date().toISOString(),source:'cache'},etag:`"delta-${value.version}-${value.sha256.slice(0,16)}"`};}
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input),action=url.searchParams.get('action')||'head';assert.equal(options.headers['x-atenva-sync-key'],process.env.SNAPSHOT_SYNC_KEY);assert.equal(url.searchParams.get('company'),process.env.SNAPSHOT_COMPANY);assert.ok(['baseline-gate.invalid','baseline-gate-other.invalid'].includes(url.hostname));
  if(action==='acquire'){calls.acquire++;return Response.json({lease:randomUUID(),version:head.version,head,lease_until:new Date(Date.now()+300000).toISOString()},{headers:protocol?{'x-atenva-baseline-warm':'v1'}:{}});}
  if(action==='release'){calls.release++;return Response.json({released:true});}
  if(action==='head'){calls.head++;return Response.json({...head,etag:`"delta-${head.version}-${head.sha256.slice(0,16)}"`},{headers:protocol?{'x-atenva-baseline-warm':'v1'}:{}});}
  if(action==='prepare-baseline'){
   calls.prepare++;assert.equal(options.method,'POST');const payload=JSON.parse(options.body);assert.deepEqual(Object.keys(payload).sort(),['sha256','size','version']);assert.equal(payload.version,head.version);assert.equal(payload.sha256,head.sha256);assert.equal(payload.size,head.size);
   if(status===200){const output=typeof responseHead==='function'?responseHead(head):responseHead||ready();if(output?.baseline?.sha256===head.sha256)baselines.set(head.sha256,target);return Response.json(output);}
   return Response.json({state:'warming',code:status===404?'PGRST202':undefined},{status});
  }
  if(action==='baseline'){calls.baseline++;const body=baselines.get(head.baseline?.sha256)||baselines.get((responseHead||{}).baseline?.sha256)||baselines.get(head.sha256);assert.ok(body,'private baseline exists');return new Response(body);}
  assert.equal(action,'blocks');calls.blocks++;if(calls.blocks===failBlockAt)return Response.json({error:'injected failure'},{status:400});
  const hashes=JSON.parse(options.body);return new Response(Buffer.concat(hashes.map(hash=>{assert.ok(blocks.has(hash));return blocks.get(hash);})),{headers:{'content-type':'application/octet-stream'}});
 };
 const hydrate=(path=file)=>adapter.hydrateDatabaseFile(path,'',{beforeReplace:()=>calls.replaced++});
 return {file,adapter,calls,hydrate,replace,ready,baselines,get head(){return head;},set head(value){head=value;},get target(){return target;},set status(value){status=value;},set responseHead(value){responseHead=value;},set protocol(value){protocol=value;},set failBlockAt(value){failBlockAt=value;}};
}

test('202 or423 keeps cold readers out of PG bulk restore and leaves their local SQLite untouched',async()=>{
 for(const status of [202,423]){const f=await fixture(),old=bytes();writeFileSync(f.file,old);f.status=status;await assert.rejects(f.hydrate(),error=>error.code==='SNAPSHOT_WARMING'&&error.statusCode===503&&error.retryAfter===10);assert.equal(f.calls.prepare,1);assert.equal(f.calls.blocks,0);assert.equal(f.calls.baseline,0);assert.equal(f.calls.replaced,0);assert.deepEqual(readFileSync(f.file),old);}
});
test('a later ready reply restores the fresh private baseline with zero foreground PG blocks',async()=>{
 const f=await fixture();await assert.rejects(f.hydrate(),error=>error.code==='SNAPSHOT_WARMING');f.status=200;await f.hydrate();assert.equal(f.calls.head,2);assert.equal(f.calls.prepare,2);assert.equal(f.calls.baseline,1);assert.equal(f.calls.blocks,0);assert.deepEqual(readFileSync(f.file),f.target);
});
test('an exact legacy baseline with null optional metadata is accepted only against the current full digest',async()=>{
 const f=await fixture();f.status=200;f.responseHead=h=>({...f.ready(h),baseline:{size:h.size,sha256:h.sha256,version:null,hashes:null,cachedAt:null,source:'legacy'}});await f.hydrate();assert.equal(f.calls.prepare,1);assert.equal(f.calls.baseline,1);assert.equal(f.calls.blocks,0);assert.deepEqual(readFileSync(f.file),f.target);
});
test('a newer prepared head requires its latest digest instead of the initial snapshot',async()=>{
 const f=await fixture(),initial=f.target,newer=bytes();f.status=200;f.responseHead=()=>{f.replace(newer,8);return f.ready();};await f.hydrate();assert.equal(f.calls.blocks,0);assert.deepEqual(readFileSync(f.file),newer);assert.notDeepEqual(readFileSync(f.file),initial);
});
test('rollback, same-version mutation, malformed metadata and403 fail closed without PG fallback',async()=>{
 for(const response of [h=>({...h,version:h.version-1}),h=>({...h,sha256:'f'.repeat(64)}),()=>({head:{}}),h=>({...h,baseline:{size:h.size,sha256:h.sha256,version:999}})]){const f=await fixture(),old=bytes();writeFileSync(f.file,old);f.status=200;f.responseHead=response;await assert.rejects(f.hydrate());assert.equal(f.calls.blocks,0);assert.equal(f.calls.baseline,0);assert.deepEqual(readFileSync(f.file),old);}
 const denied=await fixture();denied.status=403;await assert.rejects(denied.hydrate(),error=>error.code==='SNAPSHOT_UNAVAILABLE');assert.equal(denied.calls.blocks,0);
});
test('old protocol and missing feature responses preserve the compatible read path',async()=>{
 for(const status of [null,404,405]){const f=await fixture({protocol:status!==null});if(status)f.status=status;await f.hydrate();assert.equal(f.calls.prepare,status===null?0:1);assert.ok(f.calls.blocks>0);assert.deepEqual(readFileSync(f.file),f.target);}
});
test('an exact baseline needs no prepare and a verified warm context bypasses the cold gate',async()=>{
 const f=await fixture();f.head=f.ready();f.baselines.set(f.head.sha256,f.target);await f.hydrate();assert.equal(f.calls.prepare,0);assert.equal(f.calls.blocks,0);
 const changed=Buffer.from(f.target);changed[deltaBlockBytes+100]^=1;f.replace(changed,8);await f.hydrate();assert.equal(f.calls.prepare,0);assert.equal(f.calls.blocks,1);assert.deepEqual(readFileSync(f.file),changed);
});
test('full caches do not bypass cold preparation in another file, endpoint, company or credential scope',async()=>{
 for(const scope of ['file','endpoint','company','key','anon']){const f=await fixture();f.status=200;await f.hydrate();f.status=202;let path=f.file;if(scope==='file')path=join(root,`${randomUUID()}.other`);if(scope==='endpoint')process.env.SUPABASE_DELTA_URL='https://baseline-gate-other.invalid/snapshot';if(scope==='company')process.env.SNAPSHOT_COMPANY='baseline-other';if(scope==='key')process.env.SNAPSHOT_SYNC_KEY='another-synthetic-baseline-key-long-enough';if(scope==='anon')process.env.SUPABASE_ANON_KEY='sb_publishable_another_baseline_fixture';await assert.rejects(f.hydrate(path),error=>error.code==='SNAPSHOT_WARMING');assert.equal(f.calls.prepare,2);assert.equal(f.calls.blocks,0);}
});
test('partial progress still waits for the shared warmer then prefers its ready baseline',async()=>{
 const f=await fixture({protocol:false});f.failBlockAt=2;await assert.rejects(f.hydrate());const calls=f.calls.blocks;f.protocol=true;await assert.rejects(f.hydrate(),error=>error.code==='SNAPSHOT_WARMING');assert.equal(f.calls.blocks,calls);f.status=200;await f.hydrate();assert.equal(f.calls.blocks,calls);assert.equal(f.calls.baseline,1);assert.deepEqual(readFileSync(f.file),f.target);
});
test('heads above50MB bypass this optional baseline feature without allocating an oversized baseline',async()=>{
 const f=await fixture(),size=50_000_001,count=Math.ceil(size/deltaBlockBytes);f.head={version:7,size,sha256:'a'.repeat(64),hashes:Array.from({length:count},(_,n)=>createHash('sha256').update(`large fixture ${n}`).digest('hex'))};f.failBlockAt=1;await assert.rejects(f.hydrate());assert.equal(f.calls.prepare,0);assert.equal(f.calls.blocks,1);assert.equal(f.calls.replaced,0);
});
test('a recent older baseline with enough matching blocks still restores the latest changed data',async()=>{
 const f=await fixture(),old=bytes(deltaBlockBytes*20);f.replace(old,7);const baseline={...f.head,cachedAt:new Date().toISOString(),source:'cache'},updated=Buffer.from(old);updated[deltaBlockBytes+100]^=1;f.replace(updated,8);f.head={...f.head,baseline};f.baselines.set(baseline.sha256,old);f.status=200;f.responseHead=f.head;
 await f.hydrate();assert.equal(f.calls.prepare,1);assert.equal(f.calls.baseline,1);assert.equal(f.calls.blocks,1);assert.deepEqual(readFileSync(f.file),updated);
});
test('a cold writer propagates the warm capability from acquire and releases its lease while preparation is pending',async()=>{
 const f=await fixture();let callbacks=0;await assert.rejects(()=>f.adapter.withSynchronizedDatabase({write:true,reload:token=>f.adapter.hydrateDatabaseFile(f.file,token)},()=>callbacks++),error=>error.code==='SNAPSHOT_WARMING');assert.equal(callbacks,0);assert.equal(f.calls.acquire,1);assert.equal(f.calls.release,1);assert.equal(f.calls.head,0);assert.equal(f.calls.prepare,1);assert.equal(f.calls.blocks,0);
});
