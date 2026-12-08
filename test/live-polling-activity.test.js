import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createPollingPolicy} from '../public/polling-policy.js';
import {mergeInboxListUpdate} from '../public/assets/inbox-list-delta.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const schedulers=source.slice(source.indexOf('function stopPipelineLive()'),source.indexOf('\nfunction filteredInboxRows()'));
const live=source.slice(source.indexOf('async function refreshInboxLive('),source.indexOf("document.addEventListener('visibilitychange'"));
const events=source.slice(source.indexOf("document.addEventListener('visibilitychange'"),source.indexOf('\nfunction resetCompanyScopedState()'));
const reply=()=>({conversations:null,list_version:'base',messages:[],statuses:[]});

// Execute the real scheduling functions, activity/visibility listeners and Inbox
// request loop. Only network and the browser's clock/DOM are supplied here.
function fixture({auto=true,view='inbox'}={}){
 let clock=0,sequence=0,active=0,maxActive=0,pipelineRequests=0;const timers=new Map(),documentEvents=new Map(),windowEvents=new Map(),requests=[];
 const listen=(map,type,handler)=>map.set(type,[...(map.get(type)||[]),handler]);
 const classes=new Set(),label={textContent:'Pronto',classList:{add:value=>classes.add(value),remove:value=>classes.delete(value)}};
 const state={view,user:{id:1,companyId:1,role:'agent',permissions:{}},pipeline:view==='pipeline'?{pipeline:{id:1,archived_at:null},stages:[],deals:[]}:null,inboxRequestId:1,selectedConversation:null,conversations:[],inboxListVersion:'base'};
 const context={state,organizationRefreshPending:false,refreshOrganizationData(){},csrfToken:'session-one',navigationToken:1,inboxLiveTimer:null,inboxLivePending:false,inboxDetailPending:null,pipelineLiveTimer:null,pipelineLivePending:false,AbortController,URLSearchParams,mergeInboxListUpdate,
  Date:class extends Date{static now(){return clock;}},inboxPolling:createPollingPolicy(()=>clock),pipelinePolling:createPollingPolicy(()=>clock),
  navigator:{onLine:true},document:{hidden:false,addEventListener:(type,handler)=>listen(documentEvents,type,handler),querySelector:selector=>selector==='[data-inbox-live]'?label:selector==='#nav-unread'?{}:null},window:{addEventListener:(type,handler)=>listen(windowEvents,type,handler)},
  setTimeout:(callback,delay=0)=>{const id=++sequence;timers.set(id,{at:clock+Math.max(0,delay),callback});return id;},clearTimeout:id=>timers.delete(id),
  scopedPreference:key=>`${key}:${state.user?.companyId}:${state.user?.id}`,contactDetailsAreOpen:()=>false,syncInboxFunnelStages(){},refreshInboxTags(){},filteredInboxRows:()=>[],reportsSync:{stop(){},schedule(){}},
  api:(path,options)=>{active++;maxActive=Math.max(maxActive,active);const request={path,options,at:clock,companyId:state.user.companyId,settled:false};requests.push(request);return new Promise((resolve,reject)=>{request.resolve=(response=reply())=>{if(request.settled)return;request.settled=true;active--;resolve(response);};request.reject=error=>{if(request.settled)return;request.settled=true;active--;reject(error);};options.signal.addEventListener('abort',()=>request.reject(options.signal.reason),{once:true});if(auto)request.resolve();});},
  pipelineTick:()=>pipelineRequests++};
 runInNewContext(schedulers+'\n'+live+'\nfunction refreshPipelineLive(){pipelineTick();schedulePipelineLive();}\n'+events,context);
 const flush=async()=>{for(let turn=0;turn<5;turn++)await Promise.resolve();};
 const advance=async milliseconds=>{const end=clock+milliseconds;while(clock<end){clock=Math.min(end,clock+25);for(const[id,timer]of [...timers])if(timer.at<=clock){timers.delete(id);timer.callback();}await flush();}};
 const fire=async(type,{window=false}={})=>{for(const handler of (window?windowEvents:documentEvents).get(type)||[])handler({type});await flush();};
 const activity=async(milliseconds,interval=500)=>{for(let elapsed=0;elapsed<milliseconds;elapsed+=interval){await fire(elapsed%1000?'pointerdown':'keydown');await advance(Math.min(interval,milliseconds-elapsed));}};
 return {context,state,requests,label,timers,advance,fire,activity,flush,now:()=>clock,maxActive:()=>maxActive,pipelineRequests:()=>pipelineRequests};
}

test('continuous typing and pointer activity for 60 seconds cannot postpone live Inbox or pipeline polling',async()=>{
 const inbox=fixture();inbox.context.scheduleInboxLive();await inbox.activity(60_000);
 assert.equal(inbox.requests.length,24);assert.deepEqual(inbox.requests.map(request=>request.at),Array.from({length:24},(_,index)=>(index+1)*2500));assert.equal(inbox.maxActive(),1);assert.ok(inbox.requests.every(request=>request.path.startsWith('/api/inbox/updates?')));
 const pipeline=fixture({view:'pipeline'});pipeline.context.schedulePipelineLive();await pipeline.activity(60_000);assert.equal(pipeline.pipelineRequests(),24);assert.equal(pipeline.requests.length,0);
});

