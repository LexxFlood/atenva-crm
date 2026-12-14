import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {agentChannelPath,createAgentChannelSelection} from '../public/assets/agent-channel-selection.js';
import {createAgentChannelConfirmation} from '../public/assets/agent-channel-confirmation.js';
import {workspaceWarmReads,workspaceWarmReadOptions} from '../public/assets/workspace-performance.js';

const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const extract=name=>app.match(new RegExp('function '+name+'\\([^]*?\\n}'))[0];
const line=name=>app.split('\n').find(value=>value.startsWith(name));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const scopedPreference=key=>'company:2:user:8:'+key;
function fixture(phone='941002'){
 const saved=new Map([[scopedPreference('agent-channel'),phone]]),state={user:{id:8,companyId:2,role:'admin',companyRole:'owner',permissions:{}},view:'contacts',agentCommandSessionId:999};
 const storage={getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)};
 return {state,storage};
}
function bindGate(context){
 context.navigationToken=1;context.companySwitchInProgress=false;context.agentChannelChangeSequence=0;context.knowledgeFormContext=null;context.knowledgeRenderVersion=0;
 context.agentChannelConfirmation=createAgentChannelConfirmation({state:context.state,scopedPreference:context.scopedPreference,storage:context.localStorage,document:context.document});
 context.confirmAgentChannel=runInNewContext('('+line('async function confirmAgentChannel(')+')',context);
 context.invalidateAgentChannelVisit=runInNewContext('('+line('function invalidateAgentChannelVisit(')+')',context);
}

test('a single-number agent entry validates metadata then overlaps its selected phone read with code',async()=>{
 const f=fixture(),calls=[],renders=[],selection=createAgentChannelSelection({state:f.state,scopedPreference,storage:f.storage});selection.current();f.state.agentChannelState.sessions['941002']=23;
 const host={isConnected:true,classList:{remove(){}},innerHTML:''};
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:f.state,scopedPreference,localStorage:f.storage,createAgentChannelSelection,URLSearchParams,document:{querySelector:selector=>selector==='#view-agent'?host:null},
  lazyWorkspaceContext:()=>({isCurrent:()=>true,api:async(path,options)=>{calls.push({path,options});return path==='/api/agent/channels'?{channels:[{phone_number_id:'941002'}]}:{name:'Current selected agent'};}}),
  getAgentWorkspace:async()=>({render:async options=>{renders.push(options);return options.initialRead;}})};
 bindGate(context);const render=runInNewContext('('+line('async function renderAgent(')+')',context);await render();
 assert.deepEqual(calls.map(call=>call.path),['/api/agent/channels','/api/agent/workspace?phone_number_id=941002&session_id=23']);assert.ok(calls.every(call=>call.options.fresh===true));assert.equal(renders[0].initialPhoneNumberId,'941002');
});

test('the actual Agent deep-link renderer cannot fetch a multi-number workspace before confirmation or after cancel',async()=>{
 const f=fixture(),calls=[],renders=[];let form,select,cancel;
 const control=()=>({handlers:{},addEventListener(type,fn){this.handlers[type]=fn;}});
 const host={isConnected:true,classList:{remove(){}},set innerHTML(html){this.markup=html;form=control();cancel=control();select={value:html.match(/<option value="(\d+)" selected/)?.[1]||'941001',focus(){}};},querySelector:selector=>({'[data-agent-channel-confirm-form]':form,'[data-agent-channel-confirm-select]':select,'[data-agent-channel-confirm-cancel]':cancel})[selector]};
 f.state.view='agent';const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:f.state,scopedPreference,localStorage:f.storage,createAgentChannelSelection,URLSearchParams,document:{querySelector:selector=>selector==='#view-agent'?host:null},
  lazyWorkspaceContext:()=>({isCurrent:()=>f.state.view==='agent',api:async(path,options)=>{calls.push({path,options});return path==='/api/agent/channels'?{channels:['941001','941002'].map(phone_number_id=>({phone_number_id}))}:{name:'Private agent'};}}),
  navigate:view=>{f.state.view=view;context.agentChannelConfirmation.invalidate();},getAgentWorkspace:async()=>({render:async options=>{renders.push(options);return options.initialRead;}})};
 bindGate(context);const render=runInNewContext('('+line('async function renderAgent(')+')',context),canceled=render();await tick();assert.deepEqual(calls.map(call=>call.path),['/api/agent/channels']);assert.equal(select.value,'941002');assert.equal(renders.length,0);cancel.handlers.click();await canceled;assert.equal(calls.length,1);assert.equal(host.markup,'');
 f.state.view='agent';context.navigationToken++;context.invalidateAgentChannelVisit();const pending=render();await tick();assert.equal(calls.length,2);assert.equal(renders.length,0);form.handlers.submit({preventDefault(){}});await pending;assert.equal(calls.at(-1).path,'/api/agent/workspace?phone_number_id=941002');assert.equal(renders.length,1);
});

