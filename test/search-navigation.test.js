import test from 'node:test';
import assert from 'node:assert/strict';
import {createSearchNavigator} from '../public/assets/search-navigation.js';

const deferred=()=>Promise.withResolvers();
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const plain=value=>JSON.parse(JSON.stringify(value));
function fixture({actions=[],responses={},pendingReads=false,pendingNavigation=false}={}){
 const calls=[],navigations=[],opens=[],prepared=[],remembered=[],clicks=[],focuses=[],scrolls=[],readGate=deferred(),navigationGate=deferred();
 let authority='company-one:user-three:session-one:admin',navigation=1,valid=true;
 const state={view:'overview',selectedPipelineId:1,contacts:[{id:99,name:'Already loaded own contact'}],organizations:[]};
 function node(tag='div',values={}){
  const attributes={},value={tagName:tag.toUpperCase(),isConnected:true,hidden:false,disabled:false,children:[],dataset:{},attributes,
   append(child){child.parentElement=this;this.children.push(child);},setAttribute(name,text){attributes[name]=String(text);},
   focus:()=>focuses.push(value),scrollIntoView:options=>scrolls.push({node:value,options}),click(){clicks.push(value);return this.onclick?.();},
   querySelector(selector){if(selector==='summary')return this.summary||null;if(selector==='[role="alert"]')return this.children.find(child=>child.attributes.role==='alert')||null;return this.selectors?.[selector]||null;},querySelectorAll(selector){return this.groups?.[selector]||[];},...values};return value;
 }
 const detailModal=node('div',{hidden:false}),header=node('div'),taskButton=node('button'),detail=node();let markup='';
 Object.defineProperty(detail,'innerHTML',{get:()=>markup,set(value){markup=String(value);detail.children=[taskButton];}});
 header.after=child=>{child.parentElement=detail;detail.children.push(child);};
 detail.querySelector=selector=>selector==='.contact-popup-head'?header:selector==='button'?taskButton:null;
 const roots=Object.fromEntries(['pipeline','contacts','inbox','tasks','forms','knowledge','automations','administration','meta','agent'].map(view=>[view,node()]));
 const stage=node('section',{dataset:{stage:'17'}});roots.pipeline.selectors={'[data-stage="17"]':stage};
 const document={createElement:tag=>node(tag),querySelector:selector=>selector==='#detail-modal-content'?detail:selector==='#detail-modal'?detailModal:selector.startsWith('#view-')?roots[selector.slice(6)]||null:null};
 const records={
  '/api/contacts/7':{id:7,name:'Fresh contact',company:'Fresh company',deal_count:1,deal_id:41,conversation_id:70},
  '/api/organizations':[{id:12,name:'Owned organization'}],
  '/api/deals/41':{id:41,contact_id:7,title:'Fresh business',pipeline_id:13,stage_id:17},
  '/api/tasks/9':{id:9,title:'Ligar para a pessoa',description:'<img src=x onerror=bad()>',due_at:'2026-11-24T15:00:00Z',status:'pending'},...responses
 };
 const navigator=createSearchNavigator({state,document,actions,getAuthority:()=>authority,getNavigationToken:()=>navigation,
  api:async(path,options={})=>{assert.ok(!options.method||options.method==='GET','search navigation must never submit a write');calls.push({path,options});if(pendingReads)await readGate.promise;assert.ok(Object.hasOwn(records,path),`unexpected read ${path}`);return structuredClone(records[path]);},
  navigate:async(view,payload,options)=>{navigations.push({view,payload,options});navigation++;state.view=view;if(pendingNavigation)await navigationGate.promise;},
  closeModals:()=>{detailModal.hidden=true;},openModal:name=>{opens.push({type:'modal',name});detailModal.hidden=false;},
  openContactDetail:id=>{opens.push({type:'contact',id,record:state.contacts.find(contact=>contact.id===id)});detail.children=[header];detailModal.hidden=false;},
  openDealDetail:async(id,record)=>{opens.push({type:'deal',id,record});navigation++;state.view='deal';},
  openTaskModal:()=>opens.push({type:'newTask'}),openNewDeal:()=>opens.push({type:'newDeal'}),openNewPipeline:()=>opens.push({type:'newPipeline'}),openPipelineEditor:()=>opens.push({type:'editPipeline'}),openManualConversation:()=>opens.push({type:'newConversation'}),openTextSizeSettings:()=>opens.push({type:'reading'}),
  preparePipeline:options=>{prepared.push(options);if(options.pipelineId)state.selectedPipelineId=options.pipelineId;},rememberCompany:id=>remembered.push(id),escapeHtml:escape,dateFromUtc:value=>new Date(value)});
 return {navigator,state,document,roots,detail,detailModal,stage,taskButton,calls,navigations,opens,prepared,remembered,clicks,focuses,scrolls,readGate,navigationGate,
  isValid:()=>valid,set valid(value){valid=value;},set authority(value){authority=value;},navigateAwayAndBack(){navigation++;state.view='contacts';navigation++;state.view='pipeline';},links:()=>detail.children.find(child=>child.className==='modal-actions record-search-contact-links')};
}

