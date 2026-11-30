import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';

const source=readFileSync(new URL('../public/assets/deal-workspace.js',import.meta.url),'utf8');
const section=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)+from.length));
const logic=section(' function displayedImmediate(',' function captureFormDraft('),reader=section(' async function readSavedDeal(',' function showPendingMutation('),external=section(' function resumeMovementRefresh(',' function paintSavedRecord(');
const complete=source.split('\n').find(line=>line.startsWith('function completeDealRecord('));
const plain=value=>JSON.parse(JSON.stringify(value));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function record(overrides={}){return {id:41,contact_id:7,title:'Negócio atual',status:'open',stage_id:11,stage_name:'Entrada',pipeline_id:1,pipeline_name:'Vendas',pipeline_kind:'sales',workflow_uuid:'business-41-identity',workflow_version:3,updated_at:'2026-11-29T12:00:00Z',created_at:'2026-11-20',commercial_type:'lead',commercial_excluded:0,custom_fields:'{}',location:null,organization_id:null,conversation_id:22,contact_name:'Pessoa',whatsapp_profile_name:'Pessoa no WhatsApp',phone:'+5511990000000',email:null,company:null,source:'whatsapp',segment:null,sdr_notes:null,value_cents:10000,currency:'BRL',score:40,expected_close_at:null,owner_id:null,owner_name:null,owner_avatar:null,lead_source_id:null,lead_temperature:null,lead_source_manual:0,lead_source:null,origin_attribution:null,task_activity:{total:0},...overrides};}
function element(){const classes=new Set(),attrs=new Map();return {disabled:false,textContent:'',value:'',hidden:true,dataset:{},classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name);},contains:name=>classes.has(name)},setAttribute:(name,value)=>attrs.set(name,value),removeAttribute(name){attrs.delete(name);if(name==='hidden')this.hidden=false;},hasAttribute:name=>attrs.has(name),attrs};}
function fixture(){
 const stages=[{id:11,name:'Entrada',pipeline_id:1},{id:12,name:'Qualificado',pipeline_id:1},{id:13,name:'Proposta',pipeline_id:1}],users=[{id:7,name:'Admin',role:'admin'},{id:8,name:'Gestor',role:'manager'},{id:9,name:'Atendente',role:'agent'}];
 const ribbon=stages.map(stage=>{const button=element(),li=element();button.dataset.dealRibbonStage=String(stage.id);button.closest=()=>li;button.li=li;return button;});
 const owner=element(),ownerLabel=element();owner.querySelector=()=>ownerLabel;
 const fieldset=element(),save=element(),form={elements:{stage_id:{value:'11'},owner_id:{value:''},title:{value:'Título em rascunho'},contact_name:{value:'Nome em rascunho'}},querySelector:()=>fieldset,querySelectorAll:()=>[save]};
 const panel=element(),heading=element(),badge=element(),reload=element(),won=element(),lost=element(),remove=element();won.setAttribute('data-deal-won','');lost.setAttribute('data-deal-lost','');remove.setAttribute('data-deal-delete','');
 const elements=new Map([['[data-deal-form]',form],['[data-deal-owner-picker]',owner],['.deal-stage-panel',panel],['.deal-heading-meta .overline',heading],['.deal-page-status',badge],['[data-reload-deal]',reload]]),calls=[],pending=[],saved=[],errors=[],messages=[],painted=[];
 const context={record:record(),resources:{stages,users,catalogsReady:true},canEdit:true,canDelete:true,busy:false,noteBusy:false,emailBusy:false,dirty:true,emailDirty:true,noteDraft:'Anotação em rascunho',immediatePending:new Map(),immediateRunning:false,immediateActive:null,immediatePromise:null,externalRefreshPending:false,movementRefreshPending:false,movementRefreshLoading:false,current:true,dealId:41,
  root:{isConnected:true,dataset:{},querySelector:selector=>elements.get(selector)||null,querySelectorAll:selector=>selector==='[data-deal-ribbon-stage]'?ribbon:selector==='[data-deal-won],[data-deal-lost],[data-deal-delete]'?[won,lost,remove]:[]},
  document:{querySelector:()=>null},valid:()=>context.current,etag:value=>`${value.workflow_uuid}:${value.workflow_version}`,crypto:{randomUUID},queueMicrotask,
  relatedDrafts:false,hasRelatedDrafts:()=>context.relatedDrafts,status:(...args)=>messages.push(args),apiError:error=>errors.push(error),notify(){},refreshNotes(){},captureFormDraft:()=>null,
  paintSavedRecord:(value,draft)=>{painted.push({value,draft});context.record=value;},onSaved:(...args)=>saved.push(args),prepareMutation:async(_before,body)=>body,
  api:(path,options)=>{const deferred=Promise.withResolvers();calls.push({path,options});pending.push(deferred);return deferred.promise;}
 };
 const functions=runInNewContext(`${complete}\n${reader}\n${external}\n${logic}\n({queueImmediateMutation,syncImmediatePresentation,refreshExternal,resumeMovementRefresh})`,context);
 functions.syncImmediatePresentation();
 return {context,form,ribbon,ownerLabel,save,owner,reload,calls,pending,saved,errors,messages,painted,...functions};
}

