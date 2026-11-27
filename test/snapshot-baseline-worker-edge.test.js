import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {transformSync} from 'esbuild';

const source=transformSync(readFileSync(new URL('../supabase/functions/database-snapshot-delta/index.ts',import.meta.url),'utf8'),{loader:'ts',format:'esm',target:'es2022'}).code.replace('import("./baseline-worker.ts")','loadWorker()');
const company='snapshot-test-012345abcdef',key='synthetic-baseline-key-with-at-least-32-characters';
const head={version:8,sha256:'a'.repeat(64),size:600,block_size:524288,hashes:['b'.repeat(64)],baseline_warm:true};
const proof={version:head.version,sha256:head.sha256,size:head.size};
function edge(fetch,{runtime=true}={}){
 let handler;const background=[],workers=[],logs=[];
 const context={URL,Request,Response,Headers,TextEncoder,TextDecoder,ReadableStream,AbortController,performance,setTimeout,clearTimeout,crypto:webcrypto,fetch,console:{error:(...args)=>logs.push(args)},
  loadWorker:async()=>({runBaselineWorker:async options=>{workers.push(options);return {state:'ready'};}}),
  Deno:{env:{get:name=>({SUPABASE_URL:'https://project.invalid',SUPABASE_SERVICE_ROLE_KEY:'synthetic-private-role'})[name]},serve:fn=>{handler=fn;}}};
 if(runtime)context.EdgeRuntime={waitUntil:promise=>background.push(promise)};
 runInNewContext(source,context);return {handler,background,workers,logs};
}
function request(action='head',body,headers={}){
 return new Request(`https://edge.invalid?company=${company}&action=${action}`,{method:action==='head'?'GET':'POST',headers:{'x-atenva-sync-key':key,...headers},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})});
}

test('Edge advertises baseline warming only when SQL and background runtime both support it, including unchanged heads',async()=>{
 for(const runtime of [false,true])for(const sql of [false,true]){
  const f=edge(async()=>Response.json({...head,baseline_warm:sql}),{runtime});
  const response=await f.handler(request()),payload=await response.json();assert.equal(response.headers.get('x-atenva-baseline-warm'),runtime&&sql?'v1':null);
  const unchanged=await f.handler(request('head',undefined,{'x-atenva-snapshot-known':payload.etag}));assert.equal((await unchanged.json()).unchanged,true);assert.equal(unchanged.headers.get('x-atenva-baseline-warm'),runtime&&sql?'v1':null);
 }
});

test('prepare authenticates and claims the exact company with a server owner before scheduling one private worker',async()=>{
 const calls=[],f=edge(async(url,options)=>{const args=JSON.parse(options.body);calls.push({url,args,signal:options.signal});return Response.json({state:'claimed',job:{id:4,owner:args.p_owner},head});});
 const response=await f.handler(request('prepare-baseline',proof));assert.equal(response.status,202);assert.equal(response.headers.get('retry-after'),'10');assert.deepEqual(await response.json(),{warming:true});assert.equal(calls.length,1);assert.equal(f.background.length,1);await Promise.all(f.background);
 assert.equal(calls[0].url,'https://project.invalid/rest/v1/rpc/atenva_snapshot_baseline_cache');assert.equal(calls[0].args.p_action,'begin');assert.equal(calls[0].args.p_company,company);assert.equal(calls[0].args.p_secret_hash,createHash('sha256').update(key).digest('hex'));assert.deepEqual(calls[0].args.p_payload,{expected:proof});assert.match(calls[0].args.p_owner,/^[a-f0-9-]{36}$/);assert.ok(calls[0].signal);
 assert.equal(f.workers.length,1);assert.equal(f.workers[0].company,company);assert.equal(f.workers[0].secretHash,calls[0].args.p_secret_hash);assert.equal(f.workers[0].job.owner,calls[0].args.p_owner);
});

test('ready and unsupported prepare return the complete current head even when the caller supplied a known etag',async()=>{
 for(const state of ['ready','unsupported']){
  const f=edge(async()=>Response.json({state,head}));const response=await f.handler(request('prepare-baseline',{expected:proof},{'x-atenva-snapshot-known':`"delta-${head.version}-${head.sha256.slice(0,16)}"`}));assert.equal(response.status,200);const value=await response.json();assert.equal(value.version,head.version);assert.equal(value.sha256,head.sha256);assert.deepEqual(value.hashes,head.hashes);assert.equal(value.unchanged,undefined);assert.equal(f.background.length,0);
 }
});

test('busy, rejected credentials, missing SQL and unavailable background runtime never start a worker',async()=>{
 for(const [data,status,expected]of [[{status:423,state:'busy'},200,423],[{status:403},200,403],[{code:'PGRST202'},404,405]]){
  const f=edge(async()=>Response.json(data,{status}));const response=await f.handler(request('prepare-baseline',proof));assert.equal(response.status,expected);assert.equal(f.background.length,0);assert.equal(f.workers.length,0);
 }
 const noRuntime=edge(async()=>assert.fail('unsupported background cannot claim a job'),{runtime:false});assert.equal((await noRuntime.handler(request('prepare-baseline',proof))).status,405);
});

test('invalid or oversized prepare proofs and a foreign claimed owner fail closed without starting work',async()=>{
 let calls=0;const f=edge(async()=>{calls++;return Response.json({state:'claimed',job:{id:1,owner:'foreign-owner'},head});});
 for(const body of [null,[],{}, {...proof,version:-1},{...proof,sha256:'invalid'},{...proof,size:0},' '.repeat(1025)])assert.equal((await f.handler(request('prepare-baseline',body))).status,400);
 assert.equal(calls,0);assert.equal((await f.handler(request('prepare-baseline',proof))).status,503);assert.equal(f.background.length,0);
 const publicOutput=JSON.stringify(f.logs);for(const secret of [key,'synthetic-private-role',company])assert.equal(publicOutput.includes(secret),false);
});