test('an empty or archived historical pipeline does not start a live polling loop',async()=>{
 const empty=fixture({view:'pipeline'});empty.state.pipeline=null;empty.context.schedulePipelineLive();await empty.activity(10_000);assert.equal(empty.pipelineRequests(),0);assert.equal(empty.timers.size,0);
 const archived=fixture({view:'pipeline'});archived.state.pipeline.pipeline.archived_at='2026-11-30T12:00:00Z';archived.context.schedulePipelineLive();await archived.activity(10_000);assert.equal(archived.pipelineRequests(),0);assert.equal(archived.timers.size,0);
});

test('an absent timer resumes at the healthy cadence and explicit immediate refresh still replaces a later timer',async()=>{
 const f=fixture();await f.fire('keydown');assert.equal(f.timers.size,1);await f.advance(500);f.context.scheduleInboxLive(0);await f.advance(25);assert.equal(f.requests.length,1);assert.equal(f.requests[0].at,525);assert.equal(f.timers.size,1);
 f.context.stopInboxLive();await f.fire('pointerdown');await f.advance(2475);assert.equal(f.requests.length,1);await f.advance(25);assert.equal(f.requests.length,2);assert.equal(f.requests[1].at,3025);
});

test('activity neither resets Retry-After nor cancels exponential error backoff, including a missing timer',async()=>{
 const f=fixture({auto:false});f.context.scheduleInboxLive();await f.advance(2500);f.requests[0].reject(Object.assign(Error('Conexão indisponível'),{retryAfterMs:15_000}));await f.flush();assert.equal(f.context.inboxPolling.delay(),15_000);
 await f.activity(14_500);assert.equal(f.requests.length,1);assert.equal(f.context.inboxPolling.delay(),15_000);await f.advance(500);assert.equal(f.requests.length,2);assert.equal(f.requests[1].at,17_500);
 f.requests[1].reject(Error('Ainda indisponível'));await f.flush();assert.equal(f.context.inboxPolling.delay(),20_000);f.context.stopInboxLive();await f.fire('keydown');assert.equal(f.context.inboxPolling.delay(),20_000);await f.activity(19_500);assert.equal(f.requests.length,2);await f.advance(500);assert.equal(f.requests.length,3);assert.equal(f.requests[2].at,37_500);f.requests[2].resolve();await f.flush();assert.equal(f.context.inboxPolling.delay(),2500);
});

test('typing, visibility recovery and explicit refresh cannot overlap a pending Inbox read',async()=>{
 const f=fixture({auto:false});f.context.scheduleInboxLive();await f.advance(2500);assert.equal(f.requests.length,1);await f.activity(10_000,25);assert.equal(f.requests.length,1);assert.equal(f.timers.size,0);
 f.context.scheduleInboxLive(0);await f.advance(25);assert.equal(f.requests.length,1);f.requests[0].resolve();await f.flush();assert.equal(f.maxActive(),1);assert.equal(f.timers.size,1);await f.advance(2500);assert.equal(f.requests.length,2);f.requests[1].resolve();await f.flush();
});

test('a pending conversation detail defers polling until that same detail load settles',async()=>{
 const f=fixture();f.context.inboxDetailPending=f.state.inboxRequestId;f.context.scheduleInboxLive(0);await f.advance(25);assert.equal(f.requests.length,0);assert.equal(f.timers.size,1);
 await f.activity(5000);assert.equal(f.requests.length,0);f.context.inboxDetailPending=null;await f.advance(2500);assert.equal(f.requests.length,1);assert.equal(f.maxActive(),1);
});

test('hidden, offline and logged-out activity starts no reads; visibility and online recovery remain immediate',async()=>{
 const f=fixture();f.context.scheduleInboxLive();await f.advance(1000);f.context.document.hidden=true;await f.fire('visibilitychange');await f.activity(10_000);assert.equal(f.requests.length,0);assert.equal(f.timers.size,0);
 f.context.document.hidden=false;await f.fire('visibilitychange');await f.advance(25);assert.equal(f.requests.length,1);f.context.navigator.onLine=false;await f.fire('offline',{window:true});await f.activity(5000);assert.equal(f.requests.length,1);assert.equal(f.timers.size,0);
 f.context.navigator.onLine=true;await f.fire('online',{window:true});await f.advance(25);assert.equal(f.requests.length,2);f.context.stopInboxLive();f.state.user=null;await f.activity(5000);assert.equal(f.requests.length,2);assert.equal(f.timers.size,0);
});

test('a late read after company navigation keeps current data and only the new scoped loop can update it',async()=>{
 const f=fixture({auto:false});f.context.scheduleInboxLive();await f.advance(2500);f.state.user={id:1,companyId:2,role:'agent',permissions:{}};f.state.inboxRequestId++;f.context.navigationToken++;const current=[{id:99,name:'Empresa atual'}];f.state.conversations=current;f.state.inboxListVersion='new-company';f.context.stopInboxLive();await f.fire('keydown');assert.equal(f.requests[0].options.signal.aborted,true,'leaving the company releases the pending Inbox request');assert.equal(f.timers.size,1,'the new company can start polling before the old response returns');
 f.requests[0].resolve({conversations:[{id:1,name:'Resposta antiga'}],list_version:'old-company',messages:[],statuses:[]});await f.flush();assert.equal(f.state.conversations,current);assert.equal(f.state.inboxListVersion,'new-company');await f.advance(2500);assert.equal(f.requests.length,2);assert.equal(f.requests[1].companyId,2);assert.equal(f.maxActive(),1);f.requests[1].resolve({conversations:[{id:100,name:'Novo dado'}],list_version:'new-current',messages:[],statuses:[]});await f.flush();assert.equal(f.state.conversations[0].id,100);
});