test('a contact result loads current owned records concurrently and its links use fresh business and conversation identities',async()=>{
 const f=fixture({pendingReads:true}),pending=f.navigator.onResult({type:'contact',id:7,deal_id:40,conversation_id:69},f.isValid);
 assert.deepEqual(f.calls.map(call=>call.path),['/api/contacts/7','/api/organizations']);assert.equal(f.calls[0].options.fresh,true);assert.equal(f.opens.length,0);
 f.readGate.resolve();await pending;assert.equal(f.opens[0].type,'contact');assert.equal(f.opens[0].id,7);assert.equal(f.opens[0].record.name,'Fresh contact');assert.equal(f.state.contacts.length,2);assert.equal(f.state.organizations[0].id,12);
 const links=f.links();assert.ok(links);assert.deepEqual(links.children.map(button=>button.textContent),['Abrir negócio','Ir para a conversa']);
 await links.children[0].onclick();assert.equal(f.calls.at(-1).path,'/api/deals/41');assert.equal(f.calls.at(-1).options.fresh,true);assert.equal(f.opens.at(-1).type,'deal');assert.equal(f.opens.at(-1).id,41);assert.equal(f.state.selectedPipelineId,13);assert.equal(f.calls.some(call=>call.path==='/api/deals/40'),false);
 const conversation=fixture();await conversation.navigator.onResult({type:'contact',id:7,conversation_id:69},conversation.isValid);await conversation.links().children.find(button=>button.textContent==='Ir para a conversa').onclick();
 assert.deepEqual(plain(conversation.navigations),[{view:'inbox',payload:70,options:{force:true}}]);
});

test('fresh contacts with zero or multiple businesses expose no arbitrary business shortcut',async()=>{
 for(const count of [0,2]){
  const f=fixture({responses:{'/api/contacts/7':{id:7,name:'Fresh contact',deal_count:count,deal_id:count?55:null,conversation_id:70}}});
  await f.navigator.onResult({type:'contact',id:7,deal_id:41,deal_count:1,conversation_id:69},f.isValid);
  assert.equal(f.links().children.some(button=>button.textContent==='Abrir negócio'),false);assert.equal(f.links().children.some(button=>button.textContent==='Ir para a conversa'),true);assert.equal(f.calls.some(call=>call.path.startsWith('/api/deals/')),false);
 }
});

test('a business result opens its fresh business page and never uses a stale pipeline supplied by the search row',async()=>{
 const f=fixture();await f.navigator.onResult({type:'deal',id:41,pipeline_id:2,title:'Stale title'},f.isValid);
 assert.deepEqual(f.calls.map(call=>call.path),['/api/deals/41']);assert.equal(f.calls[0].options.fresh,true);assert.equal(f.state.selectedPipelineId,13);assert.equal(f.opens[0].record.title,'Fresh business');assert.equal(f.opens[0].record.stage_id,17);assert.equal(f.opens[0].id,41);assert.equal(f.navigations.length,0);
});

test('changing the search query during a contact, business or task read ignores the obsolete result',async()=>{
 for(const result of [{type:'contact',id:7},{type:'deal',id:41},{type:'task',id:9}]){
  const f=fixture({pendingReads:true}),pending=f.navigator.onResult(result,f.isValid);f.valid=false;f.readGate.resolve();await pending;
  assert.equal(f.opens.length,0);assert.equal(f.navigations.length,0);assert.equal(f.state.contacts.length,1);assert.equal(f.state.contacts[0].id,99);assert.equal(f.state.selectedPipelineId,1);assert.equal(f.detail.innerHTML,'');
 }
});

test('replaced authority or navigating away and back during a record read cannot open its old result',async()=>{
 for(const result of [{type:'contact',id:7},{type:'deal',id:41},{type:'task',id:9}])for(const invalidate of [f=>{f.authority='company-one:user-three:session-two:admin';},f=>f.navigateAwayAndBack()]){
  const f=fixture({pendingReads:true}),pending=f.navigator.onResult(result,f.isValid);invalidate(f);f.readGate.resolve();await pending;
  assert.equal(f.opens.length,0,`${result.type} must not reopen after its navigation context changes`);assert.equal(f.navigations.length,0);assert.equal(f.state.contacts.length,1);assert.equal(f.state.selectedPipelineId,1);assert.equal(f.detail.innerHTML,'');
 }
});

