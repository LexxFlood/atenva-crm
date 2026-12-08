import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createInboxListDelta} from '../src/inbox-list-delta.js';
import {mergeInboxListUpdate} from '../public/assets/inbox-list-delta.js';

const scope=(companyId=1,id=1,sessionId=1,permissions={})=>({sessionId,user:{companyId,id,role:'agent',companyRole:'agent',permissions}});
const rows=(count=5)=>Array.from({length:count},(_,index)=>({id:index+1,name:`Pessoa ${index+1}`,last_message:'Mensagem original '.repeat(15),last_inbound_id:100-index,inbound_sort_ms:1000-index,business:{title:'Negócio',lead_source:{name:'Google',color:'#123456'}},inbox_preferences:{favorite:false}}));
const changed=original=>original.map((row,index)=>index===original.length-1?{...row,last_message:'Nova mensagem',last_message_id:999}:row);
const seed=(read,list,context=scope())=>read(list,context,{enabled:true,bootstrap:true});

test('versions are byte-identical to the legacy full-list SHA and unchanged reads remain small',()=>{
 const read=createInboxListDelta(),list=rows(),initial=seed(read,list);
 assert.equal(initial.list_version,createHash('sha256').update(JSON.stringify(list)).digest('hex'));
 assert.equal(initial.conversations,list);
 assert.deepEqual(read(list,scope(),{enabled:true,previousVersion:initial.list_version}),{conversations:null,list_version:initial.list_version});
 const legacy=read(changed(list),scope(),{previousVersion:initial.list_version});assert.ok(Array.isArray(legacy.conversations));assert.equal(legacy.list_delta,undefined);
});

test('one full DTO upsert and explicit removals reproduce authoritative data without timestamp invalidation',()=>{
 const read=createInboxListDelta(),original=rows(),initial=seed(read,original);
 const fresh=changed(original).filter(row=>row.id!==2);fresh.at(-1).business={title:'Renomeado sem updated_at',lead_source:{name:'Instagram',color:'#ff1234'}};fresh.at(-1).inbox_preferences.favorite=true;
 const response=read(fresh,scope(),{enabled:true,previousVersion:initial.list_version});
 assert.equal(response.conversations,null);assert.deepEqual(response.list_delta.removed,[2]);assert.deepEqual(response.list_delta.upserts,[fresh.at(-1)]);
 const merged=mergeInboxListUpdate(original,initial.list_version,response);
 assert.deepEqual(merged.conversations,fresh);assert.equal(merged.version,response.list_version);assert.equal(merged.changed,true);
 assert.equal(merged.conversations[0],original[0]);
});

test('cache miss, expired baseline, changed tenant/user/session/permissions and oversized delta safely replace full lists',()=>{
 let now=0;const read=createInboxListDelta({clock:()=>now,ttlMs:100}),original=rows(),initial=seed(read,original),fresh=changed(original);
 for(const context of [scope(2),scope(1,2),scope(1,1,2),scope(1,1,1,{'conversations.edit':false}),{...scope(),user:{...scope().user,role:'manager'}},{...scope(),user:{...scope().user,isGeneralAdmin:true}}]){
  const response=read(fresh,context,{enabled:true,previousVersion:initial.list_version});assert.equal(response.conversations,fresh);assert.equal(response.list_delta,undefined);
 }
 const unknown=read(fresh,scope(),{enabled:true,previousVersion:'not-retained'});assert.equal(unknown.conversations,fresh);
 now=101;assert.equal(read(original,scope(),{enabled:true,previousVersion:initial.list_version}).conversations,original);
 const rewritten=original.map(row=>({...row,name:'Renomeado',last_message:'Tudo mudou'.repeat(40)}));
 assert.equal(read(rewritten,scope(),{enabled:true,previousVersion:initial.list_version}).conversations,rewritten);
});

test('legacy sessions without an id remain isolated by their CSRF token and permission key order is stable',()=>{
 const read=createInboxListDelta(),original=rows(),context={...scope(1,1,null,{b:false,a:true}),csrfToken:'first'},initial=seed(read,original,context);
 const same={...context,user:{...context.user,permissions:{a:true,b:false}}};assert.equal(read(original,same,{enabled:true,previousVersion:initial.list_version}).conversations,null);
 assert.equal(read(original,{...same,csrfToken:'second'},{enabled:true,previousVersion:initial.list_version}).conversations,original);
});

