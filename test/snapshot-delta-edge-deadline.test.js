import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {transformSync} from 'esbuild';

const source=transformSync(readFileSync(new URL('../supabase/functions/database-snapshot-delta/index.ts',import.meta.url),'utf8'),{loader:'ts',format:'esm',target:'es2022'}).code;
const company='snapshot-test-012345abcdef',key='synthetic-deadline-key-with-32-characters',owner='01234567-89ab-4cde-8fab-0123456789ab';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
async function until(predicate){const limit=Date.now()+3000;while(!predicate()){if(Date.now()>=limit)assert.fail('The expected Edge operation did not start.');await new Promise(resolve=>setTimeout(resolve,1));}}

function fixture(fetch){
 let handler,time=0,next=0;const timers=new Map(),calls=[],logs=[];
 class FakeDate extends Date{static now(){return time;}}
 const clock={get now(){return time;},get pending(){return timers.size;},async advance(milliseconds){const target=time+milliseconds;for(;;){const due=[...timers].filter(([,timer])=>timer.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;time=due[1].at;timers.delete(due[0]);due[1].callback();await tick();}time=target;await tick();}};
 runInNewContext(source,{URL,Request,Response,Headers,TextEncoder,TextDecoder,ReadableStream,AbortController,AbortSignal,DOMException,Date:FakeDate,performance:{now:()=>time},crypto:webcrypto,
  setTimeout:(callback,milliseconds)=>{const id=++next;timers.set(id,{callback,at:time+milliseconds});return id;},clearTimeout:id=>timers.delete(id),
  fetch:(url,options)=>{calls.push({url,options,at:time});return fetch(url,options,calls.length);},console:{error:(...args)=>logs.push(args)},
  Deno:{env:{get:name=>({SUPABASE_URL:'https://project.invalid',SUPABASE_SERVICE_ROLE_KEY:'synthetic-private-role-key'})[name]},serve:callback=>{handler=callback;}}
 });
 return {handler,clock,calls,logs};
}
function request(action='acquire',{signal,body=action==='acquire'?{owner}:{},binary=false}={}){
 return new Request(`https://edge.invalid?company=${company}&action=${action}`,{method:['head','baseline'].includes(action)?'GET':'POST',headers:{'x-atenva-sync-key':key,...(binary?{accept:'application/octet-stream'}:{})},signal,...(!['head','baseline'].includes(action)?{body:JSON.stringify(body)}:{})});
}
function trackAbort(signal){
 const add=signal.addEventListener.bind(signal),remove=signal.removeEventListener.bind(signal),listeners=new Map();
 signal.addEventListener=(type,listener,options)=>{if(type!=='abort')return add(type,listener,options);const wrapped=event=>{if(options?.once)listeners.delete(listener);if(typeof listener==='function')listener.call(signal,event);else listener.handleEvent(event);};listeners.set(listener,wrapped);return add(type,wrapped,options);};
 signal.removeEventListener=(type,listener,options)=>{if(type!=='abort')return remove(type,listener,options);const wrapped=listeners.get(listener)||listener;listeners.delete(listener);return remove(type,wrapped,options);};
 return ()=>listeners.size;
}
function stream(){let controller,cancelled=0;const body=new ReadableStream({start(value){controller=value;},cancel(){cancelled++;}});return {body,get cancelled(){return cancelled;},enqueue:value=>controller.enqueue(new Uint8Array(value)),close:()=>controller.close()};}
const assertUnavailable=async response=>{assert.equal(response.status,503);assert.equal(response.headers.get('cache-control'),'no-store');const text=await response.text();for(const secret of [company,key,owner,'synthetic-private-role-key'])assert.equal(text.includes(secret),false);};

test('an upstream header stall stops at ten seconds even when fetch ignores abort',async()=>{
 const f=fixture(()=>new Promise(()=>{})),input=request(),listeners=trackAbort(input.signal);let settled=false;const pending=f.handler(input).finally(()=>{settled=true;});await until(()=>f.calls.length===1);
 await f.clock.advance(9999);assert.equal(settled,false);assert.equal(f.calls[0].options.signal.aborted,false);await f.clock.advance(1);await assertUnavailable(await pending);assert.equal(f.calls[0].options.signal.aborted,true);assert.equal(f.clock.pending,0);assert.equal(listeners(),0);
});

test('credential verification and the subsequent RPC share one ten-second budget',async()=>{
 const authorization=deferred(),f=fixture((_url,_options,index)=>index===1?authorization.promise:new Promise(()=>{})),input=request('commit'),listeners=trackAbort(input.signal);let settled=false;const pending=f.handler(input).finally(()=>{settled=true;});await until(()=>f.calls.length===1);
 await f.clock.advance(6500);authorization.resolve(Response.json([{id:company}]));await until(()=>f.calls.length===2);assert.match(f.calls[0].url,/app_sync_credentials/);assert.match(f.calls[1].url,/rpc\/atenva_snapshot_delta$/);assert.equal(f.calls[1].at,6500);assert.equal(f.calls[0].options.signal,f.calls[1].options.signal,'Every upstream request receives the same operation signal');
 await f.clock.advance(3499);assert.equal(settled,false);await f.clock.advance(1);await assertUnavailable(await pending);assert.equal(f.calls[1].options.signal.aborted,true);assert.equal(f.clock.pending,0);assert.equal(listeners(),0);
});

test('a stalled upstream JSON body is cancelled at the deadline rather than retaining the worker',async()=>{
 const upstream=stream(),f=fixture(()=>Promise.resolve(new Response(upstream.body,{headers:{'content-type':'application/json'}}))),input=request(),listeners=trackAbort(input.signal);const pending=f.handler(input);await until(()=>f.calls.length===1);await tick();
 await f.clock.advance(10000);await assertUnavailable(await pending);await until(()=>upstream.cancelled===1);assert.equal(f.calls[0].options.signal.aborted,true);assert.equal(f.clock.pending,0);assert.equal(listeners(),0);
});

test('an acquire request body that never finishes is cancelled as 503 without starting upstream work',async()=>{
 const body=stream(),f=fixture(()=>assert.fail('A hanging acquire body must not reach the database')),input=new Request(`https://edge.invalid?company=${company}&action=acquire`,{method:'POST',headers:{'x-atenva-sync-key':key},body:body.body,duplex:'half'}),listeners=trackAbort(input.signal);let settled=false;const pending=f.handler(input).finally(()=>{settled=true;});
 await until(()=>input.body.locked);await f.clock.advance(9999);assert.equal(settled,false);await f.clock.advance(1);await assertUnavailable(await pending);await until(()=>body.cancelled===1);assert.equal(f.calls.length,0);assert.equal(f.clock.pending,0);assert.equal(listeners(),0);
});

test('binary output stays under the deadline after headers and cancels a stalled stream',async()=>{
 const upstream=stream(),f=fixture(()=>Promise.resolve(new Response(upstream.body,{headers:{'content-type':'application/octet-stream'}}))),input=request('blocks',{binary:true,body:['a'.repeat(64)]}),listeners=trackAbort(input.signal);
 const response=await f.handler(input);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'application/octet-stream');assert.equal(f.clock.pending,1,'Returning headers must not clear a live stream deadline');assert.equal(f.calls[0].options.signal.aborted,false);
 const reader=response.body.getReader();upstream.enqueue([1,2,3]);assert.deepEqual([...(await reader.read()).value],[1,2,3]);const next=reader.read();const rejected=assert.rejects(next);await f.clock.advance(10000);await rejected;await until(()=>upstream.cancelled===1);assert.equal(f.calls[0].options.signal.aborted,true);assert.equal(f.clock.pending,0);assert.equal(listeners(),0);reader.releaseLock();
});

