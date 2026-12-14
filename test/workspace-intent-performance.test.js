import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createRequestPool} from '../public/request-pool.js';
import {createWorkspaceIntentReads} from '../public/assets/workspace-intent-reads.js';
import {workspaceReadKey,workspaceReadMaxAge,workspaceIntentMaxAge,createViewLoads} from '../public/assets/workspace-performance.js';
import {workspaceReadTimeouts} from '../public/assets/workspace-read-recovery.js';

const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const source=app.match(/function api\([^]*?\n}/)[0];
test('an immediate reset prevents a queued warm read from reaching the server',async()=>{
 const intents=createWorkspaceIntentReads();let calls=0;
 const pending=intents.warm('old-session',()=>{calls++;return {private:true};},{maxAge:5000});
 intents.clear();await assert.rejects(pending,error=>error.staleRequest===true);assert.equal(calls,0);
});
function fixture(){
 const state={user:{id:8,companyId:1,role:'manager',companyRole:'manager',permissions:{'deals.edit':true}},view:'contacts',conversations:[]},calls=[];
 const requestPool=createRequestPool();requestPool.intentReads=createWorkspaceIntentReads();
 const viewLoads=createViewLoads();
 let read=async()=>({value:'fresh'});
 const context={state,requestPool,viewLoads,csrfToken:'session-one',navigationToken:1,workspaceReadKey,workspaceReadMaxAge,workspaceIntentMaxAge,workspaceReadTimeouts,referenceReads:new Set(),
  scopedPreference:key=>key+':'+state.user.companyId+':'+state.user.id,
  companyRequestHeaders:()=>({'X-Atenva-Company':String(state.user.companyId)}),
  recoverWorkspaceRead:load=>load(12000),
  apiRequest:async(path,options)=>{calls.push({path,options});if(options.method&&options.method!=='GET'){requestPool.clearCache();return {saved:true};}return read(path,options);}
 };
 const api=runInNewContext('('+source+')',context);
 return {api,state,calls,requestPool,viewLoads,context,load:callback=>{read=callback;}};
}

test('a completed fresh intent read serves one ensuing navigation, then explicit reads are fresh again',async()=>{
 const f=fixture(),path='/api/agent/workspace?phone_number_id=941001';
 f.load(async()=>({name:'warmed'}));await f.api(path,{warmIntent:true});
 f.load(async()=>({name:'current'}));const finish=f.viewLoads.beginNavigation(1);
 const first=await f.api(path,{fresh:true});assert.equal(first.name,'warmed');assert.equal(f.calls.length,1);
 first.name='locally edited';assert.equal((await f.api(path,{fresh:true})).name,'current');assert.equal(f.calls.length,2);
 finish();await f.api(path,{fresh:true});assert.equal(f.calls.length,3);
});

test('pending pointer and navigation requests join, and a mutation prevents their old response from completing',async()=>{
 const f=fixture(),path='/api/knowledge?phone_number_id=941001',pending=Promise.withResolvers();
 f.load(()=>pending.promise);const warm=f.api(path,{warmIntent:true});await Promise.resolve();await Promise.resolve();
 f.viewLoads.beginNavigation(1);const navigation=f.api(path,{fresh:true});
 const warmRejected=assert.rejects(warm,error=>error.staleRequest),navigationRejected=assert.rejects(navigation,error=>error.staleRequest);
 await f.api('/api/knowledge/8',{method:'DELETE'});pending.resolve([{title:'pre-write document'}]);
 await Promise.all([warmRejected,navigationRejected]);assert.equal(f.calls.filter(call=>!call.options.method).length,1);
 f.load(async()=>[{title:'post-write document'}]);assert.equal((await f.api(path,{fresh:true}))[0].title,'post-write document');
});

test('phone, company, user, role, permission and CSRF changes cannot consume another intent response',async()=>{
 const path='/api/agent/workspace?phone_number_id=941001';
 for(const change of [f=>f.state.user.companyId++,f=>f.state.user.id++,f=>f.state.user.role='agent',f=>f.state.user.companyRole='agent',f=>f.state.user.permissions={'deals.edit':false},f=>f.context.csrfToken='session-two']){
  const f=fixture();f.load(async()=>({value:'old scope'}));await f.api(path,{warmIntent:true});change(f);f.load(async()=>({value:'new scope'}));f.viewLoads.beginNavigation(1);
  assert.equal((await f.api(path,{fresh:true})).value,'new scope');assert.equal(f.calls.length,2);
 }
 const f=fixture();f.load(async path=>({path}));await f.api(path,{warmIntent:true});f.viewLoads.beginNavigation(1);
 assert.equal((await f.api('/api/agent/workspace?phone_number_id=941002',{fresh:true})).path,'/api/agent/workspace?phone_number_id=941002');assert.equal(f.calls.length,2);
});

test('fresh reads outside ordinary navigation discard a completed intent, and live inbox requests gain no cache',async()=>{
 const f=fixture(),path='/api/dashboard?start=2026-11-01&end=2026-11-30';
 await f.api(path,{warmIntent:true});await f.api(path,{fresh:true});assert.equal(f.calls.length,2);
 f.viewLoads.beginNavigation(1);await f.api(path,{fresh:true});assert.equal(f.calls.length,3);
 const live=fixture();await live.api('/api/inbox/bootstrap',{warmIntent:true});live.viewLoads.beginNavigation(1);await live.api('/api/inbox/bootstrap',{fresh:true});
 assert.equal(live.calls.length,2);assert.equal(workspaceIntentMaxAge('/api/inbox/bootstrap'),0);assert.equal(workspaceIntentMaxAge('/api/conversations/4'),0);assert.equal(workspaceIntentMaxAge('/api/users?scope=team'),0);
});

test('intent reuse expires from request start, is bounded, copies data, and rejects even already-resolved reads after reset',async()=>{
 let now=0;const reads=createWorkspaceIntentReads({clock:()=>now,maxEntries:2});
 await reads.warm('first',()=>({value:1}),{maxAge:10});await reads.warm('second',()=>({value:2}),{maxAge:10});await reads.warm('third',()=>({value:3}),{maxAge:10});
 assert.equal(reads.consume('first'),undefined);const second=await reads.consume('second');second.value=99;assert.equal(reads.consume('second'),undefined);
 now=10;assert.equal(reads.consume('third'),undefined);
 now=20;await reads.warm('resolved',()=>({value:4}),{maxAge:10});const pending=reads.consume('resolved');reads.clear();await assert.rejects(pending,error=>error.staleRequest);
 await assert.rejects(reads.warm('error',()=>Promise.reject(Error('retry')),{maxAge:10}),/retry/);assert.equal(reads.consume('error'),undefined);
 assert.equal(await reads.warm('error',()=>5,{maxAge:10}),5);assert.equal(await reads.consume('error'),5);
});

test('an older navigation completion cannot clear a newer read intent, and resets remove its eligibility',()=>{
 const loads=createViewLoads(),finishFirst=loads.beginNavigation(1),finishSecond=loads.beginNavigation(2);
 finishFirst();assert.equal(loads.navigation(),2);finishSecond();assert.equal(loads.navigation(),null);
 loads.beginNavigation(3);loads.clear();assert.equal(loads.navigation(),null);
});