test('snapshot limits bound versions, total fingerprints and a single huge list, with full fallback after eviction',()=>{
 for(const limits of [{maxSnapshots:1},{maxPerScope:1},{maxRows:5}]){
  const read=createInboxListDelta(limits),original=rows(),first=seed(read,original);seed(read,changed(original));
  assert.equal(read(original,scope(),{enabled:true,previousVersion:first.list_version}).conversations,original);
 }
 const read=createInboxListDelta({maxListRows:2}),original=rows(),first=seed(read,original);
 assert.equal(read(changed(original),scope(),{enabled:true,previousVersion:first.list_version}).conversations.length,5);
 const global=createInboxListDelta({maxSnapshots:1}),initial=seed(global,original);seed(global,original,scope(2));assert.equal(global(original,scope(),{enabled:true,previousVersion:initial.list_version}).conversations,original);
});

test('concurrent clients can independently advance from a retained baseline',()=>{
 const read=createInboxListDelta(),original=rows(),initial=seed(read,original),first=changed(original);
 read(first,scope(),{enabled:true,previousVersion:initial.list_version});
 const next=first.map(row=>row.id===1?{...row,name:'Atualização posterior'}:row),response=read(next,scope(),{enabled:true,previousVersion:initial.list_version});
 assert.deepEqual(response.list_delta.upserts.map(row=>row.id),[1,5]);
 assert.deepEqual(mergeInboxListUpdate(original,initial.list_version,response).conversations,next);
});

test('client preserves received chronology for outbound changes, inbound ties and batched deduplication',()=>{
 const original=rows(3),outbound={...original[2],last_message:'Saída recente',last_message_id:9999,last_message_at:'2099-01-01'};
 let result=mergeInboxListUpdate(original,'base',{list_version:'next',list_delta:{base_version:'base',upserts:[outbound,outbound],removed:[2,2]}});
 assert.deepEqual(result.conversations.map(row=>row.id),[1,3]);assert.equal(result.conversations[1].last_message_id,9999);
 const inbound={...outbound,inbound_sort_ms:1000,last_inbound_id:101};
 result=mergeInboxListUpdate(result.conversations,'next',{list_version:'third',list_delta:{base_version:'next',upserts:[inbound],removed:[]}});
 assert.deepEqual(result.conversations.map(row=>row.id),[3,1]);
});

test('stale or malformed deltas retain local state and clear version to recover a full list',()=>{
 const original=rows(),responses=[{base_version:'old',upserts:[],removed:[]},{base_version:'current',upserts:[{id:-1}],removed:[]},{base_version:'current',upserts:[],removed:['1']},{base_version:'current',upserts:null,removed:[]}];
 for(const list_delta of responses){const result=mergeInboxListUpdate(original,'current',{list_version:'new',list_delta});assert.equal(result.conversations,original);assert.equal(result.version,'');assert.equal(result.valid,false);}
 for(const response of [{list_version:'base',conversations:null},{list_version:'new',conversations:changed(original)},{list_version:'new',list_delta:{base_version:'base',upserts:[original[0]],removed:[]}}]){
  const result=mergeInboxListUpdate(original,'locally-invalidated',response,'base');assert.equal(result.conversations,original);assert.equal(result.version,'');assert.equal(result.valid,false);
 }
});

test('full responses replace fields, while canonical upserts remove stale local-only DTO fields',()=>{
 const original=rows(),local=original.map(row=>({...row,stale:true})),response={list_version:'next',list_delta:{base_version:'base',upserts:[original[0]],removed:[]}};
 assert.equal(mergeInboxListUpdate(local,'base',response).conversations[0].stale,undefined);
 const full=mergeInboxListUpdate(local,'base',{list_version:'fresh',conversations:[original[2],original[0],original[0]]});assert.deepEqual(full.conversations,[original[0],original[2]]);assert.equal(full.changed,true);
});