function knowledgeFixture({removed=false}={}){
 const f=fixture('941001'),calls=[],documents=Promise.withResolvers();let current=true,metadataReads=0,form,select;
 const control=()=>({handlers:{},addEventListener(type,fn){this.handlers[type]=fn;}});
 const host={isConnected:true,classList:{remove(){}},markup:'',set innerHTML(html){this.markup=html;form=control();select={value:html.match(/<option value="(\d+)" selected/)?.[1]||'941002',focus(){}};},get innerHTML(){return this.markup;},querySelector:selector=>selector==='[data-agent-channel-confirm-form]'?form:selector==='[data-agent-channel-confirm-select]'?select:control()};
 const api=async(path,options)=>{calls.push({path,options});if(path==='/api/agent/channels'){metadataReads++;return {channels:(removed&&metadataReads>1?['941002','941003']:['941001']).map(phone_number_id=>({phone_number_id}))};}if(path==='/api/knowledge?include=channels&phone_number_id=941001')return documents.promise;assert.fail('Unexpected protected read: '+path);};
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:f.state,scopedPreference,localStorage:f.storage,createAgentChannelSelection,agentChannelPath,setLoading(){},ensureAgentChannelStyles(){},document:{querySelector:selector=>selector==='#view-knowledge'?host:null},lazyWorkspaceContext:()=>({isCurrent:()=>current,api})};
 bindGate(context);const render=runInNewContext('(async '+extract('renderKnowledge')+')',context);
 return {...f,calls,documents,host,render,context,leave:()=>{current=false;context.agentChannelConfirmation.invalidate();},confirm:()=>form.handlers.submit({preventDefault(){}})};
}

test('after automatic single-number entry, catalog and documents still share one atomic protected read',async()=>{
 const f=knowledgeFixture(),pending=f.render();await tick();
 assert.deepEqual(f.calls.map(call=>call.path),['/api/agent/channels','/api/knowledge?include=channels&phone_number_id=941001']);assert.ok(f.calls.every(call=>call.options.fresh===true));
 f.leave();f.documents.resolve({selected_phone_number_id:'941001',channels:[{phone_number_id:'941001'}],documents:[{title:'Old channel A'}]});await pending;assert.equal(f.host.innerHTML,'');assert.deepEqual(f.state.knowledge,[]);
});

test('a removed phone refreshes metadata and requires confirmation before reading any replacement',async()=>{
 const f=knowledgeFixture({removed:true}),pending=f.render();await tick();f.documents.reject(Object.assign(Error('Removed number'),{status:404}));await tick();
 assert.deepEqual(f.calls.map(call=>call.path),['/api/agent/channels','/api/knowledge?include=channels&phone_number_id=941001','/api/agent/channels']);assert.match(f.host.innerHTML,/Confirmar número/);assert.deepEqual(f.state.knowledge,[]);
 f.leave();await pending;assert.equal(f.host.innerHTML,'');assert.equal(f.calls.length,3);
});

function warmFixture(){
 const f=fixture('941001'),calls=[];let company=2,codeWarms=0;
 const scope=key=>'company:'+company+':user:8:'+key;
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:f.state,scopedPreference:scope,localStorage:{...f.storage,getItem:key=>key===scope('agent-channel')?'941001':null},createAgentChannelSelection,agentChannelPath,csrfToken:'session-one',
  document:{hidden:false},navigator:{connection:{}},workspaceWarmCount:0,workspaceWarmJobs:new Map(),workspaceWarmReads,workspaceWarmReadOptions,warmWorkspaceCode:async()=>{codeWarms++;},api:async(path,options)=>{calls.push({path,options});return {};}};
 const warm=runInNewContext('('+extract('warmWorkspace')+')',context);
 return {...f,context,calls,warm,codeWarms:()=>codeWarms,switchCompany:()=>{company=3;}};
}
test('pointer warming imports Agent and Knowledge code without fetching protected data',async()=>{
 const f=warmFixture();await f.warm('knowledge');await f.warm('agent');assert.deepEqual(f.calls,[]);assert.equal(f.codeWarms(),2);assert.equal(f.context.workspaceWarmCount,0);
});
test('attendant pointer warming cannot import or read Agent and Knowledge while manager warming remains available',async()=>{
 const denied=warmFixture();Object.assign(denied.state.user,{role:'admin',companyRole:'agent',isMaster:true,permissions:{'account.view':true}});
 for(const view of ['agent','knowledge'])await denied.warm(view);assert.deepEqual(denied.calls,[]);assert.equal(denied.codeWarms(),0);assert.equal(denied.context.workspaceWarmJobs.size,0);assert.equal(denied.context.workspaceWarmCount,0);
 const allowed=warmFixture();Object.assign(allowed.state.user,{role:'manager',companyRole:'manager'});for(const view of ['agent','knowledge'])await allowed.warm(view);assert.deepEqual(allowed.calls,[]);assert.equal(allowed.codeWarms(),2);
});
test('tenant changes during code warming cannot populate another company’s knowledge',async()=>{
 const f=warmFixture(),pending=Promise.withResolvers();f.context.warmWorkspaceCode=()=>pending.promise;const warming=f.warm('knowledge');f.switchCompany();pending.resolve();await warming;assert.deepEqual(f.calls,[]);assert.equal(f.state.knowledge,undefined);
});
