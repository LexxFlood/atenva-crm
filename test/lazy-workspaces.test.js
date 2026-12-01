import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createAgentWorkspace} from '../public/assets/agent-workspace.js';
import {createAgentChannelSelection} from '../public/assets/agent-channel-selection.js';
import {createAgentChannelConfirmation} from '../public/assets/agent-channel-confirmation.js';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const line=name=>source.split('\n').find(value=>value.startsWith(name));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(view='agent'){
 const calls=[],notices=[],data=deferred(),code=deferred(),host={innerHTML:''};const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:{user:{id:1,companyId:1,role:'admin',companyRole:'owner',permissions:{}},view,agentConfig:null,agentCommandSessionId:null},csrfToken:'session1',navigationToken:1,companySwitchInProgress:false,agentChannelChangeSequence:0,knowledgeFormContext:null,knowledgeRenderVersion:0,
 api:(path,options)=>{calls.push({path,options});return path==='/api/agent/channels'?Promise.resolve({channels:[]}):data.promise;},toast:(...args)=>notices.push(args),scopedPreference:()=>`${context.state.user?.companyId}:${context.state.user?.id}`,URLSearchParams,createAgentChannelSelection,localStorage:{getItem:()=>null,setItem(){},removeItem(){}}};
 const capture=runInNewContext('('+line('function lazyWorkspaceContext(')+')',context);context.lazyWorkspaceContext=capture;
 const document={querySelector:selector=>selector==='#view-agent'?host:null,querySelectorAll:()=>[]};
 context.document=document;context.agentChannelConfirmation=createAgentChannelConfirmation({state:context.state,scopedPreference:context.scopedPreference,storage:context.localStorage,document});
 context.confirmAgentChannel=runInNewContext('('+line('async function confirmAgentChannel(')+')',context);
 const runtime={state:context.state,api:context.api,toast:context.toast,captureContext:capture,document,scopedPreference:context.scopedPreference,setLoading(){},setPageHeading(){},updateAgentNavigation(){},bindViewLinks(){},icon:()=>'',initials:()=>'',relativeTime:()=>'',escapeHtml:value=>String(value??'')};
 context.getAgentWorkspace=()=>code.promise;context.getAdministrationWorkspace=()=>code.promise;
 return {context,calls,notices,data,code,host,runtime,capture};
}
test('the actual scope transport guards requests, results and notices across identity/session/permission changes',async()=>{
 for(const invalidate of [c=>c.state.user.companyId=2,c=>c.state.user.id=2,c=>c.csrfToken='session2',c=>c.navigationToken++,c=>c.state.user.role='agent',c=>c.state.user.permissions={read:false},c=>c.state.view='contacts']){
  const f=fixture(),scope=f.capture('agent'),pending=scope.api('/api/agent/workspace');invalidate(f.context);f.data.resolve({secret:'old'});await assert.rejects(pending,error=>error.staleRequest===true);assert.equal(scope.isCurrent(),false);scope.toast('Old');assert.equal(f.notices.length,0);await assert.rejects(scope.api('/api/agent/workspace'),error=>error.staleRequest===true);assert.equal(f.calls.length,1);
 }
});
test('Agent and Knowledge lazy scopes reject current attendants before any read while managers retain access',async()=>{
 for(const view of ['agent','knowledge']){
  const denied=fixture(view);Object.assign(denied.context.state.user,{role:'admin',companyRole:'agent',isMaster:true,permissions:{'account.view':true}});
  const forbidden=denied.capture(view);assert.equal(forbidden.isCurrent(),false);await assert.rejects(forbidden.api('/api/'+view+'/workspace'),error=>error.staleRequest===true);assert.equal(denied.calls.length,0);
  const allowed=fixture(view);Object.assign(allowed.context.state.user,{role:'manager',companyRole:'manager'});const scope=allowed.capture(view),pending=scope.api('/api/'+view+'/workspace');allowed.data.resolve({current:true});assert.deepEqual(await pending,{current:true});assert.equal(allowed.calls.length,1);
 }
});
test('workspace wrappers overlap exact local reads with imports and never invoke a stale renderer',async()=>{
 for(const view of ['agent','administration']){const f=fixture(view),render=runInNewContext('('+line('async function '+(view==='agent'?'renderAgent':'renderAdministration')+'(')+')',f.context),pending=render();await tick();assert.equal(f.calls.length,view==='agent'?2:1);assert.equal(f.calls.at(-1).path,view==='agent'?'/api/agent/workspace?':'/api/administration/workspace');f.context.csrfToken='new-session';let paints=0;f.code.resolve({render:()=>paints++});f.data.reject(new Error('A failed prefetch is observed'));await pending;assert.equal(paints,0);}
});
test('the Administration wrapper passes its already-started observed read to the loaded renderer',async()=>{
 for(const failed of [false,true]){
  const f=fixture('administration'),render=runInNewContext('('+line('async function renderAdministration(')+')',f.context),pending=render();let initialRead,renders=0;
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].path,'/api/administration/workspace');
  f.code.resolve({render:options=>{renders++;initialRead=options.initialRead;return initialRead;}});await new Promise(resolve=>setImmediate(resolve));assert.equal(renders,1,'code can mount before the local read settles');
  if(failed)f.data.reject(new Error('Administration unavailable'));else f.data.resolve({companies:[],profile:{name:'Current company'},email:{configured:false}});
  await pending;const observed=await initialRead;
  if(failed)assert.match(observed.error.message,/Administration unavailable/);else assert.equal(observed.value.profile.name,'Current company');
  assert.equal(f.calls.length,1,'the renderer receives the same read instead of starting legacy prefetches');
 }
});
test('workspace wrappers render once after code is ready and preserve explicit Agent session queries',async()=>{
 const f=fixture();createAgentChannelSelection({state:f.context.state,scopedPreference:f.context.scopedPreference,storage:f.context.localStorage}).session(7);let renders=0;const render=runInNewContext('('+line('async function renderAgent()')+')',f.context),pending=render();await tick();assert.equal(f.calls.at(-1).path,'/api/agent/workspace?session_id=7');f.code.resolve({render:()=>{renders++;}});f.data.resolve({});await pending;assert.equal(renders,1);
});
test('the actual code loader shares an import and clears failed imports for an explicit retry',async()=>{
 const f=fixture();let count=0;f.context.agentWorkspace=null;f.context.loadAgentWorkspace=()=>{count++;return count===1?Promise.reject(new Error('Chunk missing')):Promise.resolve({createAgentWorkspace:()=>({render(){}})});};
 for(const key of ['state','api','document','escapeHtml','icon','initials','relativeTime','scopedPreference','setLoading','setPageHeading','toast','updateAgentNavigation','bindViewLinks'])if(!(key in f.context))f.context[key]=f.runtime[key];
 const get=runInNewContext('('+line('function getAgentWorkspace()')+')',f.context),a=get(),b=get();assert.equal(a,b);await assert.rejects(a,/Chunk missing/);assert.equal(f.context.agentWorkspace,null);assert.equal(typeof(await get()).render,'function');assert.equal(count,2);
});
test('the real Agent factory renders its data without relying on app module globals',async()=>{
 const f=fixture(),workspace=createAgentWorkspace(f.runtime),pending=workspace.render();assert.equal(f.calls[0].path,'/api/agent/workspace?');f.data.resolve({config:{name:'Agente teste',tone:'Consultivo',objective:'Atender',enabled:0},sessions:[],learning:[],session:null});await pending;assert.match(f.host.innerHTML,/Consultivo/);assert.match(f.host.innerHTML,/agent-command-form/);assert.equal(f.context.state.agentConfig.name,'Agente teste');
});
test('a late Agent data result cannot mutate another workspace even after the chunk has loaded',async()=>{
 const f=fixture(),workspace=createAgentWorkspace(f.runtime),pending=workspace.render();f.context.state.user.companyId=2;f.data.resolve({config:{name:'Old private'},sessions:[],learning:[],session:null});await assert.rejects(pending,error=>error.staleRequest===true);assert.equal(f.host.innerHTML,'');assert.equal(f.context.state.agentConfig,null);
});
test('feature modules stay out of the full eager dependency graph and module preloads',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../public/build/manifest.json',import.meta.url),'utf8')),seen=new Set();function visit(name){if(seen.has(name))return;seen.add(name);for(const dependency of manifest.outputs[name]?.staticImports||[])visit(dependency);}visit(manifest.script);
 for(const suffix of ['agent-workspace.js','administration-workspace.js','integrations-workspace.js']){const entry=Object.entries(manifest.outputs).find(([,value])=>value.entryPoint?.endsWith(suffix));assert.ok(entry,suffix);assert.equal(seen.has(entry[0]),false,suffix);assert.equal(manifest.preloads.includes(entry[0]),false,suffix);}
});

test('account intelligence deep links reach the loaded Administration renderer while sharing its initial read',async()=>{
 const f=fixture('administration'),render=runInNewContext('('+line('async function renderAdministration(')+')',f.context);let received;
 const pending=render({intelligence:'qualification'});f.code.resolve({render:options=>{received=options;return options.initialRead;}});f.data.resolve({company_id:1});await pending;assert.equal(received.intelligence,'qualification');assert.equal(f.calls.length,1);assert.equal(f.calls[0].path,'/api/administration/workspace');
});
