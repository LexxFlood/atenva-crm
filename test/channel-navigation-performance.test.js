import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {agentChannelPath,createAgentChannelSelection} from '../public/assets/agent-channel-selection.js';
import {workspaceWarmReads,workspaceWarmReadOptions} from '../public/assets/workspace-performance.js';

const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const extract=name=>app.match(new RegExp('function '+name+'\\([^]*?\\n}'))[0];
const scopedPreference=key=>'company:2:user:8:'+key;
function fixture(phone='941002'){
 const saved=new Map([[scopedPreference('agent-channel'),phone]]),state={user:{id:8,companyId:2,role:'admin',companyRole:'owner',permissions:{}},view:'contacts',agentCommandSessionId:999};
 const storage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)};
 return {state,storage};
}
test('the actual agent first read restores persisted phone before loading and does not borrow a session from another phone',async()=>{
 const f=fixture(),calls=[],renders=[],selection=createAgentChannelSelection({state:f.state,scopedPreference,storage:f.storage});selection.current();f.state.agentChannelState.sessions['941002']=23;
 const context={state:f.state,scopedPreference,localStorage:f.storage,createAgentChannelSelection,URLSearchParams,
  lazyWorkspaceContext:()=>({isCurrent:()=>true,api:async(path,options)=>{calls.push({path,options});return {name:'Current selected agent'};}}),
  getAgentWorkspace:async()=>({render:async options=>{renders.push(options);return options.initialRead;}})};
 const render=runInNewContext('('+app.split('\n').find(line=>line.startsWith('async function renderAgent('))+')',context);await render();
 assert.equal(calls.length,1);assert.equal(calls[0].path,'/api/agent/workspace?phone_number_id=941002&session_id=23');assert.equal(calls[0].options.fresh,true);assert.equal(renders[0].initialPhoneNumberId,'941002');
});

function knowledgeFixture(){
 const f=fixture('941001'),calls=[],catalog=Promise.withResolvers(),fallback=Promise.withResolvers();
 let current=true;
 const host={isConnected:true,classList:{remove(){}},innerHTML:''};
 const api=async(path,options)=>{calls.push({path,options});if(path==='/api/knowledge?include=channels&phone_number_id=941001')return catalog.promise;if(path==='/api/knowledge?include=channels')return fallback.promise;assert.fail('Unexpected channel read: '+path);};
 const context={state:f.state,scopedPreference,localStorage:f.storage,createAgentChannelSelection,agentChannelPath,knowledgeRenderVersion:0,setLoading(){},ensureAgentChannelStyles(){},document:{querySelector:()=>host},
  lazyWorkspaceContext:()=>({isCurrent:()=>current,api})};
 const render=runInNewContext('(async '+extract('renderKnowledge')+')',context);
 return {...f,calls,catalog,fallback,host,render,leave:()=>{current=false;}};
}
test('channel catalog and documents share one atomic read, while leaving prevents every old paint',async()=>{
 const f=knowledgeFixture(),pending=f.render();
 assert.deepEqual(f.calls.map(call=>call.path),['/api/knowledge?include=channels&phone_number_id=941001']);
 assert.ok(f.calls.every(call=>call.options.fresh===true));
 f.leave();f.catalog.resolve({selected_phone_number_id:'941001',channels:[{phone_number_id:'941001'}],documents:[{title:'Old channel A'}]});await pending;
 assert.equal(f.host.innerHTML,'');assert.equal(f.state.knowledge,undefined);
});
test('a removed saved phone retries one combined read and never paints after the user leaves',async()=>{
 const f=knowledgeFixture(),pending=f.render();
 f.catalog.reject(Object.assign(Error('Removed number'),{status:404}));
 await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(f.calls.map(call=>call.path),['/api/knowledge?include=channels&phone_number_id=941001','/api/knowledge?include=channels']);
 assert.equal(f.state.knowledge,undefined);f.leave();f.fallback.resolve({selected_phone_number_id:'941002',channels:[{phone_number_id:'941002'}],documents:[{title:'Current number B'}]});await pending;assert.equal(f.host.innerHTML,'');
});

function warmFixture(){
 const f=fixture('941001'),calls=[];let company=2;
 const scope=key=>'company:'+company+':user:8:'+key;
 const context={state:f.state,scopedPreference:scope,localStorage:{...f.storage,getItem:key=>key===scope('agent-channel')?'941001':null},createAgentChannelSelection,agentChannelPath,csrfToken:'session-one',
  document:{hidden:false},navigator:{connection:{}},workspaceWarmCount:0,workspaceWarmJobs:new Map(),workspaceWarmReads,workspaceWarmReadOptions,warmWorkspaceCode:async()=>{},
  api:async(path,options)=>{calls.push({path,options});return {selected_phone_number_id:'941001',channels:[{phone_number_id:'941001'}]};}};
 const warm=runInNewContext('('+extract('warmWorkspace')+')',context);
 return {...f,context,calls,warm,switchCompany:()=>{company=3;}};
}
test('knowledge pointer warming fetches the selected owned number and its documents in one scoped read',async()=>{
 const f=warmFixture();await f.warm('knowledge');
 assert.deepEqual(f.calls.map(call=>call.path),['/api/knowledge?include=channels&phone_number_id=941001']);
 assert.ok(f.calls.every(call=>call.options.warmIntent===true));assert.equal(f.context.workspaceWarmCount,0);
});
test('an old tenant combined warm response cannot update selection or documents after switching organization',async()=>{
 const f=warmFixture(),pending=Promise.withResolvers();f.context.api=async(path,options)=>{f.calls.push({path,options});return pending.promise;};
 const warming=f.warm('knowledge');f.switchCompany();pending.resolve({selected_phone_number_id:'941001'});await warming;
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].path,'/api/knowledge?include=channels&phone_number_id=941001');assert.equal(f.state.knowledge,undefined);assert.equal(f.state.agentPhoneNumberId,'941001');
});