test('baseline RPC and file streaming retain the remaining budget and clean up on EOF',async()=>{
 const file=stream(),f=fixture((_url,_options,index)=>Promise.resolve(index===1?Response.json({path:'synthetic/base.sqlite'}):new Response(file.body,{headers:{'content-type':'application/octet-stream'}}))),input=request('baseline'),listeners=trackAbort(input.signal);
 const response=await f.handler(input);assert.equal(response.status,200);assert.equal(f.calls.length,2);assert.equal(f.calls[0].options.signal,f.calls[1].options.signal);assert.equal(f.clock.pending,1);assert.equal(listeners(),1);file.enqueue([4,5,6]);file.close();assert.deepEqual([...new Uint8Array(await response.arrayBuffer())],[4,5,6]);assert.equal(f.clock.pending,0);assert.equal(listeners(),0);await f.clock.advance(10000);assert.equal(f.clock.pending,0);
});

test('a baseline file stream receives only the budget remaining after its metadata RPC',async()=>{
 const metadata=deferred(),file=stream(),f=fixture((_url,_options,index)=>index===1?metadata.promise:Promise.resolve(new Response(file.body,{headers:{'content-type':'application/octet-stream'}}))),input=request('baseline'),listeners=trackAbort(input.signal),pending=f.handler(input);await until(()=>f.calls.length===1);await f.clock.advance(6500);metadata.resolve(Response.json({path:'synthetic/base.sqlite'}));const response=await pending;assert.equal(response.status,200);assert.equal(f.calls[1].at,6500);assert.equal(f.calls[0].options.signal,f.calls[1].options.signal);
 const reader=response.body.getReader();let settled=false;const reading=reader.read().finally(()=>{settled=true;}),rejected=assert.rejects(reading);await f.clock.advance(3499);assert.equal(settled,false);await f.clock.advance(1);await rejected;await until(()=>file.cancelled===1);assert.equal(f.calls[1].options.signal.aborted,true);assert.equal(f.clock.pending,0);assert.equal(listeners(),0);reader.releaseLock();
});

