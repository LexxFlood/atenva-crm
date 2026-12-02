import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {agentChannelPath,createAgentChannelSelection,agentChannelPicker,ensureAgentChannelStyles} from '../public/assets/agent-channel-selection.js';
import {createAgentChannelConfirmation} from '../public/assets/agent-channel-confirmation.js';
import {prepareKnowledgeDraft} from '../public/assets/knowledge-file-import.js';
import {canAccessAgentKnowledge} from '../public/assets/agent-knowledge-access-policy.js';
import {whatsappNumberLabel} from '../public/assets/whatsapp-number-label.js';
const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const renderSource=source.slice(source.indexOf('async function renderKnowledge()'),source.indexOf('async function openClientOnboarding()'));
const saveSource=source.slice(source.indexOf("document.querySelector('#knowledge-form').addEventListener('submit'"),source.indexOf("document.querySelector('#task-form').addEventListener('submit'"));
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return{promise,resolve};};
const channels=[{phone_number_id:'111',display_phone_number:'+5511'},{phone_number_id:'222',display_phone_number:'+5522'}];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const state={view:'knowledge',user:{id:1,companyId:1,role:'admin'},knowledge:[]},calls=[],notices=[],storage=new Map();let readOverride,selector,save,gateForm,gateSelect,gateCancel;
 const control=()=>({handlers:{},addEventListener(name,fn){this.handlers[name]=fn;}}),host={isConnected:true,classList:{remove(){}},set innerHTML(html){this.markup=html;selector=control();gateForm=control();gateSelect={value:html.match(/<option value="(\d+)" selected/)?.[1]||'111',focus(){}};gateCancel=control();},querySelector:query=>({'[data-knowledge-channel]':selector,'[data-agent-channel-confirm-form]':gateForm,'[data-agent-channel-confirm-select]':gateSelect,'[data-agent-channel-confirm-cancel]':gateCancel})[query]||control(),querySelectorAll:()=>[]};
 const document={querySelector:query=>query==='#view-knowledge'?host:query==='#knowledge-form'?{addEventListener(name,fn){save=fn;}}:null};
 const context={state,document,prepareKnowledgeDraft,canAccessAgentKnowledge,whatsappNumberLabel,knowledgeRenderVersion:0,knowledgeFormContext:null,knowledgeSaveSequence:0,navigationToken:1,agentChannelChangeSequence:0,companySwitchInProgress:false,localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},agentChannelPath,createAgentChannelSelection,agentChannelPicker,ensureAgentChannelStyles,scopedPreference:key=>`${key}:${state.user.id}:${state.user.companyId}`,setLoading(){},escapeHtml:String,icon:()=>'',relativeTime:()=>'',agentLabel:()=> 'Atenva',toast:(...args)=>notices.push(args),navigate(view){state.view=view;context.agentChannelConfirmation.invalidate();},closeModals(){context.closed=(context.closed||0)+1;}};
 const response=phone=>({channels,selected_phone_number_id:phone,documents:[{id:1,title:phone==='222'?'Somente canal B':'Somente canal A',content:'Instrução oficial',category:'Playbook',status:'active'}]});
 const api=async(path,options={})=>{calls.push({path,options});if(readOverride){const value=readOverride(path,options);if(value!==undefined)return value;}if(path==='/api/agent/channels')return {channels,selected_phone_number_id:'111'};return response(new URL(path,'http://fixture').searchParams.get('phone_number_id')||'111');};
 context.lazyWorkspaceContext=()=>{const view=state.view,user=state.user,company=user.companyId;return{api,isCurrent:()=>state.view===view&&state.user===user&&state.user.companyId===company};};
 context.agentChannelConfirmation=createAgentChannelConfirmation({state,scopedPreference:context.scopedPreference,storage:context.localStorage,document});
 context.confirmAgentChannel=runInNewContext('('+source.split('\n').find(line=>line.startsWith('async function confirmAgentChannel('))+')',context);
 context.invalidateAgentChannelVisit=runInNewContext('('+source.split('\n').find(line=>line.startsWith('function invalidateAgentChannelVisit('))+')',context);
 runInNewContext(renderSource+'\nthis.render=renderKnowledge;',context);runInNewContext(saveSource,context);
 return{context,state,calls,notices,host,response,get selector(){return selector;},render:()=>context.render(),async open(phone='111'){const pending=context.render();await tick();gateSelect.value=phone;gateForm.handlers.submit({preventDefault(){}});await pending;},confirm(phone='111'){gateSelect.value=phone;gateForm.handlers.submit({preventDefault(){}});},cancel(){gateCancel.handlers.click();},override:fn=>readOverride=fn,save:(form)=>save({preventDefault(){},currentTarget:form})};
}