function livePoll(){
 const original=rows(),label={textContent:'Anterior',classList:{remove(){}}},success=[],timers=[],reads=[];let resolve;
 const state={user:{id:1,companyId:1,role:'agent',permissions:{}},view:'inbox',inboxRequestId:1,conversations:original,inboxListVersion:'base',conversationsLoadedAt:10};
 const context={state,csrfToken:'session',navigationToken:1,inboxLivePending:false,inboxDetailPending:null,navigator:{onLine:true},document:{hidden:false,querySelector:selector=>selector==='[data-inbox-live]'?label:selector==='#nav-unread'?{}:null},AbortController,URLSearchParams,Date,mergeInboxListUpdate,scopedPreference:key=>`${key}:${state.user?.companyId}:${state.user?.id}`,inboxPolling:{success:value=>success.push(value),failure(){}},scheduleInboxLive:delay=>timers.push(delay),contactDetailsAreOpen:()=>false,syncInboxFunnelStages(){},refreshInboxTags(){},filteredInboxRows:()=>[],api:(path,options)=>{reads.push({path,options});return new Promise(done=>resolve=done);}};
 const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');runInNewContext(app.slice(app.indexOf('async function refreshInboxLive('),app.indexOf("document.addEventListener('visibilitychange'"))+';this.poll=refreshInboxLive;',context);
 return {state,context,label,success,timers,reads,original,poll:context.poll,finish:response=>resolve(response)};
}

test('a current valid live list recovers loading controls after overlapping navigation; stale results cannot enable them',async()=>{
 for(const stale of [false,true]){
  const subject=livePoll(),classes=new Set(['inbox-loading']),search={disabled:true},count={textContent:'Carregando contatos…'},layout={classList:{contains:value=>classes.has(value),remove:value=>classes.delete(value)}},list={closest:()=>layout};
  subject.context.document.querySelector=selector=>selector==='#conversation-list'?list:selector==='#conversation-search'?search:selector==='.conversation-tools-heading>div>span'?count:selector==='[data-inbox-live]'?subject.label:selector==='#nav-unread'?{}:null;subject.context.updateInboxList=()=>{};
  const pending=subject.poll();if(stale)subject.state.user.companyId++;subject.finish({conversations:changed(subject.original),list_version:'next',messages:[],statuses:[]});await pending;
  assert.equal(search.disabled,stale);assert.equal(classes.has('inbox-loading'),stale);assert.equal(count.textContent,stale?'Carregando contatos…':`${subject.state.conversations.length} contatos`);
 }
});

test('live polling waits for the current detail load and still rejects a stale tenant after that load settles',async()=>{
 const subject=livePoll();subject.context.inboxDetailPending=subject.state.inboxRequestId;
 await subject.poll();assert.equal(subject.reads.length,0,'Current detail loading must not start a competing live read');assert.equal(subject.context.inboxLivePending,false);assert.equal(subject.timers.length,1);assert.equal(subject.state.conversations,subject.original);
 subject.context.inboxDetailPending=null;const pending=subject.poll();assert.equal(subject.reads.length,1,'Polling resumes when the current detail request settles');assert.match(subject.reads[0].path,/^\/api\/inbox\/updates\?/);
 subject.state.user.companyId++;subject.finish({conversations:changed(subject.original),list_version:'next',messages:[],statuses:[]});await pending;
 assert.equal(subject.state.conversations,subject.original);assert.equal(subject.state.inboxListVersion,'base');assert.equal(subject.label.textContent,'Anterior');assert.deepEqual(subject.success,[]);assert.equal(subject.timers.length,2);
});

test('live polling rejects late user/session/permission/navigation responses before list or selected detail can change',async()=>{
 for(const invalidate of [subject=>subject.state.user.id++,subject=>subject.context.csrfToken='different',subject=>subject.state.user.permissions={'conversations.edit':false},subject=>subject.context.navigationToken++,subject=>subject.state.user.companyId++]){
  const subject=livePoll(),pending=subject.poll();invalidate(subject);subject.finish({conversations:changed(subject.original),list_version:'next',messages:[],statuses:[]});await pending;
  assert.equal(subject.state.conversations,subject.original);assert.equal(subject.state.inboxListVersion,'base');assert.equal(subject.label.textContent,'Anterior');assert.equal(subject.success.length,0);
 }
});

test('an invalidated in-flight baseline stays stale and requests one prompt full recovery',async()=>{
 const subject=livePoll(),pending=subject.poll();subject.state.inboxListVersion='';subject.finish({conversations:null,list_version:'next',list_delta:{base_version:'base',upserts:[subject.original[0]],removed:[]},messages:[],statuses:[]});await pending;
 assert.equal(subject.state.conversations,subject.original);assert.equal(subject.state.inboxListVersion,'');assert.equal(subject.state.conversationsLoadedAt,0);assert.equal(subject.label.textContent,'Sincronizando…');assert.deepEqual(subject.success,[]);assert.deepEqual(subject.timers,[1000]);
});