test('consumer cancellation releases upstream streams, timers and incoming abort listeners',async()=>{
 for(const action of ['binary','baseline']){const upstream=stream(),f=fixture((_url,_options,index)=>Promise.resolve(action==='baseline'&&index===1?Response.json({path:'synthetic/base.sqlite'}):new Response(upstream.body,{headers:{'content-type':'application/octet-stream'}}))),input=action==='binary'?request('blocks',{binary:true,body:['b'.repeat(64)]}):request('baseline'),listeners=trackAbort(input.signal);
  const response=await f.handler(input);assert.equal(f.clock.pending,1);await response.body.cancel('client cancelled');await until(()=>upstream.cancelled===1);assert.equal(f.clock.pending,0);assert.equal(listeners(),0);
 }
});

test('aborting the incoming request interrupts a pending fetch without waiting for its deadline',async()=>{
 const controller=new AbortController(),f=fixture(()=>new Promise(()=>{})),input=request('head',{signal:controller.signal}),listeners=trackAbort(input.signal);const pending=f.handler(input);await until(()=>f.calls.length===1);controller.abort();await assertUnavailable(await pending);assert.equal(f.clock.now,0);assert.equal(f.calls[0].options.signal.aborted,true);assert.equal(f.clock.pending,0);assert.equal(listeners(),0);
});

test('aborting the incoming request also interrupts a stream already returned to its caller',async()=>{
 const controller=new AbortController(),upstream=stream(),f=fixture(()=>Promise.resolve(new Response(upstream.body,{headers:{'content-type':'application/octet-stream'}}))),input=request('blocks',{signal:controller.signal,binary:true,body:['c'.repeat(64)]}),listeners=trackAbort(input.signal),response=await f.handler(input),reader=response.body.getReader();
 const rejected=assert.rejects(reader.read());controller.abort();await rejected;await until(()=>upstream.cancelled===1);assert.equal(f.clock.now,0);assert.equal(f.clock.pending,0);assert.equal(listeners(),0);reader.releaseLock();
});

test('successful JSON responses and validation exits leave no deadline work behind',async()=>{
 let calls=0;const f=fixture(()=>{calls++;return Promise.resolve(Response.json({lease:owner,version:1}));}),input=request(),listeners=trackAbort(input.signal),response=await f.handler(input);assert.equal(response.status,200);assert.equal(response.headers.get('x-atenva-snapshot-lease-owner'),'v1');assert.equal((await response.json()).lease,owner);assert.equal(f.clock.pending,0);assert.equal(listeners(),0);
 const invalid=new Request('https://edge.invalid?company=foreign&action=head',{headers:{'x-atenva-sync-key':key}}),invalidListeners=trackAbort(invalid.signal);assert.equal((await f.handler(invalid)).status,400);assert.equal(calls,1);assert.equal(f.clock.pending,0);assert.equal(invalidListeners(),0);
});