test('rapid stage clicks highlight immediately and serialize the latest unsent stage against the last confirmed version',async()=>{
 const f=fixture(),draft=plain(f.form.elements),operation=f.queueImmediateMutation('stage_id',12);assert.equal(f.ribbon[1].li.classList.contains('current'),true);assert.equal(f.form.elements.stage_id.value,'12');assert.equal(f.ribbon[2].disabled,false);assert.equal(f.save.disabled,true);
 await tick();assert.equal(f.calls.length,1);f.queueImmediateMutation('stage_id',13);f.queueImmediateMutation('stage_id',11);assert.equal(f.ribbon[0].li.classList.contains('current'),true);assert.equal(f.calls.length,1);
 f.pending[0].resolve(record({stage_id:12,stage_name:'Qualificado',workflow_version:4,updated_at:'2026-11-29T12:01:00Z'}));await tick();assert.equal(f.calls.length,2);assert.equal(f.calls[1].options.body.stage_id,11);assert.equal(f.calls[1].options.body.expected_version,'business-41-identity:4');assert.equal(f.calls[1].options.headers['If-Match'],'business-41-identity:4');assert.equal(f.ribbon[0].li.classList.contains('current'),true);
 f.pending[1].resolve(record({workflow_version:5,updated_at:'2026-11-29T12:02:00Z'}));await operation;
 assert.equal(f.context.record.stage_id,11);assert.equal(f.context.record.workflow_version,5);assert.equal(f.saved.length,2);assert.deepEqual(plain(f.saved[0][1]),{fields:['stage_id'],immediate:true});assert.equal(f.painted.length,0);assert.equal(f.context.dirty,true);assert.equal(f.context.emailDirty,true);assert.equal(f.context.noteDraft,'Anotação em rascunho');
 assert.equal(f.form.elements.title.value,draft.title.value);assert.equal(f.form.elements.contact_name.value,draft.contact_name.value);assert.equal(f.save.disabled,false);assert.equal(f.context.busy,false);
});

test('responsible changes transfer immediately with guarded PATCHes while preserving unrelated drafts and the latest selected owner',async()=>{
 const f=fixture(),operation=f.queueImmediateMutation('owner_id',7);assert.equal(f.ownerLabel.textContent,'Admin');assert.equal(f.form.elements.owner_id.value,'7');await tick();assert.equal(f.calls[0].path,'/api/deals/41');assert.equal(f.calls[0].options.body.owner_id,7);assert.equal(f.calls[0].options.body.expected_deal_uuid,'business-41-identity');assert.ok(f.calls[0].options.headers['Idempotency-Key']);
 f.queueImmediateMutation('owner_id',8);f.queueImmediateMutation('owner_id',9);assert.equal(f.ownerLabel.textContent,'Atendente');
 f.pending[0].resolve(record({owner_id:7,owner_name:'Admin',workflow_version:4}));await tick();assert.equal(f.calls.length,2);assert.equal(f.calls[1].options.body.owner_id,9);assert.equal(f.calls[1].options.body.expected_version,'business-41-identity:4');assert.equal(f.ownerLabel.textContent,'Atendente');
 f.pending[1].resolve(record({owner_id:9,owner_name:'Atendente',workflow_version:5}));await operation;assert.equal(f.context.record.owner_id,9);assert.equal(f.form.elements.title.value,'Título em rascunho');assert.equal(f.context.dirty,true);assert.equal(f.painted.length,0);assert.deepEqual(plain(f.saved[1][1]),{fields:['owner_id'],immediate:true});
 const clear=f.queueImmediateMutation('owner_id',null);await tick();assert.equal(f.ownerLabel.textContent,'Sem responsável');f.pending[2].resolve(record({workflow_version:6}));await clear;assert.equal(f.context.record.owner_id,null);
});

