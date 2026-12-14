import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {workflowMoveFields} from '../public/assets/workflow-move.js';

const source=readFileSync(new URL('../public/assets/pipeline-workflow.js',import.meta.url),'utf8');
const constants=source.slice(0,source.indexOf('function modal(')).replace(/^import .*;\r?\n/gm,'');
const actual=source.slice(source.indexOf('export async function openDealWorkflow('),source.indexOf('\nasync function fillLossFields(')).replace(/^export /,'');
assert.ok(actual.includes('async function openDealWorkflow('),'execute the actual history controller');
const toDataset=name=>name.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());

function host(){
 let html='',nodes=[];
 const attributes={};
 const root={isConnected:true,attributes,setAttribute(name,value){attributes[name]=String(value);},removeAttribute(name){delete attributes[name];},get innerHTML(){return html;},set innerHTML(value){
  html=String(value);nodes.forEach(node=>node.isConnected=false);nodes=[];
  for(const tag of html.matchAll(/<(button|select|input|form|span|p)\b([^>]*)>/g)){
   const attributes={};for(const attribute of tag[2].matchAll(/([^\s=]+)(?:="([^"]*)"|='([^']*)'|=([^\s>]+))?/g))attributes[attribute[1]]=attribute[2]??attribute[3]??attribute[4]??'';
   const events=new Map(),node={tagName:tag[1].toUpperCase(),attributes,dataset:{},disabled:Object.hasOwn(attributes,'disabled'),value:attributes.value||'',textContent:'',isConnected:true,
    setAttribute(name,value){attributes[name]=String(value);},removeAttribute(name){delete attributes[name];},addEventListener(event,callback){events.set(event,callback);},
    querySelector:selector=>root.querySelector(selector),querySelectorAll:selector=>root.querySelectorAll(selector),
    async fire(type){const event={target:node,currentTarget:node,preventDefault(){}};const handler=node['on'+type]||events.get(type);return handler?.(event);}};
   for(const [name,value]of Object.entries(attributes))if(name.startsWith('data-'))node.dataset[toDataset(name.slice(5))]=value;
   nodes.push(node);
  }
 },querySelector(selector){return this.querySelectorAll(selector)[0]||null;},querySelectorAll(selector){
  return nodes.filter(node=>selector.split(',').some(part=>{
   const item=part.trim(),attribute=item.match(/^\[([^=\]]+)(?:=["']?([^\]"']+)["']?)?\]$/);
   return attribute?Object.hasOwn(node.attributes,attribute[1])&&(attribute[2]===undefined||node.attributes[attribute[1]]===attribute[2]):item.toUpperCase()===node.tagName;
  }));
 }};
 return root;
}

