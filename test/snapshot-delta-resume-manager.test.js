import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {snapshotBlocks,deltaBlockBytes,deltaMaxBytes} from '../src/snapshot-delta.js';
const directory=mkdtempSync(join(tmpdir(),'atenva-delta-resume-')),fetchBefore=globalThis.fetch;
const keys=['ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY','SNAPSHOT_COMPANY','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY'],envBefore=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
after(()=>{globalThis.fetch=fetchBefore;for(const key of keys)envBefore[key]===undefined?delete process.env[key]:process.env[key]=envBefore[key];rmSync(directory,{recursive:true,force:true});});
function sqliteBytes(){const file=join(directory,`${randomUUID()}.sqlite`),db=new DatabaseSync(file);try{db.exec('CREATE TABLE payload(data BLOB)');db.prepare('INSERT INTO payload VALUES(?)').run(randomBytes(deltaBlockBytes*5));}finally{db.close();}return readFileSync(file);}
async function fixture(){
 Object.assign(process.env,{ATENVA_SNAPSHOT_PROVIDER:'supabase-delta',SUPABASE_DELTA_URL:'https://delta-resume.invalid/snapshot',SUPABASE_ANON_KEY:'sb_publishable_resume_fixture',SNAPSHOT_SYNC_KEY:'synthetic-resume-key-longer-than-thirty-two',SNAPSHOT_COMPANY:'resume-one'});delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;
 const adapter=await import(`../src/remote-snapshot.js?resume=${randomUUID()}`),file=join(directory,`${randomUUID()}.worker`),objects=new Map(),requests=[];
 let target,head,version=0,heads=0,blockCalls=0,failAt=2,corruptNext=false,replacements=0;
 const replace=source=>{target=source;const split=snapshotBlocks(source);for(const[hash,block]of split.blocks)objects.set(hash,block);head={...split.manifest,version:++version};};replace(sqliteBytes());
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(input);assert.ok(['delta-resume.invalid','delta-resume-other.invalid'].includes(url.hostname));assert.equal(options.headers['x-atenva-sync-key'],process.env.SNAPSHOT_SYNC_KEY);assert.equal(url.searchParams.get('company'),process.env.SNAPSHOT_COMPANY);
  const action=url.searchParams.get('action')||'head';
  if(action==='head'){heads++;return Response.json({...head,etag:`"delta-${head.version}-${head.sha256.slice(0,16)}"`});}
  assert.equal(action,'blocks');assert.equal(options.headers.accept,'application/octet-stream');const hashes=JSON.parse(options.body);requests.push(hashes);blockCalls++;
  if(blockCalls===failAt)return Response.json({error:'injected interrupted frame'},{status:400});
  const body=Buffer.concat(hashes.map(hash=>{assert.ok(objects.has(hash),'requested a known fixture hash');return objects.get(hash);}));
  if(corruptNext){corruptNext=false;body[100]^=1;}
  return new Response(body,{headers:{'content-type':'application/octet-stream'}});
 };
 const hydrate=(path=file)=>adapter.hydrateDatabaseFile(path,'',{beforeReplace:()=>replacements++});
 return {file,requests,hydrate,replace,get target(){return target;},get head(){return head;},set head(value){head=value;},get heads(){return heads;},get blockCalls(){return blockCalls;},set failAt(value){failAt=value;},set corruptNext(value){corruptNext=value;},get replacements(){return replacements;}};
}

test('an interrupted cold restore resumes verified frames after a fresh authenticated head without replacing a partial database',async()=>{
 const f=await fixture(),old=sqliteBytes();writeFileSync(f.file,old);
 await assert.rejects(f.hydrate(),error=>error.code==='SNAPSHOT_UNAVAILABLE');assert.deepEqual(readFileSync(f.file),old);assert.equal(f.replacements,0);const completed=f.requests[0],offset=f.requests.length;
 f.failAt=null;assert.equal(await f.hydrate(),true);assert.equal(f.heads,2);assert.ok(f.requests.slice(offset).flat().every(hash=>!completed.includes(hash)));assert.deepEqual(readFileSync(f.file),f.target);assert.equal(f.replacements,1);
});

