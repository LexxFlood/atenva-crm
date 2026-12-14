import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createRequestPool} from '../public/request-pool.js';
import {createWorkspaceIntentReads} from '../public/assets/workspace-intent-reads.js';
import {workspaceReadKey,workspaceReadMaxAge,workspaceIntentMaxAge,createViewLoads} from '../public/assets/workspace-performance.js';
import {workspaceReadTimeouts,recoverWorkspaceRead} from '../public/assets/workspace-read-recovery.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const apiSource=source.slice(source.indexOf('function api(path,'),source.indexOf('\nfunction showLogin('));
const failure=(status=408)=>Object.assign(new Error('A conexão demorou demais.'),{status});
const gate=()=>Promise.withResolvers();
function fixture(){
 const calls=[],waits=[],invalidations=[],state={user:{id:8,companyId:1,role:'admin',companyRole:'owner',permissions:{'contacts.view':true}},view:'contacts',conversations:[]};
 const requestPool=createRequestPool();requestPool.intentReads=createWorkspaceIntentReads();
 let handler=async()=>new Response('{"ok":true}'),refreshes=0,logouts=0,onWait=async()=>{};
 const context={state,csrfToken:'session-one',navigationToken:1,viewLoads:createViewLoads(),requestPool,workspaceReadKey,workspaceReadMaxAge,workspaceIntentMaxAge,workspaceReadTimeouts,referenceReads:new Set(),AbortController,AbortSignal,setTimeout,clearTimeout,crypto,
  scopedPreference:key=>`${key}:${state.user?.companyId}:${state.user?.id}`,companyRequestHeaders:()=>({'X-Atenva-Company':String(state.user?.companyId)}),
  recoverWorkspaceRead:(execute,options)=>recoverWorkspaceRead(execute,{...options,wait:async(ms,signal)=>{waits.push(ms);await onWait(signal);}}),
  fetch:async(path,options)=>{calls.push({path,options});return handler(path,options);},
  invalidateViewData:path=>invalidations.push(path),refreshSession:async()=>{refreshes++;},showLogin:()=>{logouts++;}
 };
 runInNewContext(apiSource+'\nthis.read=api;',context);
 return {context,state,calls,waits,invalidations,api:context.read,handle:fn=>handler=fn,wait:fn=>onWait=fn,refreshes:()=>refreshes,logouts:()=>logouts};
}

test('uncached and explicitly unshared foreground reads recover without enabling a cache or repeating a write',async()=>{
 for(const options of [{dedupe:false},{signal:new AbortController().signal}]){
  const f=fixture();f.context.requestPool.read=()=>assert.fail('unshared reads cannot enter the pool');
  f.handle(async()=>{if(f.calls.length===1)throw failure();return new Response('{"contact":"current"}');});
  assert.deepEqual(JSON.parse(JSON.stringify(await f.api('/api/conversations/4?message_limit=50',options))),{contact:'current'});
  assert.equal(f.calls.length,2);assert.equal(f.waits.length,1);assert.equal(f.logouts(),0);
  assert.ok(f.calls.every(call=>call.options.headers['X-Atenva-Company']==='1'));
  assert.ok(f.calls.every(call=>!Object.hasOwn(call.options,'isReadCurrent')),'internal context guards must never reach fetch');
 }
 for(const method of ['POST','PATCH','DELETE']){
  const f=fixture();f.handle(async()=>{throw failure();});
  await assert.rejects(f.api('/api/tasks/4',{method,dedupe:false,body:{title:'Only once'}}),error=>error.status===408);
  assert.equal(f.calls.length,1);assert.deepEqual(f.waits,[]);assert.equal(f.logouts(),0);
 }
});

test('rapid navigation reads still share one bounded recovery and explicit polling budgets do not retry',async()=>{
 const f=fixture(),first=gate();f.handle(async()=>f.calls.length===1?first.promise:new Response('{"ok":true}'));
 const a=f.api('/api/inbox/bootstrap'),b=f.api('/api/inbox/bootstrap');await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.calls.length,1);first.reject(failure(503));await Promise.all([a,b]);assert.equal(f.calls.length,2);assert.equal(f.waits.length,1);
 const poll=fixture();poll.handle(async()=>{throw failure();});
 await assert.rejects(poll.api('/api/inbox/updates',{timeoutMs:12000}),error=>error.status===408);assert.equal(poll.calls.length,1);assert.deepEqual(poll.waits,[]);
});

test('canceling an unshared read during recovery prevents another network attempt',async()=>{
 const f=fixture(),controller=new AbortController();f.handle(async()=>{throw failure(503);});f.wait(async()=>controller.abort());
 await assert.rejects(f.api('/api/support/tickets',{signal:controller.signal}),error=>error.name==='AbortError');
 assert.equal(f.calls.length,1);assert.equal(f.logouts(),0);
});

test('company, user, session, role and permission changes invalidate an unshared recovery before another attempt',async()=>{
 for(const change of [f=>f.state.user.companyId++,f=>f.state.user.id++,f=>f.context.csrfToken='session-two',f=>f.state.user.role='agent',f=>f.state.user.companyRole='agent',f=>f.state.user.permissions={'contacts.view':false}]){
  const f=fixture();f.handle(async()=>{throw failure(503);});f.wait(async()=>change(f));
  await assert.rejects(f.api('/api/support/tickets',{dedupe:false}),error=>error.staleRequest===true);
  assert.equal(f.calls.length,1);assert.equal(f.refreshes(),0);assert.equal(f.logouts(),0);
 }
});

test('late responses from an old company cannot paint or refresh and expire the current session',async()=>{
 for(const status of [200,401,503]){
  const f=fixture(),pending=gate();f.handle(async()=>pending.promise);const read=f.api('/api/conversations/4',{dedupe:false});
  f.state.user={...f.state.user,companyId:2};f.context.csrfToken='session-two';
  pending.resolve(new Response(status===200?'{"private":"company-one"}':'{"error":"Old request"}',{status}));
  await assert.rejects(read,error=>error.staleRequest===true);assert.equal(f.calls.length,1);assert.equal(f.refreshes(),0);assert.equal(f.logouts(),0);
  f.handle(async()=>new Response('{"company":2}'));assert.equal((await f.api('/api/conversations/4',{dedupe:false})).company,2);
  assert.equal(f.calls.at(-1).options.headers['X-Atenva-Company'],'2');
 }
});

test('already-resolved pool and intent results are discarded if authority changes before the awaiting caller resumes',async()=>{
 for(const intent of [false,true]){
  const f=fixture(),path='/api/contacts/page?limit=20';f.handle(async()=>new Response('{"company":1}'));
  await f.api(path,intent?{warmIntent:true}:{});assert.equal(f.calls.length,1);
  if(intent)f.context.viewLoads.beginNavigation(1);
  const cached=f.api(path,intent?{fresh:true}:{});
  f.state.user={...f.state.user,companyId:2};f.context.csrfToken='session-two';f.context.requestPool.invalidate();
  await assert.rejects(cached,error=>error.staleRequest===true);assert.equal(f.calls.length,1);
  f.handle(async()=>new Response('{"company":2}'));assert.equal((await f.api(path)).company,2);assert.equal(f.calls.length,2);assert.equal(f.logouts(),0);
 }
});

test('nonretryable service restrictions and genuine session expiry retain their existing behavior',async()=>{
 const f=fixture();f.handle(async()=>new Response('{"error":"Restricted","code":"DATA_SERVICE_RESTRICTED","retryable":false}',{status:503}));
 await assert.rejects(f.api('/api/support/tickets',{dedupe:false}),error=>error.code==='DATA_SERVICE_RESTRICTED');assert.equal(f.calls.length,1);assert.equal(f.logouts(),0);
 const expired=fixture();expired.handle(async()=>new Response('{"error":"Unauthorized"}',{status:401}));
 await assert.rejects(expired.api('/api/support/tickets',{dedupe:false}),error=>error.sessionExpired===true);
 assert.equal(expired.refreshes(),1);assert.equal(expired.logouts(),1);assert.deepEqual(expired.waits,[]);
});