test('an error rolls back only to the last confirmed stage and stale scopes never apply a late ACK or continue queued edits',async()=>{
 const f=fixture(),operation=f.queueImmediateMutation('stage_id',12);await tick();f.queueImmediateMutation('stage_id',13);f.pending[0].resolve(record({stage_id:12,stage_name:'Qualificado',workflow_version:4}));await tick();f.pending[1].reject(Object.assign(Error('Movimentação não permitida'),{statusCode:409}));await operation;
 assert.equal(f.context.record.stage_id,12);assert.equal(f.form.elements.stage_id.value,'12');assert.equal(f.ribbon[1].li.classList.contains('current'),true);assert.equal(f.saved.length,1);assert.equal(f.errors.length,1);assert.equal(f.form.elements.title.value,'Título em rascunho');assert.equal(f.context.immediatePending.size,0);
 const stale=fixture(),old=stale.queueImmediateMutation('owner_id',7);await tick();stale.queueImmediateMutation('stage_id',13);stale.context.current=false;stale.pending[0].resolve(record({owner_id:7,workflow_version:4}));await old;assert.equal(stale.saved.length,0);assert.equal(stale.calls.length,1);assert.equal(stale.context.record.workflow_version,3);
 const invalid=fixture();invalid.queueImmediateMutation('owner_id',999);invalid.queueImmediateMutation('stage_id',999);assert.equal(invalid.calls.length,0);
 const network=fixture(),transfer=network.queueImmediateMutation('owner_id',7);await tick();network.pending[0].reject(Error('A conexão foi interrompida.'));await transfer;
 assert.equal(network.context.record.owner_id,null);assert.equal(network.ownerLabel.textContent,'Sem responsável');assert.equal(network.form.elements.owner_id.value,'');assert.equal(network.form.elements.title.value,'Título em rascunho');assert.equal(network.context.dirty,true);assert.equal(network.saved.length,0);assert.equal(network.errors.length,1);
 const blocked=fixture();blocked.context.noteBusy=true;blocked.form.elements.owner_id.value='7';blocked.queueImmediateMutation('owner_id',7);assert.equal(blocked.form.elements.owner_id.value,'');assert.equal(blocked.calls.length,0);
});

test('external updates defer behind drafts and refresh authoritative metadata only after the drafts have been saved',async()=>{
 const f=fixture();f.refreshExternal();assert.equal(f.calls.length,0);assert.equal(f.context.externalRefreshPending,true);assert.equal(f.reload.hidden,false);assert.match(f.messages.at(-1)[0],/Salve seus rascunhos/);
 f.context.dirty=false;f.context.emailDirty=false;f.context.noteDraft='';f.resumeMovementRefresh();await tick();assert.equal(f.calls.length,1);assert.equal(f.calls[0].path,'/api/deals/41');assert.equal(f.calls[0].options.fresh,true);
 const external=record({owner_id:9,owner_name:'Atendente',stage_id:13,stage_name:'Proposta',workflow_version:8});f.pending[0].resolve(external);await tick();assert.equal(f.painted.length,1);assert.equal(f.context.record,external);assert.equal(f.context.externalRefreshPending,false);
 const css=readFileSync(new URL('../public/assets/deal-workspace.css',import.meta.url),'utf8');assert.match(css,/\.deal-stage-ribbon button:not\(:disabled\)\{cursor:pointer/);
});