test('repeated failures still make bounded verified progress instead of restarting the same first frame',async()=>{
 const f=await fixture();let attempts=0;
 for(;attempts<10;attempts++){
  f.failAt=f.blockCalls+2;
  try{await f.hydrate();break;}catch(error){assert.equal(error.code,'SNAPSHOT_UNAVAILABLE');assert.equal(f.replacements,0);}
 }
 assert.ok(attempts>0&&attempts<10);assert.equal(f.heads,attempts+1);assert.deepEqual(readFileSync(f.file),f.target);assert.equal(f.replacements,1);const successfulFrames=f.requests.filter((_,index)=>index%2===0).flat();assert.equal(new Set(successfulFrames).size,successfulFrames.length);
});

test('a newer head keeps only still-referenced verified chunks and downloads the changed chunk',async()=>{
 const f=await fixture();f.failAt=3;await assert.rejects(f.hydrate());const retained=f.requests.slice(0,2).flat(),changed=Buffer.from(f.target);changed[deltaBlockBytes+123]^=1;f.replace(changed);const offset=f.requests.length;f.failAt=null;
 await f.hydrate();const requested=f.requests.slice(offset).flat();assert.ok(!requested.includes(retained[0]));assert.ok(!requested.includes(retained[1]));assert.ok(requested.includes(f.head.hashes[1]));assert.deepEqual(readFileSync(f.file),changed);
});

test('partial chunks never cross file, endpoint, company or credential identities',async()=>{
 for(const scope of ['file','endpoint','company','key','anon']){
  const f=await fixture();await assert.rejects(f.hydrate());const first=f.requests[0],offset=f.requests.length;let file=f.file;
  if(scope==='file')file=join(directory,`${randomUUID()}.other-worker`);
  if(scope==='endpoint')process.env.SUPABASE_DELTA_URL='https://delta-resume-other.invalid/snapshot';
  if(scope==='company')process.env.SNAPSHOT_COMPANY='resume-two';
  if(scope==='key')process.env.SNAPSHOT_SYNC_KEY='another-synthetic-resume-key-long-enough';
  if(scope==='anon')process.env.SUPABASE_ANON_KEY='sb_publishable_other_fixture';
  f.failAt=null;await f.hydrate(file);assert.deepEqual(f.requests[offset],first,scope);assert.deepEqual(readFileSync(file),f.target);
 }
});

test('LRU context count and the aggregate manifest reservation bound partial retention',async()=>{
 for(const reserveLarge of [false,true]){
  const f=await fixture();if(reserveLarge){const size=Math.floor(deltaMaxBytes*.6),count=Math.ceil(size/deltaBlockBytes);f.head={version:1,size,sha256:createHash('sha256').update('partial budget fixture').digest('hex'),hashes:[...f.head.hashes.slice(0,2),...Array.from({length:count-2},(_,n)=>createHash('sha256').update(`unused fixture block ${n}`).digest('hex'))]};}
  const files=Array.from({length:reserveLarge?2:3},()=>join(directory,`${randomUUID()}.bounded-worker`));
  for(const file of files){f.failAt=f.blockCalls+2;await assert.rejects(f.hydrate(file));}
  const offset=f.requests.length;f.failAt=f.blockCalls+2;await assert.rejects(f.hydrate(files[0]));assert.deepEqual(f.requests[offset],f.head.hashes.slice(0,1),reserveLarge?'aggregate byte reservation evicts old scope':'two-scope LRU evicts old scope');
 }
});

test('corrupt frames and a bad whole-file hash never become a restored SQLite file',async()=>{
 const f=await fixture(),old=sqliteBytes();writeFileSync(f.file,old);f.failAt=null;f.corruptNext=true;await assert.rejects(f.hydrate(),/Checksum/);assert.deepEqual(readFileSync(f.file),old);const first=f.requests[0],offset=f.requests.length;
 const correct=f.head;f.head={...correct,sha256:'f'.repeat(64)};await assert.rejects(f.hydrate(),/Checksum/);assert.deepEqual(f.requests[offset],first);assert.equal(f.replacements,0);assert.deepEqual(readFileSync(f.file),old);
 f.head=correct;await f.hydrate();assert.deepEqual(readFileSync(f.file),f.target);assert.equal(f.replacements,1);
});