test('Knowledge selects the same channel as Agent and only reads that number’s documents',async()=>{
 const f=fixture(),pending=f.render();await tick();assert.deepEqual(f.calls.map(call=>call.path),['/api/agent/channels']);assert.doesNotMatch(f.host.markup,/Somente canal/);f.confirm('111');await pending;assert.deepEqual(f.calls.map(call=>call.path),['/api/agent/channels','/api/knowledge?include=channels&phone_number_id=111']);assert.match(f.host.markup,/data-knowledge-channel/);assert.match(f.host.markup,/Somente canal A/);assert.doesNotMatch(f.host.markup,/Somente canal B/);
 const changing=f.selector.handlers.change({currentTarget:{value:'222'}});await tick();assert.equal(f.calls.at(-1).path,'/api/agent/channels');assert.doesNotMatch(f.host.markup,/Somente canal/);f.confirm('222');await changing;assert.equal(f.calls.at(-1).path,'/api/knowledge?include=channels&phone_number_id=222');assert.match(f.host.markup,/Somente canal B/);assert.doesNotMatch(f.host.markup,/Somente canal A/);
 const agent=createAgentChannelSelection({state:f.state,scopedPreference:f.context.scopedPreference,storage:f.context.localStorage});assert.equal(agent.current(),'222');
});

test('a late knowledge read for A cannot paint documents or change current B selection',async()=>{
 const f=fixture(),old=deferred();f.override(path=>path==='/api/knowledge?include=channels&phone_number_id=111'?old.promise:undefined);const pending=f.render();await tick();f.confirm('111');await tick();const selection=createAgentChannelSelection({state:f.state,scopedPreference:f.context.scopedPreference,storage:f.context.localStorage});selection.select('222');const next=f.render();await tick();f.confirm('222');await next;const markup=f.host.markup;old.resolve(f.response('111'));await pending;assert.equal(f.host.markup,markup);assert.equal(f.state.knowledge[0].title,'Somente canal B');assert.equal(selection.current(),'222');assert.deepEqual(f.notices,[]);
});

function form(file){const submit={disabled:false};return{querySelector:()=>submit,submit,reset(){this.resets=(this.resets||0)+1;},values:new Map([['id',''],['title','Orientação'],['category','Livre'],['content','Conteúdo'],['priority','50'],['playbook',file]])};}
function data(form){return{get:key=>form.values.get(key),set:(key,value)=>form.values.set(key,value),has:key=>form.values.has(key)};}

test('a playbook file read started in A cannot be saved to B after channel changes',async()=>{
 const f=fixture();await f.open();const selection=createAgentChannelSelection({state:f.state,scopedPreference:f.context.scopedPreference}),snapshot=selection.snapshot(),old=deferred();f.context.knowledgeFormContext={isCurrent:()=>selection.matches(snapshot),api:()=>assert.fail('stale file cannot make a write')};f.context.FormData=class{constructor(value){return data(value);}};const fields=form({size:2,name:'old-a.txt',text:()=>old.promise}),pending=f.save(fields);selection.select('222');f.context.knowledgeFormContext={isCurrent:()=>true};old.resolve('OLD A CONTENT');await pending;assert.equal(fields.resets||0,0);assert.equal(f.context.closed||0,0);assert.deepEqual(f.notices,[]);assert.equal(fields.submit.disabled,false);
});

test('confirmed knowledge saves use their captured channel and late acknowledgements cannot close B’s form',async()=>{
 const f=fixture();await f.open();const selection=createAgentChannelSelection({state:f.state,scopedPreference:f.context.scopedPreference}),snapshot=selection.snapshot(),old=deferred(),writes=[];f.context.FormData=class{constructor(value){return data(value);}};f.context.knowledgeFormContext={isCurrent:()=>selection.matches(snapshot),api:(path,options)=>{writes.push({path:agentChannelPath(path,snapshot.phone),options});return old.promise;}};const fields=form(null),pending=f.save(fields);await tick();assert.equal(writes[0].path,'/api/knowledge?phone_number_id=111');selection.select('222');f.context.knowledgeFormContext={isCurrent:()=>true};old.resolve({id:4});await pending;assert.equal(fields.resets||0,0);assert.equal(f.context.closed||0,0);assert.deepEqual(f.notices,[]);
});

test('an attachment alone creates a source and repeated submits stay single-flight',async()=>{
 const f=fixture();await f.open();f.context.FormData=class{constructor(value){return data(value);}};const old=deferred(),writes=[],context={isCurrent:()=>true,api:(path,options)=>{writes.push({path,options});return old.promise;}};f.context.knowledgeFormContext=context;
 const fields=form({size:18,name:'Playbook.md',text:async()=> 'Orientação importada.'});fields.values.set('title','');fields.values.set('category','');fields.values.set('content','');
 const pending=f.save(fields);await f.save(fields);await tick();assert.equal(writes.length,1);assert.equal(writes[0].options.body.title,'Playbook');assert.equal(writes[0].options.body.content,'Orientação importada.');assert.equal(writes[0].options.body.category,'Playbook');old.resolve({id:4});await pending;assert.equal(fields.resets,1);assert.equal(f.context.closed,1);
});

test('a late acknowledgement cannot close a newly opened form on the same number',async()=>{
 const f=fixture();await f.open();f.context.FormData=class{constructor(value){return data(value);}};const old=deferred(),writes=[],context={isCurrent:()=>true,api:(path,options)=>{writes.push({path,options});return old.promise;}};f.context.knowledgeFormContext=context;
 const fields=form(null),pending=f.save(fields);await tick();assert.equal(writes.length,1);f.context.knowledgeSaveSequence++;f.context.knowledgeFormContext={isCurrent:()=>true};old.resolve({id:4});await pending;assert.equal(fields.resets||0,0);assert.equal(f.context.closed||0,0);assert.deepEqual(f.notices,[]);
});
