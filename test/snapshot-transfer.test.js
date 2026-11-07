import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {runInNewContext} from 'node:vm';
import {snapshotResponse} from '../deploy/supabase/snapshot-response.js';
import {hydrateDatabaseFile} from '../src/remote-snapshot.js';

const bytes=Buffer.alloc(712704);bytes.write('SQLite format 3\0');
function fixture(version=2){
 const calls=[];return {calls,client:{from:table=>({select:fields=>({eq:(column,value)=>({maybeSingle:async()=>{calls.push({table,fields,column,value});return {data:fields==='version'?{version}:{version,database_base64:bytes.toString('base64')},error:null};}})})}),rpc:async(name,args)=>{calls.push({name,args});return {data:[{database_base64:bytes.toString('base64')}],error:null};}}};
}
test('unchanged snapshot reads verify the remote version without transferring the database; a changed version loads current data',async()=>{
 const f=fixture();const same=await snapshotResponse(f.client,'tenant',new Request('https://snapshot.test',{headers:{'If-None-Match':'"snapshot-2"'}}));
 assert.equal(same.status,304);assert.equal(await same.text(),'');assert.equal(f.calls.length,1);assert.equal(f.calls[0].fields,'version');
 const changed=await snapshotResponse(f.client,'tenant',new Request('https://snapshot.test',{headers:{'If-None-Match':'"snapshot-1"'}}));
 assert.equal(changed.headers.get('etag'),'"snapshot-2"');assert.deepEqual(Buffer.from(await changed.arrayBuffer()),bytes);assert.equal(f.calls.at(-1).fields,'database_base64,version');
});
test('snapshot transport compresses full downloads and never uses an ETag in place of lease validation',async()=>{
 const f=fixture();const response=await snapshotResponse(f.client,'tenant',new Request('https://snapshot.test',{headers:{'accept-encoding':'gzip','If-None-Match':'"snapshot-2"'}}),'owned-lease');
 const compressed=Buffer.from(await response.arrayBuffer());assert.equal(response.status,200);assert.equal(response.headers.get('content-encoding'),'gzip');assert.ok(compressed.length<bytes.length/10);assert.deepEqual(gunzipSync(compressed),bytes);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].name,'read_snapshot_with_lease');assert.equal(f.calls[0].args.p_lease_token,'owned-lease');
});
test('node revalidation handles 304 and invalidates cached versions after permission failure or leased writes',async()=>{
 const env={...process.env},previous=globalThis.fetch,dir=mkdtempSync(join(tmpdir(),'atenva-transfer-'));Object.assign(process.env,{SUPABASE_SNAPSHOT_URL:'https://snapshot.test',SUPABASE_ANON_KEY:'test',SNAPSHOT_SYNC_KEY:'test'});
 let mode='first';const headers=[];globalThis.fetch=async(url,options)=>{headers.push(options.headers);if(mode==='first')return new Response(bytes,{headers:{etag:'"snapshot-1"'}});if(mode==='same')return new Response(null,{status:304,headers:{etag:'"snapshot-1"'}});if(mode==='forbidden')return new Response('{}',{status:403});return new Response(bytes);};
 try{const path=join(dir,'db.sqlite');assert.equal(await hydrateDatabaseFile(path),true);mode='same';assert.equal(await hydrateDatabaseFile(path),false);assert.equal(headers.at(-1)['If-None-Match'],'"snapshot-1"');assert.deepEqual(readFileSync(path),bytes);
 mode='forbidden';await assert.rejects(hydrateDatabaseFile(path),error=>error.statusCode===503);mode='recovered';await hydrateDatabaseFile(path);assert.equal(headers.at(-1)['If-None-Match'],undefined);
 mode='first';await hydrateDatabaseFile(path);mode='recovered';await hydrateDatabaseFile(path,'owned-lease');assert.equal(headers.at(-1)['If-None-Match'],undefined);assert.equal(headers.at(-1)['x-atenva-snapshot-lease'],'owned-lease');
 }finally{globalThis.fetch=previous;for(const key of ['SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY']){if(env[key]===undefined)delete process.env[key];else process.env[key]=env[key];}rmSync(dir,{recursive:true,force:true});}
});
test('a failed cold start responds 503 without importing or creating a replacement database, then recovers',async()=>{
 let available=false,imports=0;const source=readFileSync(new URL('../entry.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export default async function entry','async function entry').replace("import('./server.js')",'loadServer()');
 const scope={process:{env:{}},join,hydrateDatabaseFile:async()=>{if(!available)throw Object.assign(new Error('quota'),{code:'SNAPSHOT_QUOTA'});},loadServer:async()=>{imports++;return {default:async(req,res)=>{res.writeHead(200,{});res.end('verified');}};},console:{error:()=>{}}};
 runInNewContext(source+'\nthis.run=entry;',scope);const makeResponse=()=>({headersSent:false,writeHead(status,headers){this.status=status;this.headers=headers;},end(body){this.body=body;}});
 const failed=makeResponse();await scope.run({},failed);assert.equal(failed.status,503);assert.equal(failed.headers['Retry-After'],'60');assert.equal(imports,0);
 available=true;const recovered=makeResponse();await scope.run({},recovered);assert.equal(recovered.status,200);assert.equal(imports,1);
});
