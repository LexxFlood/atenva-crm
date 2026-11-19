import {isUnknownWebhookPath} from '../src/webhook-paths.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {runInNewContext} from 'node:vm';
import {createSnapshotResponder} from '../deploy/supabase/snapshot-response.js';
import {hydrateDatabaseFile,persistDatabaseSnapshot} from '../src/remote-snapshot.js';

const bytes=Buffer.alloc(712704);bytes.write('SQLite format 3\0');
function fixture(){
 const calls=[],state={version:2,denied:false};
 const client={from:table=>({select:fields=>{const filters=[];const query={eq:(column,value)=>{filters.push([column,value]);return query;},gt:(column,value)=>{filters.push([column,'>',value]);return query;},maybeSingle:async()=>{calls.push({table,fields,filters});if(state.denied)return {error:{message:'denied'}};if(filters.some(f=>f[0]==='lock_token'&&f[1]!=='owned-lease'))return {data:null};return {data:fields==='version'?{version:state.version}:{version:state.version,database_base64:bytes.toString('base64')},error:null};}};return query;}}),rpc:async(name,args)=>{calls.push({name,args});return {data:[{database_base64:bytes.toString('base64')}],error:null};}};
 return {calls,state,client};
}
test('unchanged snapshots revalidate metadata without transferring the database; changed versions load current data',async()=>{
 const f=fixture(),respond=createSnapshotResponder();const same=await respond(f.client,'tenant',new Request('https://snapshot.test',{headers:{'If-None-Match':'"snapshot-2"'}}));
 assert.equal(same.status,304);assert.equal(await same.text(),'');assert.equal(f.calls.length,1);assert.equal(f.calls[0].fields,'version');
 const changed=await respond(f.client,'tenant',new Request('https://snapshot.test',{headers:{'If-None-Match':'"snapshot-1"'}}));
 assert.equal(changed.headers.get('etag'),'"snapshot-2"');assert.deepEqual(Buffer.from(await changed.arrayBuffer()),bytes);assert.equal(f.calls.at(-1).fields,'database_base64,version');
});
test('gzip transport preserves content and lease validation precedes every cached or conditional writer response',async()=>{
 const f=fixture(),respond=createSnapshotResponder();const request=new Request('https://snapshot.test',{headers:{'accept-encoding':'gzip'}});
 const response=await respond(f.client,'tenant',request,'owned-lease');const compressed=Buffer.from(await response.arrayBuffer());
 assert.equal(response.status,200);assert.equal(response.headers.get('content-encoding'),'gzip');assert.ok(compressed.length<bytes.length/10);assert.deepEqual(gunzipSync(compressed),bytes);
 assert.equal(f.calls[0].filters.find(f=>f[0]==='lock_token')[1],'owned-lease');assert.ok(f.calls[0].filters.some(f=>f[0]==='lock_expires_at'&&f[1]==='>'));assert.equal(f.calls[1].name,'read_snapshot_with_lease');
 const bad=await respond(f.client,'tenant',new Request('https://snapshot.test',{headers:{'If-None-Match':'"snapshot-2"'}}),'expired-lease');assert.equal(bad.status,409);
});
test('warm readers and concurrent cold readers share compressed bytes, while new versions and permission errors invalidate reuse',async()=>{
 const f=fixture(),respond=createSnapshotResponder(),request=()=>new Request('https://snapshot.test',{headers:{'accept-encoding':'gzip'}});
 await Promise.all(Array.from({length:12},()=>respond(f.client,'one',request())));
 for(let n=0;n<20;n++)await respond(f.client,'one',request());
 assert.equal(f.calls.filter(c=>c.fields==='database_base64,version').length,1);
 f.state.version=3;assert.equal((await respond(f.client,'one',request())).headers.get('etag'),'"snapshot-3"');assert.equal(f.calls.filter(c=>c.fields==='database_base64,version').length,2);
 f.state.denied=true;assert.equal((await respond(f.client,'one',request())).status,500);
 f.state.denied=false;await respond(f.client,'another',request());assert.equal(f.calls.filter(c=>c.fields==='database_base64,version').length,3);
 const uncached=createSnapshotResponder({maxCacheBytes:1});await uncached(f.client,'small',request());await uncached(f.client,'small',request());assert.equal(f.calls.filter(c=>c.fields==='database_base64,version').length,5);
});
async function withStorage(run){
 const env={...process.env},previous=globalThis.fetch,dir=mkdtempSync(join(tmpdir(),'atenva-transfer-'));Object.assign(process.env,{SUPABASE_SNAPSHOT_URL:'https://snapshot.test',SUPABASE_ANON_KEY:'test',SNAPSHOT_SYNC_KEY:'test'});
 try{await run(dir);}finally{globalThis.fetch=previous;for(const key of ['SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY']){if(env[key]===undefined)delete process.env[key];else process.env[key]=env[key];}rmSync(dir,{recursive:true,force:true});}
}
test('node revalidation preserves permissions and conditionally reads only after acquiring a writer lease',async()=>withStorage(async dir=>{
 let mode='first';const headers=[];globalThis.fetch=async(url,options)=>{headers.push(options.headers);if(mode==='first')return new Response(bytes,{headers:{etag:'"snapshot-1"'}});if(mode==='same')return new Response(null,{status:304,headers:{etag:'"snapshot-1"'}});if(mode==='forbidden')return new Response('{}',{status:403});if(mode==='missing')return new Response('{}',{status:404});return new Response(bytes);};
 const path=join(dir,'db.sqlite');assert.equal(await hydrateDatabaseFile(path),true);mode='same';assert.equal(await hydrateDatabaseFile(path),false);assert.equal(headers.at(-1)['If-None-Match'],'"snapshot-1"');assert.deepEqual(readFileSync(path),bytes);
 mode='forbidden';await assert.rejects(hydrateDatabaseFile(path),error=>error.statusCode===503);mode='recovered';await hydrateDatabaseFile(path);assert.equal(headers.at(-1)['If-None-Match'],undefined);
 mode='first';await hydrateDatabaseFile(path);mode='same';await hydrateDatabaseFile(path,'owned-lease');assert.equal(headers.at(-1)['If-None-Match'],'"snapshot-1"');assert.equal(headers.at(-1)['x-atenva-snapshot-lease'],'owned-lease');
 mode='missing';await assert.rejects(hydrateDatabaseFile(path),error=>error.code==='SNAPSHOT_MISSING');
}));
test('unchanged persistence performs no upload; real changes persist and failed writes cannot mark data as saved',async()=>withStorage(async dir=>{
 const path=join(dir,'db.sqlite'),db={prepare:()=>({get:()=>({busy:0})})};let writes=0,fail=false;
 globalThis.fetch=async(url,options)=>{if(options.method==='PUT'){writes++;return new Response('{}',{status:fail?403:200});}return new Response(bytes);};
 await hydrateDatabaseFile(path);assert.equal(await persistDatabaseSnapshot(path,db),false);assert.equal(writes,0);
 const changed=Buffer.from(bytes);changed[100]=1;writeFileSync(path,changed);assert.equal(await persistDatabaseSnapshot(path,db),true);assert.equal(writes,1);assert.equal(await persistDatabaseSnapshot(path,db),false);assert.equal(writes,1);
 changed[101]=2;writeFileSync(path,changed);fail=true;await assert.rejects(persistDatabaseSnapshot(path,db));fail=false;assert.equal(await persistDatabaseSnapshot(path,db),true);assert.equal(writes,3);
}));
test('quota failures enter a cooldown without importing a substitute database and retry only after that interval',async()=>{
 let available=false,imports=0,reads=0,clock=1000;
 const source=readFileSync(new URL('../entry.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace('export default async function entry','async function entry').replace("import('./server.js')",'loadServer()');
 const scope={URL,isUnknownWebhookPath,Date:{now:()=>clock},process:{env:{}},join,registerBackgroundTask:()=>false,hydrateDatabaseFile:async()=>{reads++;if(!available)throw Object.assign(new Error('quota'),{code:'SNAPSHOT_QUOTA'});},loadServer:async()=>{imports++;return {default:async(req,res)=>{res.writeHead(200,{});res.end('verified');}};},console:{error:()=>{}}};
 runInNewContext(source+'\nthis.run=entry;',scope);const makeResponse=()=>({headersSent:false,writeHead(status,headers){this.status=status;this.headers=headers;},end(body){this.body=body;}});
 const unknown=makeResponse();await scope.run({url:'/api/webhooks/retired-provider'},unknown);assert.equal(unknown.status,404);assert.equal(reads,0);assert.equal(imports,0);
 const failed=makeResponse();await scope.run({},failed);assert.equal(failed.status,503);assert.equal(JSON.parse(failed.body).code,'DATA_SERVICE_RESTRICTED');assert.equal(JSON.parse(failed.body).retryable,false);assert.equal(failed.headers['Retry-After'],'300');assert.equal(imports,0);
 available=true;for(let n=0;n<10;n++)await scope.run({},makeResponse());assert.equal(reads,1);clock+=300001;
 const recovered=makeResponse();await scope.run({},recovered);assert.equal(recovered.status,200);assert.equal(imports,1);assert.equal(reads,2);
});


test('startup reuses the exact downloaded file, while ordinary reads still revalidate remotely',async()=>withStorage(async dir=>{
 let requests=0;globalThis.fetch=async()=>{requests++;return new Response(bytes,{headers:{etag:'"snapshot-1"'}});};const path=join(dir,'startup.db');await hydrateDatabaseFile(path);assert.equal(requests,1);await hydrateDatabaseFile(path,'',{reuseDownloaded:true});assert.equal(requests,1);await hydrateDatabaseFile(path);assert.equal(requests,2);
 const changed=Buffer.from(bytes);changed[101]=9;writeFileSync(path,changed);await hydrateDatabaseFile(path,'',{reuseDownloaded:true});assert.equal(requests,3);assert.deepEqual(readFileSync(path),bytes);
}));

test('confirmed writes and no-op writes keep conditional versions; unpersisted writes discard them',async()=>withStorage(async dir=>{
 const {withSynchronizedDatabase}=await import('../src/remote-snapshot.js');const path=join(dir,'versions.db'),database={prepare:()=>({get:()=>({busy:0})})};let remote=Buffer.from(bytes),version=1,downloads=0;const sent=[];
 globalThis.fetch=async(url,options={})=>{
  if(options.method==='POST')return Response.json({lease:'verified-lease'});
  if(options.method==='DELETE')return Response.json({released:true});
  if(options.method==='PUT'){remote=Buffer.from(options.body);version++;return Response.json({version});}
  const etag=`"snapshot-${version}"`;sent.push(options.headers['If-None-Match']);if(options.headers['If-None-Match']===etag)return new Response(null,{status:304,headers:{etag}});downloads++;return new Response(remote,{headers:{etag}});
 };
 const reload=token=>hydrateDatabaseFile(path,token);await reload();
 await withSynchronizedDatabase({write:true,reload},()=>persistDatabaseSnapshot(path,database));await withSynchronizedDatabase({reload},()=>true);assert.equal(downloads,1);assert.equal(sent.at(-1),'"snapshot-1"');
 await withSynchronizedDatabase({write:true,reload},()=>{const changed=Buffer.from(remote);changed[100]=4;writeFileSync(path,changed);return persistDatabaseSnapshot(path,database);});await withSynchronizedDatabase({reload},()=>true);assert.equal(downloads,1);assert.equal(sent.at(-1),'"snapshot-2"');
 await assert.rejects(()=>withSynchronizedDatabase({write:true,reload},()=>{const changed=Buffer.from(remote);changed[101]=5;writeFileSync(path,changed);throw Error('unsaved');}),/unsaved/);await withSynchronizedDatabase({reload},()=>true);assert.equal(downloads,2);assert.equal(sent.at(-1),undefined);assert.deepEqual(readFileSync(path),remote);
}));

test('Oracle write acknowledgements produce the exact next conditional ETag',async()=>withStorage(async dir=>{
 const {createHash}=await import('node:crypto');const previous=[process.env.ORACLE_SNAPSHOT_URL,process.env.ORACLE_SNAPSHOT_KEY];Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'https://oracle.invalid/snapshot',ORACLE_SNAPSHOT_KEY:'oracle-test-key-at-least-32-characters'});
 try{
  const path=join(dir,'oracle.db'),database={prepare:()=>({get:()=>({busy:0})})};let remote=Buffer.from(bytes),version=1,lastTag,downloads=0;
  const etag=()=>`"snapshot-${version}-${createHash('sha256').update(remote).digest('hex').slice(0,16)}"`;
  globalThis.fetch=async(url,options)=>{if(options.method==='PUT'){remote=Buffer.from(options.body);version++;return Response.json({version});}lastTag=options.headers['If-None-Match'];if(lastTag===etag())return new Response(null,{status:304,headers:{etag:etag()}});downloads++;return new Response(remote,{headers:{etag:etag()}});};
  await hydrateDatabaseFile(path);const changed=Buffer.from(remote);changed[100]=8;writeFileSync(path,changed);await persistDatabaseSnapshot(path,database);await hydrateDatabaseFile(path);assert.equal(lastTag,etag());assert.equal(downloads,1);
 }finally{for(const [index,key] of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY'].entries()){if(previous[index]===undefined)delete process.env[key];else process.env[key]=previous[index];}}
}));
