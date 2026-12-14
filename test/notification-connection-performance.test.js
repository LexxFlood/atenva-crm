import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createRequestPool} from '../public/request-pool.js';
import {workspaceReadKey,workspaceReadMaxAge} from '../public/assets/workspace-performance.js';
import {workspaceReadTimeouts} from '../public/assets/workspace-read-recovery.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const extract=name=>source.match(new RegExp(`function ${name}\\([^]*?\\n}`))[0];
const summary=connected=>({google:{configured:true,connected},whatsapp:{connected:true,reachable:true},workflow:[],inbox:{conversations:[],total:0},agenda:{items:[{id:1,title:'Tarefa local',kind:'task',due_at:'2026-11-23T16:00:00Z'}],pending_count:1}});
function fixture(){
 const pending=Promise.withResolvers(),agenda=Promise.withResolvers(),requests=[],paints=[];
 const label={textContent:'Conferindo conexão'},list={innerHTML:''},state={user:{id:7,companyId:1},view:'overview',conversations:[]};
 const context={state,Headers,workspaceReadKey,workspaceReadMaxAge,workspaceReadTimeouts,referenceReads:new Set(),requestPool:createRequestPool(),
  notificationVersion:0,scopedPreference:key=>`${key}:${state.user?.companyId}:${state.user?.id}`,companyRequestHeaders:()=>({'X-Atenva-Company':String(state.user?.companyId)}),
  recoverWorkspaceRead:load=>load(12000),apiRequest:async(path,options)=>{requests.push({path,options});return path==='/api/notifications/summary'?pending.promise:agenda.promise;},
  document:{querySelector:selector=>selector==='#connection-label'?label:list},relativeTime:()=> 'agora',escapeHtml:value=>value,
  paintNotifications:(...args)=>paints.push(args)};
 runInNewContext(`${extract('api')}\nasync ${extract('loadHealth')}\nasync ${extract('refreshNotifications')}\nthis.health=loadHealth;this.notices=refreshNotifications;`,context);
 return {context,state,pending,agenda,requests,paints,label,list};
}
test('authenticated connection and notification startup share one fresh summary, with no disconnected-calendar roundtrip',async()=>{
 const f=fixture(),notices=f.context.notices(false),health=f.context.health();
 await Promise.resolve();assert.equal(f.requests.length,1);assert.equal(f.requests[0].path,'/api/notifications/summary');
 f.pending.resolve(summary(false));await Promise.all([notices,health]);
 assert.equal(f.requests.length,1);assert.equal(f.label.textContent,'Cloud API conectada');assert.equal(f.paints.length,1);
 assert.equal(f.paints[0][0][0].title,'Tarefa local');assert.equal(f.paints[0][1],1);assert.equal(f.paints[0][2],false);
 // The optimization does not add a cache lifetime: a later refresh is fresh.
 const repeat=f.context.notices(false);await repeat;assert.equal(f.requests.length,2);
});
test('connected or unknown calendars still synchronize, retaining local tasks during provider failure',async()=>{
 for(const connected of [true,null,undefined]){
  const f=fixture(),notices=f.context.notices();f.pending.resolve(summary(connected));
  await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(f.requests.map(item=>item.path),['/api/notifications/summary','/api/notifications/agenda']);
  assert.equal(f.paints.length,1);assert.equal(f.paints[0][2],true);
  f.agenda.reject(Error('Calendar temporarily unavailable'));await notices;
  assert.equal(f.paints.length,2);assert.equal(f.paints[1][0][0].title,'Tarefa local');assert.equal(f.paints[1][1],1);assert.equal(f.paints[1][2],false);assert.equal(f.paints[1][3],true);
 }
});
test('a connected calendar can enrich the same notification refresh with real meetings',async()=>{
 const f=fixture(),notices=f.context.notices(false);f.pending.resolve(summary(true));
 await new Promise(resolve=>setImmediate(resolve));f.agenda.resolve({items:[{id:'event-1',title:'Reunião sincronizada',kind:'meeting',due_at:'2026-11-23T17:00:00Z'}],pending_count:2,sync_error:false});await notices;
 assert.equal(f.paints.length,2);assert.equal(f.paints[1][0][0].title,'Reunião sincronizada');assert.equal(f.paints[1][1],2);assert.equal(f.paints[1][3],false);
});
test('late summary data never paints another user or company and a logged-out health check makes no request',async()=>{
 for(const change of [f=>f.state.user.companyId++,f=>f.state.user.id++,f=>f.state.user=null]){
  const f=fixture(),notices=f.context.notices(false),health=f.context.health();await Promise.resolve();assert.equal(f.requests.length,1,'the shared summary must be in flight before changing its authority');change(f);f.pending.resolve(summary(true));await Promise.all([notices,health]);
  assert.equal(f.requests.length,1);assert.equal(f.paints.length,0);assert.equal(f.label.textContent,'Conferindo conexão');
 }
 const f=fixture();f.state.user=null;await f.context.health();assert.equal(f.requests.length,0);
});
