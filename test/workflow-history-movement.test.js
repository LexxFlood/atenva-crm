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
 const root={isConnected:true,setAttribute(){},removeAttribute(){},get innerHTML(){return html;},set innerHTML(value){
  html=String(value);nodes.forEach(node=>node.isConnected=false);nodes=[];
  for(const tag of html.matchAll(/<(button|select|input|form)\b([^>]*)>/g)){
   const attributes={};for(const attribute of tag[2].matchAll(/([^\s=]+)(?:="([^"]*)"|='([^']*)'|=([^\s>]+))?/g))attributes[attribute[1]]=attribute[2]??attribute[3]??attribute[4]??'';
   const events=new Map(),node={tagName:tag[1].toUpperCase(),attributes,dataset:{},disabled:Object.hasOwn(attributes,'disabled'),value:attributes.value||'',isConnected:true,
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

function fixture({status='open',canEdit=true,pauseMutation=false,failMutation=false}={}){
 const content=host(),dialog={isConnected:true,close(){this.isConnected=false;}};
 const mutations=[],reads=[],errors=[],forms=[];let modalCount=0,changes=0,current=true;
 const gate=Promise.withResolvers();
 const detail={enabled:true,pipeline_revision:3,etag:'stable-uuid:7',deal:{id:42,workflow_uuid:'stable-uuid',workflow_version:7,stage_id:1,status,value_cents:0,currency:'BRL'},
  stages:[{id:1,name:'Entrada',type:'LEAD',is_visible:true},{id:2,name:'Qualificado',type:'QUALIFIED',is_visible:true},{id:3,name:'Ganho',type:'WON',is_visible:true},{id:4,name:'Perdido',type:'LOST',is_visible:true}],
  control:{hold_policy:'none'},alerts:[],history:[],events:[],actions:[],suggestions:[{id:9,to_stage_id:2,to_name:'Qualificado',confidence:0.9,reason:'Sugestão já analisada pela equipe.'}]};
 const api=async(path,options={})=>{
  if(!options.method||options.method==='GET'){reads.push(path);assert.equal(path,'/api/deals/42/workflow');return structuredClone(detail);}
  mutations.push({path,options});if(pauseMutation)await gate.promise;if(failMutation)throw Object.assign(Error('Fixture conflict'),{status:409});
  if(path.endsWith('/move')||path.endsWith('/reopen')){
   const target=detail.stages.find(stage=>stage.id===options.body.to_stage_id);detail.deal.stage_id=target.id;detail.deal.status=options.body.status;detail.deal.workflow_version++;detail.etag=`stable-uuid:${detail.deal.workflow_version}`;
  }else if(path==='/api/pipeline-workflow/suggestions/9')detail.suggestions=[];
  return {};
 };
 const context={workflowMoveFields,crypto,Date,JSON,Object,Number,Boolean,api,
  modal(){modalCount++;return {dialog,content};},errorBox(root,error){errors.push(error);},
  reasonForm(title){forms.push(title);const formHost=host();formHost.innerHTML='<form><button type="submit">Confirmar</button></form>';return {dialog:{isConnected:true,close(){}},content:formHost};},
  fillLossFields:()=>assert.fail('manual history movement must not open loss/confirmation fields'),
  confirm:()=>assert.fail('manual movement must not ask for confirmation'),prompt:()=>assert.fail('manual movement must not ask for justification')};
 runInNewContext(`${constants}\n${actual}\nthis.open=openDealWorkflow;`,context);
 return {content,detail,mutations,reads,errors,forms,gate,get modalCount(){return modalCount;},get changes(){return changes;},set current(value){current=value;},open:()=>context.open({api,dealId:42,canEdit,isCurrent:()=>current,onChange:()=>{changes++;}})};
}

test('history movement uses the inline destination directly with version and replay protection, including loss without a second dialog',async()=>{
 const f=fixture();await f.open();assert.deepEqual(f.errors,[]);
 assert.equal(f.modalCount,1);assert.match(f.content.innerHTML,/data-move-stage/);assert.doesNotMatch(f.content.innerHTML,/Mover com justificativa/);
 const selector=f.content.querySelector('[data-move-stage]');assert.ok(selector);
 selector.value='4';await selector.fire('change');
 assert.equal(f.mutations.length,1);const request=f.mutations[0];
 assert.equal(request.path,'/api/deals/42/move');assert.equal(request.options.method,'POST');assert.equal(request.options.body.to_stage_id,4);assert.equal(request.options.body.status,'lost');
 assert.equal(request.options.headers['If-Match'],'stable-uuid:7');assert.match(request.options.headers['Idempotency-Key'],/^[a-f\d-]{36}$/i);
 assert.equal(f.forms.length,0);assert.equal(f.modalCount,1);assert.equal(f.changes,1);assert.equal(f.reads.length,2);assert.deepEqual(f.errors,[]);
});

test('closed business history reopens directly into the selected open stage',async()=>{
 const f=fixture({status:'lost'});await f.open();const selector=f.content.querySelector('[data-move-stage]');selector.value='2';await selector.fire('change');
 assert.equal(f.mutations.length,1);assert.equal(f.mutations[0].path,'/api/deals/42/reopen');assert.equal(f.mutations[0].options.body.reopen,true);assert.equal(f.mutations[0].options.body.status,'open');assert.equal(f.forms.length,0);assert.deepEqual(f.errors,[]);
});

test('duplicate history changes are bounded to one mutation and stale contexts never submit',async()=>{
 const f=fixture({pauseMutation:true});await f.open();const selector=f.content.querySelector('[data-move-stage]');selector.value='2';const first=selector.fire('change');const duplicate=selector.fire('change');
 assert.equal(f.mutations.length,1);assert.equal(selector.disabled,true);f.gate.resolve();await Promise.all([first,duplicate]);assert.equal(f.mutations.length,1);assert.deepEqual(f.errors,[]);
 const stale=fixture();await stale.open();const late=stale.content.querySelector('[data-move-stage]');late.value='2';stale.current=false;await late.fire('change');assert.equal(stale.mutations.length,0);assert.equal(stale.changes,0);
});

test('approving an existing suggestion is a single direct mutation without another form',async()=>{
 const f=fixture({pauseMutation:true});await f.open();const approve=f.content.querySelector('[data-review="approve"]');assert.ok(approve);
 const first=approve.fire('click'),duplicate=approve.fire('click');assert.equal(f.mutations.length,1);f.gate.resolve();await Promise.all([first,duplicate]);
 const request=f.mutations[0];assert.equal(request.path,'/api/pipeline-workflow/suggestions/9');assert.equal(request.options.method,'POST');assert.equal(request.options.body.action,'approve');assert.equal(request.options.headers['If-Match'],'stable-uuid:7');assert.match(request.options.headers['Idempotency-Key'],/^[a-f\d-]{36}$/i);
 assert.equal(f.forms.length,0);assert.equal(f.modalCount,1);assert.equal(f.changes,1);assert.deepEqual(f.errors,[]);
});

test('a failed manual move keeps the original version and replay key for an explicit retry',async()=>{
 const f=fixture({failMutation:true});await f.open();const selector=f.content.querySelector('[data-move-stage]');
 selector.value='2';await selector.fire('change');assert.equal(selector.disabled,false);assert.equal(selector.value,'');assert.equal(f.changes,0);assert.equal(f.reads.length,1);
 selector.value='2';await selector.fire('change');assert.equal(f.mutations.length,2);assert.equal(f.errors.length,2);
 assert.equal(f.mutations[0].options.headers['If-Match'],'stable-uuid:7');assert.equal(f.mutations[1].options.headers['If-Match'],'stable-uuid:7');
 assert.equal(f.mutations[1].options.headers['Idempotency-Key'],f.mutations[0].options.headers['Idempotency-Key']);assert.equal(f.forms.length,0);assert.equal(f.modalCount,1);
});

test('a pending move blocks suggestion approval and its late result never repaints a replaced scope',async()=>{
 const f=fixture({pauseMutation:true});await f.open();const selector=f.content.querySelector('[data-move-stage]');selector.value='2';const moving=selector.fire('change');
 await f.content.querySelector('[data-review="approve"]').fire('click');assert.equal(f.mutations.length,1);
 f.current=false;f.gate.resolve();await moving;assert.equal(f.changes,0);assert.equal(f.reads.length,1);assert.equal(f.errors.length,0);
});

test('read-only history exposes no movement or review controls, while refusal keeps its existing form',async()=>{
 const readonly=fixture({canEdit:false});await readonly.open();assert.equal(readonly.content.querySelector('[data-move-stage]'),null);assert.equal(readonly.content.querySelectorAll('[data-review]').length,0);assert.equal(readonly.mutations.length,0);
 const editable=fixture();await editable.open();await editable.content.querySelector('[data-review="reject"]').fire('click');assert.deepEqual(editable.forms,['Recusar sugestão']);assert.equal(editable.mutations.length,0);assert.deepEqual(editable.errors,[]);
});