function fixture({status='open',canEdit=true,pauseMutation=false,failMutation=false,failRefresh=false,ackTransform=value=>value,lossSelection={lost_reason_id:5,lost_reason_details:'Motivo específico',recovery_strategy:'arquivar'}}={}){
 const content=host(),dialog={isConnected:true,attributes:{},setAttribute(name,value){this.attributes[name]=String(value);},removeAttribute(name){delete this.attributes[name];},close(){this.isConnected=false;}};
 const mutations=[],reads=[],errors=[],forms=[],changedDetails=[],lossPrompts=[];let modalCount=0,changes=0,current=true;
 const gate=Promise.withResolvers();
 const detail={enabled:true,pipeline_revision:3,stage_policy:{stage_type:'LEAD'},etag:'stable-uuid:7',deal:{id:42,pipeline_id:8,workflow_uuid:'stable-uuid',workflow_version:7,stage_id:1,status,value_cents:0,currency:'BRL'},
  stages:[{id:1,name:'Entrada',type:'LEAD',is_visible:true},{id:2,name:'Qualificado',type:'QUALIFIED',is_visible:true},{id:3,name:'Ganho',type:'WON',is_visible:true},{id:4,name:'Perdido',type:'LOST',is_visible:true}],
  control:{hold_policy:'none'},alerts:[],history:[],events:[],actions:[],suggestions:[{id:9,to_stage_id:2,to_name:'Qualificado',confidence:0.9,reason:'Sugestão já analisada pela equipe.'}]};
 const api=async(path,options={})=>{
  if(!options.method||options.method==='GET'){reads.push(path);assert.equal(path,'/api/deals/42/workflow');if(failRefresh&&reads.length>1)throw Object.assign(Error('Fixture refresh unavailable'),{status:503});return structuredClone(detail);}
  mutations.push({path,options});if(pauseMutation)await gate.promise;if(failMutation)throw Object.assign(Error('Fixture conflict'),{status:409});
  const suggestion=path==='/api/pipeline-workflow/suggestions/9';
  if(path.endsWith('/move')||path.endsWith('/reopen')||suggestion){
   const from=detail.deal.stage_id,target=detail.stages.find(stage=>stage.id===(suggestion?detail.suggestions[0].to_stage_id:options.body.to_stage_id));detail.deal.stage_id=target.id;detail.deal.status=suggestion?'open':options.body.status;detail.deal.workflow_version++;detail.etag=`stable-uuid:${detail.deal.workflow_version}`;
   detail.history.unshift({id:detail.deal.workflow_version,from_name:detail.stages.find(stage=>stage.id===from).name,to_name:target.name,reason:'Etapa confirmada pelo servidor',occurred_at:'2026-11-24T15:00:00Z',initiated_by_type:'human',pipeline_revision:3,context:{}});
   if(suggestion)detail.suggestions=[];
  }
  const saved=structuredClone(detail);
  return ackTransform(suggestion?saved:{deal:saved.deal,etag:saved.etag,workflow_detail:saved});
 };
 const context={workflowMoveFields,crypto,Date,JSON,Object,Number,Boolean,api,openLossReasonPrompt:async options=>{lossPrompts.push(options);return options.isCurrent()?lossSelection:null;},
  modal(){modalCount++;return {dialog,content};},errorBox(root,error){errors.push(error);},
  reasonForm(title){forms.push(title);const formHost=host();formHost.innerHTML='<form><button type="submit">Confirmar</button></form>';return {dialog:{isConnected:true,close(){}},content:formHost};},
  fillLossFields:()=>assert.fail('manual history movement must not open loss/confirmation fields'),
  confirm:()=>assert.fail('manual movement must not ask for confirmation'),prompt:()=>assert.fail('manual movement must not ask for justification')};
 runInNewContext(`${constants}\n${actual}\nthis.open=openDealWorkflow;`,context);
 return {content,dialog,detail,mutations,reads,errors,forms,changedDetails,lossPrompts,gate,get modalCount(){return modalCount;},get changes(){return changes;},set current(value){current=value;},open:()=>context.open({api,dealId:42,canEdit,isCurrent:()=>current,onChange:value=>{changes++;changedDetails.push(value);}})};
}

test('history movement keeps version and replay protection and requests the required reason when its destination is a loss',async()=>{
 const f=fixture();await f.open();assert.deepEqual(f.errors,[]);
 assert.equal(f.modalCount,1);assert.match(f.content.innerHTML,/data-move-stage/);assert.doesNotMatch(f.content.innerHTML,/Mover com justificativa/);
 const selector=f.content.querySelector('[data-move-stage]');assert.ok(selector);
 selector.value='4';await selector.fire('change');
 assert.equal(f.mutations.length,1);const request=f.mutations[0];
 assert.equal(request.path,'/api/deals/42/move');assert.equal(request.options.method,'POST');assert.equal(request.options.body.to_stage_id,4);assert.equal(request.options.body.status,'lost');
 assert.equal(request.options.headers['If-Match'],'stable-uuid:7');assert.match(request.options.headers['Idempotency-Key'],/^[a-f\d-]{36}$/i);assert.equal(f.lossPrompts.length,1);assert.equal(request.options.body.lost_reason_id,5);assert.equal(request.options.body.lost_reason_details,'Motivo específico');
 assert.equal(f.forms.length,0);assert.equal(f.modalCount,1);assert.equal(f.changes,1);assert.equal(f.reads.length,1);assert.deepEqual(f.errors,[]);
 assert.match(f.content.innerHTML,/Etapa confirmada pelo servidor/);
 assert.equal(f.changedDetails[0].deal.id,42);assert.equal(f.changedDetails[0].deal.workflow_uuid,'stable-uuid');assert.equal(f.changedDetails[0].etag,'stable-uuid:8');assert.equal(f.changedDetails[0].workflow_detail,undefined,'the callback receives the normalized detail rather than the response wrapper');
});

test('closed business history reopens directly into the selected open stage',async()=>{
 const f=fixture({status:'lost'});await f.open();const selector=f.content.querySelector('[data-move-stage]');selector.value='2';await selector.fire('change');
 assert.equal(f.mutations.length,1);assert.equal(f.mutations[0].path,'/api/deals/42/reopen');assert.equal(f.mutations[0].options.body.reopen,true);assert.equal(f.mutations[0].options.body.status,'open');assert.equal(f.forms.length,0);assert.equal(f.reads.length,1);assert.deepEqual(f.errors,[]);
});

