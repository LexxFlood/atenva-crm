import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {transformSync} from 'esbuild';

const source=transformSync(readFileSync(new URL('../supabase/functions/database-snapshot-delta/garbage-collection.js',import.meta.url),'utf8'),{loader:'js',format:'cjs',target:'es2022'}).code;
const options={project:'https://project.invalid',serviceRole:'synthetic-private-service-role',company:'snapshot-test-012345abcdef'};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function until(predicate){for(let i=0;i<100;i++){if(predicate())return;await tick();}assert.fail('Expected cleanup operation did not start');}
function fixture(fetcher){
 let time=0,nextTimer=0;const timers=new Map(),calls=[],logs=[],module={exports:{}};
 runInNewContext(source,{module,exports:module.exports,URL,Response,Headers,TextDecoder,ReadableStream,AbortController,performance:{now:()=>time},
  fetch:(url,args)=>{calls.push({url,args,at:time});return fetcher(url,args,calls.length);},
  setTimeout:(callback,ms)=>{const id=++nextTimer;timers.set(id,{callback,at:time+ms});return id;},clearTimeout:id=>timers.delete(id),
  console:{log:(...args)=>logs.push(args),info:(...args)=>logs.push(args),warn:(...args)=>logs.push(args),error:(...args)=>logs.push(args)}});
 const clock={get now(){return time;},get pending(){return timers.size;},async advance(ms){const target=time+ms;for(;;){const due=[...timers].filter(([,timer])=>timer.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;time=due[1].at;timers.delete(due[0]);due[1].callback();await tick();}time=target;await tick();}};
 return {run:()=>module.exports.runSnapshotGarbageCollection(options),clock,calls,logs};
}
function stream(){let controller,cancelled=0;return {body:new ReadableStream({start:value=>{controller=value;},cancel:()=>{cancelled++;}}),get cancelled(){return cancelled;},enqueue:text=>controller.enqueue(new TextEncoder().encode(text)),close:()=>controller.close()};}

test('cleanup makes at most seven sequential internal service-role GC calls with no lease or customer payload',async()=>{
 const gates=[],f=fixture(()=>{const gate=Promise.withResolvers();gates.push(gate);return gate.promise;});const pending=f.run();
 for(let i=0;i<7;i++){
  await until(()=>f.calls.length===i+1);await tick();assert.equal(f.calls.length,i+1,'The next RPC cannot start while the current response is pending');
  const {url,args}=f.calls[i];assert.equal(url,options.project+'/rest/v1/rpc/atenva_snapshot_delta');assert.equal(args.method,'POST');assert.equal(args.redirect,'error');assert.deepEqual(JSON.parse(args.body),{p_company:options.company,p_action:'gc',p_lease:null,p_payload:null});assert.deepEqual(JSON.parse(JSON.stringify(args.headers)),{apikey:options.serviceRole,authorization:'Bearer '+options.serviceRole,'content-type':'application/json'});assert.equal(args.signal,f.calls[0].args.signal);gates[i].resolve(Response.json({collected:1}));
 }
 assert.equal((await pending).collected,7);assert.equal(f.calls.length,7);assert.equal(f.clock.pending,0);assert.equal(f.logs.length,0);
});

test('HTTP errors, old SQL, busy leases, empty work and malformed results stop immediately without retry or logging',async()=>{
 const responses=[()=>Response.json({error:'invalid action'},{status:400}),()=>Response.json({code:'PGRST202'},{status:404}),()=>Response.json({private:options.serviceRole},{status:500}),()=>Response.json({status:423},{status:423}),()=>Response.json({status:423,collected:1}),()=>Response.json({skipped:true,collected:1}),()=>Response.json({collected:0}),()=>Response.json({collected:2}),()=>Response.json({collected:'1'}),()=>Response.json(null),()=>Response.json([]),()=>new Response('{invalid',{headers:{'content-type':'application/json'}}),()=>new Response('{"collected":1}')];
 for(const response of responses){const f=fixture(()=>response());assert.equal((await f.run()).collected,0);assert.equal(f.calls.length,1);assert.equal(f.clock.pending,0);assert.equal(f.logs.length,0);}
 const f=fixture(()=>{throw Error(options.serviceRole);});assert.equal((await f.run()).collected,0);assert.equal(f.calls.length,1);assert.equal(f.logs.length,0);assert.equal(f.clock.pending,0);
});

test('the worker deadline ends a pending fetch even when transport ignores abort and cancels a late response body',async()=>{
 const transport=Promise.withResolvers(),f=fixture(()=>transport.promise);let finished=false;const pending=f.run().finally(()=>{finished=true;});await until(()=>f.calls.length===1);
 await f.clock.advance(9999);assert.equal(finished,false);assert.equal(f.calls[0].args.signal.aborted,false);await f.clock.advance(1);assert.equal((await pending).collected,0);assert.equal(f.calls[0].args.signal.aborted,true);assert.equal(f.clock.pending,0);
 const late=stream();transport.resolve(new Response(late.body,{headers:{'content-type':'application/json'}}));await until(()=>late.cancelled===1);assert.equal(f.calls.length,1);assert.equal(f.logs.length,0);
});

test('a stalled JSON body is cancelled at the same fixed deadline without keeping a reader or timer alive',async()=>{
 const body=stream(),f=fixture(()=>Promise.resolve(new Response(body.body,{headers:{'content-type':'application/json'}})));let finished=false;const pending=f.run().finally(()=>{finished=true;});await until(()=>body.body.locked);
 await f.clock.advance(9999);assert.equal(finished,false);await f.clock.advance(1);assert.equal((await pending).collected,0);await until(()=>body.cancelled===1);assert.equal(body.body.locked,false);assert.equal(f.clock.pending,0);assert.equal(f.calls.length,1);
});

test('all RPCs and body parsing share one ten-second budget instead of restarting the deadline per block',async()=>{
 const first=Promise.withResolvers(),f=fixture((_url,_args,index)=>index===1?first.promise:new Promise(()=>{})),pending=f.run();await until(()=>f.calls.length===1);await f.clock.advance(6500);first.resolve(Response.json({collected:1}));await until(()=>f.calls.length===2);assert.equal(f.calls[1].at,6500);assert.equal(f.calls[0].args.signal,f.calls[1].args.signal);
 let finished=false;pending.finally(()=>{finished=true;});await f.clock.advance(3499);assert.equal(finished,false);await f.clock.advance(1);assert.equal((await pending).collected,1);assert.equal(f.calls.length,2);assert.equal(f.clock.pending,0);
});

test('response bodies are bounded to one KiB by declared and actual bytes and cancellation is best effort',async()=>{
 for(const declared of [true,false]){
  const body=stream(),headers={'content-type':'application/json',...(declared?{'content-length':'1025'}:{})},f=fixture(()=>Promise.resolve(new Response(body.body,{headers}))),pending=f.run();
  if(!declared){await until(()=>body.body.locked);body.enqueue('{"collected":1,"text":"'+'é'.repeat(600));}
  assert.equal((await pending).collected,0);await until(()=>body.cancelled===1);assert.equal(body.body.locked,false);assert.equal(f.calls.length,1);assert.equal(f.clock.pending,0);
 }
 const exact='{"collected":1}'+ ' '.repeat(1024-'{"collected":1}'.length),f=fixture((_url,_args,index)=>Promise.resolve(index===1?new Response(exact,{headers:{'content-type':'application/json','content-length':'1024'}}):Response.json({collected:0})));assert.equal((await f.run()).collected,1);assert.equal(f.calls.length,2);
});