test('pipeline and stage results request the correct fresh workspace and focus the owned stage in Kanban',async()=>{
 const f=fixture();await f.navigator.onResult({type:'stage',id:17,pipeline_id:13,stage_id:17},f.isValid);
 assert.deepEqual(plain(f.prepared),[{pipelineId:13,mode:'kanban'}]);assert.deepEqual(plain(f.navigations),[{view:'pipeline',payload:{fresh:true},options:{force:true}}]);assert.equal(f.state.selectedPipelineId,13);assert.equal(f.focuses.at(-1),f.stage);assert.equal(f.scrolls.at(-1).node,f.stage);assert.equal(f.stage.attributes.tabindex,'-1');assert.equal(f.calls.length,0);
 const pipeline=fixture();await pipeline.navigator.onResult({type:'pipeline',id:13},pipeline.isValid);assert.equal(pipeline.prepared[0].pipelineId,13);assert.deepEqual(plain(pipeline.navigations[0]),{view:'pipeline',payload:{fresh:true},options:{force:true}});
 const unavailable=fixture();await assert.rejects(()=>unavailable.navigator.onResult({type:'stage',id:99,pipeline_id:13},unavailable.isValid),/não está mais visível/);assert.equal(unavailable.focuses.length,0);
});

test('an obsolete workspace navigation cannot click or scroll after another navigation or authority change',async()=>{
 const actions=[{id:'create-business',view:'pipeline',action:'newDeal'}];
 for(const invalidate of [f=>f.navigateAwayAndBack(),f=>{f.authority='company-two:user-three:session-one:admin';}]){
  const f=fixture({pendingNavigation:true}),pending=f.navigator.onResult({type:'stage',id:17,pipeline_id:13},f.isValid);invalidate(f);f.navigationGate.resolve();await pending;assert.equal(f.focuses.length,0);assert.equal(f.scrolls.length,0);
  const local=fixture({actions,pendingNavigation:true}),opening=local.navigator.onAction({id:'create-business',view:'pipeline'});invalidate(local);local.navigationGate.resolve();await opening;assert.equal(local.opens.length,0);assert.equal(local.calls.length,0);
 }
});

test('local actions resolve only canonical allowed descriptors and cannot inject navigation or controls',async()=>{
 const actions=[{id:'create-task',view:'tasks',action:'newTask'},{id:'reading',view:'administration',action:'reading'}],f=fixture({actions});
 await f.navigator.onAction({id:'unknown',view:'administration',action:'selector',selector:'#delete-user'});assert.equal(f.navigations.length,0);assert.equal(f.opens.length,0);
 await f.navigator.onAction({id:'create-task',view:'administration',action:'newPipeline',selector:'#delete-user',section:'#admin-users'});
 assert.deepEqual(plain(f.navigations),[{view:'tasks',payload:{refresh:true},options:{force:true}}]);assert.deepEqual(f.opens,[{type:'newTask'}]);assert.equal(f.clicks.length,0);assert.equal(f.calls.length,0);
 const revoked=fixture({actions});revoked.authority='same-user:permission-revoked';await revoked.navigator.onAction({id:'create-task',view:'tasks'});assert.equal(revoked.navigations.length,0);assert.equal(revoked.opens.length,0);
});

test('task results read current task details, escape their content and open the existing calendar without a write',async()=>{
 const f=fixture();await f.navigator.onResult({type:'task',id:9,title:'Stale task'},f.isValid);
 assert.deepEqual(f.calls.map(call=>call.path),['/api/tasks/9']);assert.equal(f.calls[0].options.fresh,true);assert.match(f.detail.innerHTML,/Ligar para a pessoa/);assert.match(f.detail.innerHTML,/&lt;img/);assert.doesNotMatch(f.detail.innerHTML,/<img/);assert.equal(f.opens.at(-1).name,'detail-modal');
 f.taskButton.onclick();assert.equal(f.state.taskView,'day');assert.equal(f.state.taskCalendarDate.toISOString(),'2026-11-24T15:00:00.000Z');assert.deepEqual(plain(f.navigations.at(-1)),{view:'tasks',payload:{refresh:true},options:{force:true}});
});

test('intelligence shortcuts and legacy qualification descriptors navigate without triggering a write',async()=>{
 for(const action of [{id:'new-qualification',view:'administration',action:'intelligence',intelligence:'qualification'},{id:'new-advancement',view:'administration',action:'intelligence',intelligence:'automatic_advancement'},{id:'old-playbook',view:'administration',action:'playbook'}]){
  const f=fixture({actions:[action]});await f.navigator.onNavigate(action.view,{id:action.id});assert.deepEqual(plain(f.navigations),[{view:'administration',payload:{intelligence:action.intelligence||'qualification'},options:{force:true}}]);assert.equal(f.calls.length,0);
 }
});