test('duplicate history changes are bounded to one mutation and stale contexts never submit',async()=>{
 const f=fixture({pauseMutation:true});await f.open();const selector=f.content.querySelector('[data-move-stage]');selector.value='2';const first=selector.fire('change');const duplicate=selector.fire('change');
 assert.equal(f.mutations.length,1);assert.equal(selector.disabled,true);assert.equal(f.content.querySelector('[data-review="approve"]').disabled,true);assert.equal(f.content.querySelector('[data-movement-status]').textContent,'Alterando etapa…');
 assert.equal(f.content.attributes['aria-busy']||f.dialog.attributes['aria-busy'],'true');assert.match(f.content.innerHTML,/<h3>Entrada<\/h3>/,'the stage remains confirmed only by the server response');
 f.gate.resolve();await Promise.all([first,duplicate]);assert.equal(f.mutations.length,1);assert.equal(f.reads.length,1);assert.equal(f.content.querySelector('[data-movement-status]').textContent,'');assert.notEqual(f.content.attributes['aria-busy']||f.dialog.attributes['aria-busy'],'true');assert.deepEqual(f.errors,[]);
 const stale=fixture();await stale.open();const late=stale.content.querySelector('[data-move-stage]');late.value='2';stale.current=false;await late.fire('change');assert.equal(stale.mutations.length,0);assert.equal(stale.changes,0);
});

test('approving an existing suggestion is a single direct mutation without another form',async()=>{
 const f=fixture({pauseMutation:true});await f.open();const approve=f.content.querySelector('[data-review="approve"]');assert.ok(approve);
 const first=approve.fire('click'),duplicate=approve.fire('click');assert.equal(f.mutations.length,1);assert.equal(f.content.querySelector('[data-movement-status]').textContent,'Aplicando sugestão…');assert.equal(f.content.querySelector('[data-move-stage]').disabled,true);f.gate.resolve();await Promise.all([first,duplicate]);
 const request=f.mutations[0];assert.equal(request.path,'/api/pipeline-workflow/suggestions/9');assert.equal(request.options.method,'POST');assert.equal(request.options.body.action,'approve');assert.equal(request.options.headers['If-Match'],'stable-uuid:7');assert.match(request.options.headers['Idempotency-Key'],/^[a-f\d-]{36}$/i);
 assert.equal(f.forms.length,0);assert.equal(f.modalCount,1);assert.equal(f.changes,1);assert.equal(f.reads.length,1);assert.match(f.content.innerHTML,/Etapa confirmada pelo servidor/);assert.deepEqual(f.errors,[]);
});

test('the next movement uses the authoritative ACK version without requesting the workflow again',async()=>{
 const f=fixture();await f.open();let selector=f.content.querySelector('[data-move-stage]');selector.value='2';await selector.fire('change');
 selector=f.content.querySelector('[data-move-stage]');selector.value='3';await selector.fire('change');
 assert.equal(f.reads.length,1);assert.equal(f.mutations.length,2);assert.equal(f.mutations[1].options.headers['If-Match'],'stable-uuid:8');assert.equal(f.mutations[1].options.body.expected_version,'stable-uuid:8');assert.equal(f.mutations[1].options.body.status,'won');assert.equal(f.changes,2);assert.deepEqual(f.errors,[]);
});

test('an incomplete, foreign or older mutation detail falls back to one fresh scoped workflow read',async()=>{
 const transformations=[
  ()=>({}),
  payload=>{delete payload.workflow_detail.history;return payload;},
  payload=>{payload.workflow_detail.control='invalid';return payload;},
  payload=>{payload.workflow_detail.control=[];return payload;},
  payload=>{payload.workflow_detail.deal.id=99;return payload;},
  payload=>{payload.workflow_detail.deal.workflow_uuid='foreign-uuid';payload.workflow_detail.etag='foreign-uuid:8';return payload;},
  payload=>{payload.workflow_detail.etag='stable-uuid:100';return payload;},
  payload=>{payload.workflow_detail.deal.workflow_version=6;payload.workflow_detail.etag='stable-uuid:6';return payload;}
 ];
 for(const transform of transformations){
  const f=fixture({ackTransform:payload=>{const changed=transform(payload);const candidate=changed.workflow_detail;if(candidate?.history?.[0])candidate.history[0].reason='Untrusted detail must not render';return changed;}});
  await f.open();const selector=f.content.querySelector('[data-move-stage]');selector.value='2';await selector.fire('change');
  assert.equal(f.mutations.length,1);assert.deepEqual(f.reads,['/api/deals/42/workflow','/api/deals/42/workflow']);assert.match(f.content.innerHTML,/Etapa confirmada pelo servidor/);assert.doesNotMatch(f.content.innerHTML,/Untrusted detail must not render/);assert.equal(f.changes,1);assert.deepEqual(f.errors,[]);
 }
});