test('phase diagnostics identify a stalled head RPC without exposing the URL, credential, owner or thrown error',async()=>{
 const f=fixture(()=>new Promise(()=>{})),pending=f.handler(request('head'));await until(()=>f.calls.length===1);await f.clock.advance(10000);await assertUnavailable(await pending);
 assert.equal(f.logs.length,1);assert.equal(f.logs[0][0],'[snapshot-operation]');assert.deepEqual(JSON.parse(f.logs[0][1]),{action:'head',phase:'rpc-request',elapsed_ms:10000});for(const secret of ['https://',company,key,owner,'synthetic-private-role-key'])assert.ok(!JSON.stringify(f.logs).includes(secret));
 const throwing=fixture(()=>{throw Error('PRIVATE ERROR '+company+' '+key);});await assertUnavailable(await throwing.handler(request('head')));assert.equal(throwing.logs.length,1);assert.deepEqual(Object.keys(JSON.parse(throwing.logs[0][1])).sort(),['action','elapsed_ms','phase']);assert.ok(!JSON.stringify(throwing.logs).includes('PRIVATE ERROR'));
});

test('diagnostics distinguish credential headers, credential body and the subsequent RPC body',async()=>{
 for(const stage of ['credential-request','credential-body','rpc-body']){
  const body=stream(),f=fixture((_url,_options,index)=>stage==='credential-request'?new Promise(()=>{}):stage==='credential-body'||index===2?Promise.resolve(new Response(body.body,{headers:{'content-type':'application/json'}})):Promise.resolve(Response.json([{id:company}]))),pending=f.handler(request('commit'));
  await until(()=>stage==='rpc-body'?f.calls.length===2:stage==='credential-body'?body.body.locked:f.calls.length===1);await f.clock.advance(10000);await assertUnavailable(await pending);assert.equal(f.logs.length,1);assert.deepEqual(JSON.parse(f.logs[0][1]),{action:'commit',phase:stage,elapsed_ms:10000});if(stage!=='credential-request')await until(()=>body.cancelled===1);
 }
});

test('baseline file request and streaming failures keep their own trusted phase after the response headers',async()=>{
 const requestStall=fixture((_url,_options,index)=>index===1?Promise.resolve(Response.json({path:'PRIVATE_BASELINE_PATH'})):new Promise(()=>{})),pending=requestStall.handler(request('baseline'));await until(()=>requestStall.calls.length===2);await requestStall.clock.advance(10000);await assertUnavailable(await pending);assert.equal(requestStall.logs.length,1);assert.deepEqual(JSON.parse(requestStall.logs[0][1]),{action:'baseline',phase:'baseline-request',elapsed_ms:10000});assert.ok(!JSON.stringify(requestStall.logs).includes('PRIVATE_BASELINE_PATH'));
 const file=stream(),f=fixture((_url,_options,index)=>Promise.resolve(index===1?Response.json({path:'PRIVATE_BASELINE_PATH'}):new Response(file.body,{headers:{'content-type':'application/octet-stream'}}))),response=await f.handler(request('baseline')),reader=response.body.getReader(),rejected=assert.rejects(reader.read());await f.clock.advance(10000);await rejected;reader.releaseLock();assert.equal(f.logs.length,1);assert.deepEqual(JSON.parse(f.logs[0][1]),{action:'baseline',phase:'baseline-body',elapsed_ms:10000});await until(()=>file.cancelled===1);
});

test('fast successes and invalid actions create no phase diagnostic traffic or untrusted action labels',async()=>{
 const f=fixture(()=>Promise.resolve(Response.json({version:1,sha256:'a'.repeat(64)})));assert.equal((await f.handler(request('head'))).status,200);assert.deepEqual(f.logs,[]);
 const invalid=new Request(`https://edge.invalid?company=${company}&action=PRIVATE_ACTION_LABEL`,{headers:{'x-atenva-sync-key':key}});assert.equal((await f.handler(invalid)).status,405);assert.deepEqual(f.logs,[]);
});
