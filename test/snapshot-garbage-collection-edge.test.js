import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {transformSync} from 'esbuild';

const source=transformSync(readFileSync(new URL('../supabase/functions/database-snapshot-delta/index.ts',import.meta.url),'utf8'),{loader:'ts',format:'esm',target:'es2022'}).code.replace('import("./garbage-collection.js")','loadGarbageCollection()');
const company='snapshot-test-012345abcdef',key='synthetic-private-sync-key-longer-than-32',lease='01234567-89ab-4cde-8fab-0123456789ab';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(response,{runtime=true,load,throwWaitUntil=false}={}){
 let handler,loads=0;const background=[],calls=[],workers=[],logs=[];
 const context={URL,Request,Response,Headers,TextEncoder,TextDecoder,ReadableStream,AbortController,performance,setTimeout,clearTimeout,crypto:webcrypto,
  fetch:async(url,args)=>{calls.push({url,args});return typeof response==='function'?response(url,args):response.clone();},console:{error:(...args)=>logs.push(args)},
  loadGarbageCollection:()=>{loads++;return load?load():Promise.resolve({runSnapshotGarbageCollection:async args=>{workers.push(args);}});},
  Deno:{env:{get:name=>({SUPABASE_URL:'https://project.invalid',SUPABASE_SERVICE_ROLE_KEY:'synthetic-private-service-role'})[name]},serve:callback=>{handler=callback;}}};
 if(runtime)context.EdgeRuntime={waitUntil:promise=>{background.push(promise);if(throwWaitUntil)throw Error('Synthetic runtime shutdown');}};
 runInNewContext(source,context);return {handler,background,calls,workers,logs,get loads(){return loads;}};
}
function request(action='release',{signal,key:credential=key,method=action==='release'?'DELETE':action==='head'?'GET':'POST'}={}){
 return new Request(`https://edge.invalid?company=${company}&action=${action}`,{method,signal,headers:{'x-atenva-sync-key':credential,'x-atenva-snapshot-lease':lease},...(['DELETE','GET'].includes(method)?{}:{body:JSON.stringify({synthetic:true})})});
}

test('only a confirmed authorized release schedules GC and returns before module load or cleanup completes',async()=>{
 const moduleLoad=Promise.withResolvers(),cleanup=Promise.withResolvers(),workers=[],f=fixture(Response.json({released:true}),{load:()=>moduleLoad.promise}),controller=new AbortController();
 const response=await f.handler(request('release',{signal:controller.signal}));assert.equal(response.status,200);assert.deepEqual(await response.json(),{released:true});assert.equal(f.background.length,1);assert.equal(f.loads,1);assert.equal(workers.length,0);assert.equal(f.calls.length,1);assert.equal(JSON.parse(f.calls[0].args.body).p_action,'release');assert.match(f.calls[0].url,/atenva_snapshot_delta_authorized$/);
 controller.abort();moduleLoad.resolve({runSnapshotGarbageCollection:args=>{workers.push(args);return cleanup.promise;}});await tick();assert.equal(workers.length,1);assert.deepEqual(JSON.parse(JSON.stringify(workers[0])),{project:'https://project.invalid',serviceRole:'synthetic-private-service-role',company});assert.equal(Object.hasOwn(workers[0],'signal'),false,'Cleanup must not inherit the released request signal');let finished=false;f.background[0].finally(()=>{finished=true;});await tick();assert.equal(finished,false);cleanup.resolve({collected:7});await f.background[0];assert.equal(finished,true);assert.equal(f.logs.length,0);
});

test('unauthorized, unsuccessful, missing-SQL and failed commit paths never schedule cleanup',async()=>{
 for(const [data,status,expected] of [[{status:403},200,403],[{status:423},200,423],[{released:false},200,200],[{released:'true'},200,200],[{},200,200],[{released:true},500,503],[{released:true},400,422]]){
  const f=fixture(Response.json(data,{status})),response=await f.handler(request());assert.equal(response.status,expected);assert.equal(f.background.length,0);assert.equal(f.loads,0);
 }
 for(const status of [200,500]){
  const f=fixture(url=>Promise.resolve(url.includes('app_sync_credentials')?Response.json([{id:company}]):Response.json({released:true},{status}))),response=await f.handler(request('commit'));assert.equal(response.status,status===200?200:503);assert.equal(f.background.length,0);assert.equal(f.loads,0);
 }
 const denied=fixture(()=>assert.fail('A short credential must not reach an RPC'));assert.equal((await denied.handler(request('release',{key:'short'}))).status,403);assert.equal(denied.background.length,0);assert.equal(denied.loads,0);
});

test('GC remains an internal-only SQL action and missing background runtime preserves release behavior',async()=>{
 const forbidden=fixture(()=>assert.fail('External GC must be rejected before service-role use'));assert.equal((await forbidden.handler(request('gc'))).status,405);assert.equal(forbidden.background.length,0);assert.equal(forbidden.loads,0);
 const unavailable=fixture(Response.json({released:true}),{runtime:false});const response=await unavailable.handler(request());assert.equal(response.status,200);assert.deepEqual(await response.json(),{released:true});assert.equal(unavailable.loads,0);
});

test('module, worker and runtime scheduling failures cannot change a confirmed release response or expose credentials',async()=>{
 for(const load of [()=>Promise.reject(Error('synthetic-private-service-role')),()=>Promise.resolve({runSnapshotGarbageCollection:()=>Promise.reject(Error('synthetic-private-service-role'))})]){
  const f=fixture(Response.json({released:true}),{load}),response=await f.handler(request());assert.equal(response.status,200);assert.deepEqual(await response.json(),{released:true});await Promise.all(f.background);assert.equal(f.logs.length,0);
 }
 const f=fixture(Response.json({released:true}),{throwWaitUntil:true}),response=await f.handler(request());assert.equal(response.status,200);assert.deepEqual(await response.json(),{released:true});await Promise.all(f.background);assert.equal(f.logs.length,0);
});