test('a failed manual move keeps the original version and replay key for an explicit retry',async()=>{
 const f=fixture({failMutation:true});await f.open();const selector=f.content.querySelector('[data-move-stage]');
 selector.value='2';await selector.fire('change');assert.equal(selector.disabled,false);assert.equal(selector.value,'');assert.equal(f.changes,0);assert.equal(f.reads.length,1);
 selector.value='2';await selector.fire('change');assert.equal(f.mutations.length,2);assert.equal(f.errors.length,2);
 assert.equal(f.mutations[0].options.headers['If-Match'],'stable-uuid:7');assert.equal(f.mutations[1].options.headers['If-Match'],'stable-uuid:7');
 assert.equal(f.mutations[1].options.headers['Idempotency-Key'],f.mutations[0].options.headers['Idempotency-Key']);assert.equal(f.forms.length,0);assert.equal(f.modalCount,1);
});

test('a failed legacy refresh keeps the current history instead of painting incomplete ACK data',async()=>{
 const f=fixture({ackTransform:()=>({}),failRefresh:true});await f.open();const selector=f.content.querySelector('[data-move-stage]');selector.value='2';await selector.fire('change');
 assert.equal(f.mutations.length,1);assert.equal(f.reads.length,2);assert.equal(f.changes,0);assert.equal(f.errors.length,1);assert.match(f.errors[0].message,/refresh unavailable/);
 assert.match(f.content.innerHTML,/<h3>Entrada<\/h3>/);assert.doesNotMatch(f.content.innerHTML,/Etapa confirmada pelo servidor/);assert.equal(selector.disabled,false);assert.equal(f.content.querySelector('[data-movement-status]').textContent,'');
});

test('a pending move blocks suggestion approval and its late result never repaints a replaced scope',async()=>{
 const f=fixture({pauseMutation:true});await f.open();const selector=f.content.querySelector('[data-move-stage]');selector.value='2';const moving=selector.fire('change');
 await f.content.querySelector('[data-review="approve"]').fire('click');assert.equal(f.mutations.length,1);
 f.current=false;f.gate.resolve();await moving;assert.equal(f.changes,0);assert.equal(f.reads.length,1);assert.equal(f.errors.length,0);
 const closed=fixture({pauseMutation:true});await closed.open();const late=closed.content.querySelector('[data-move-stage]');late.value='2';const pending=late.fire('change');closed.dialog.close();closed.gate.resolve();await pending;
 assert.equal(closed.changes,0);assert.equal(closed.reads.length,1);assert.equal(closed.errors.length,0);assert.doesNotMatch(closed.content.innerHTML,/Etapa confirmada pelo servidor/);
});

test('read-only history exposes no movement or review controls, while refusal keeps its existing form',async()=>{
 const readonly=fixture({canEdit:false});await readonly.open();assert.equal(readonly.content.querySelector('[data-move-stage]'),null);assert.equal(readonly.content.querySelectorAll('[data-review]').length,0);assert.equal(readonly.mutations.length,0);
 const editable=fixture();await editable.open();await editable.content.querySelector('[data-review="reject"]').fire('click');assert.deepEqual(editable.forms,['Recusar sugestão']);assert.equal(editable.mutations.length,0);assert.deepEqual(editable.errors,[]);
});


test('cancelling a required loss reason leaves history and version untouched, and a terminal suggestion also requests its reason',async()=>{
 const cancelled=fixture({lossSelection:null});await cancelled.open();const selector=cancelled.content.querySelector('[data-move-stage]');selector.value='4';await selector.fire('change');assert.equal(cancelled.mutations.length,0);assert.equal(cancelled.detail.etag,'stable-uuid:7');assert.equal(selector.disabled,false);assert.equal(selector.value,'');assert.equal(cancelled.changes,0);assert.deepEqual(cancelled.errors,[]);
 const suggested=fixture();suggested.detail.suggestions[0].to_stage_id=4;await suggested.open();await suggested.content.querySelector('[data-review="approve"]').fire('click');assert.equal(suggested.lossPrompts.length,1);assert.equal(suggested.mutations.length,1);assert.equal(suggested.mutations[0].options.body.lost_reason_id,5);assert.equal(suggested.mutations[0].options.body.lost_reason_details,'Motivo específico');
});
