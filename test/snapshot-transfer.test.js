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
 const scope={Date:{now:()=>clock},process:{env:{}},join,registerBackgroundTask:()=>false,hydrateDatabaseFile:async()=>{reads++;if(!available)throw Object.assign(new Error('quota'),{code:'SNAPSHOT_QUOTA'});},loadServer:async()=>{imports++;return {default:async(req,res)=>{res.writeHead(200,{});res.end('verified');}};},console:{error:()=>{}}};
 runInNewContext(source+'\nthis.run=entry;',scope);const makeResponse=()=>({headersSent:false,writeHead(status,headers){this.status=status;this.headers=headers;},end(body){this.body=body;}});
 const failed=makeResponse();await scope.run({},failed);assert.equal(failed.status,503);assert.equal(JSON.parse(failed.body).code,'DATA_SERVICE_RESTRICTED');assert.equal(JSON.parse(failed.body).retryable,false);assert.equal(failed.headers['Retry-After'],'300');assert.equal(imports,0);
 available=true;for(let n=0;n<10;n++)await scope.run({},makeResponse());assert.equal(reads,1);clock+=300001;
 const recovered=makeResponse();await scope.run({},recovered);assert.equal(recovered.status,200);assert.equal(imports,1);assert.equal(reads,2);
});

