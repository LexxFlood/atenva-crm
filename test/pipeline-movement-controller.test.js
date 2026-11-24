import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {mergePipelineMovement} from '../public/assets/pipeline-movement.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const extract=(start,end)=>{const from=source.indexOf(start),to=source.indexOf(end,from);assert.ok(from>=0&&to>from,`real controller ${start}`);return source.slice(from,to);};
const movementSource=extract('async function movePipelineDeal(','\nfunction pipelineLiveContext(');
const liveSource=extract('function pipelineLiveContext(','\nfunction capturePipelineView(');
const bulkSource=extract('function bindPipelineBulk(','\nfunction openNewPipeline(');
const scopeSource=extract('function workflowContext(','\nasync function prepareWorkflowMutation(');
const plain=value=>JSON.parse(JSON.stringify(value));

function element({dataset={},value='',disabled=false}={}){
 const attributes={},classes=new Set();
 return {dataset,value,disabled,attributes,isConnected:true,hidden:false,textContent:'',checked:false,
  classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name);},contains:name=>classes.has(name)},
  setAttribute(name,value){attributes[name]=String(value);},removeAttribute(name){delete attributes[name];},getAttribute:name=>attributes[name]??null};
}

function fixture({pause=false,reuse=false,failMutation=false,failRefresh=false}={}){
 const gate=Promise.withResolvers(),requests=[],renders=[],toasts=[],placements=[],merges=[];
 let reconciles=0;
 const stage=element({value:'11'}),owner=element(),locked=element({disabled:true}),card={...element(),draggable:true,children:[],parentElement:null,nextElementSibling:null,
  querySelectorAll:()=>[stage,owner,locked],querySelector:selector=>selector==='[data-deal-stage]'?stage:null,
  append(node){node.parentElement=this;this.children.push(node);}};
 const parent=name=>({...element(),name,children:[],querySelector:()=>null,insertBefore(node,reference){
  if(node.parentElement?.children)node.parentElement.children=node.parentElement.children.filter(child=>child!==node);
  node.parentElement=this;const index=this.children.indexOf(reference);if(index<0)this.children.push(node);else this.children.splice(index,0,node);placements.push(name);
 }});
 const original=parent('original'),target=parent('target'),sibling=element();original.children=[card,sibling];card.parentElement=original;sibling.parentElement=original;card.nextElementSibling=sibling;
 const selectionInputs=[7,8].map(id=>{const row=element();return {...element({dataset:{selectDeal:String(id)}}),closest:()=>row};}),master=element();
 const controls={
  '#deal-bulk-action':element({value:'stage'}),'#apply-deal-bulk':element(),
  '#deal-selection-count':element(),'#clear-deal-selection':element(),
  '#deal-bulk-stage':element({value:'11'}),'#deal-bulk-owner':element({value:'3'}),
  '#deal-bulk-contact-type':element({value:'prospect'}),'#deal-bulk-reason':element(),
  '#deal-bulk-recovery':element({value:'arquivar'})
 };
 const bulkControls=Object.entries(controls).filter(([id])=>id!=='#deal-selection-count').map(([,node])=>node),labels=['stage','owner','classify','lost'].map(bulkField=>element({dataset:{bulkField}}));
 const toolbar={...element(),querySelector:selector=>controls[selector]||null,querySelectorAll:selector=>selector==='button,select'?bulkControls:selector==='[data-bulk-field]'?labels:[]};
 const state={view:'pipeline',selectedPipelineId:2,user:{id:3,companyId:1,companySlug:'company-one',role:'manager',permissions:{'deals.edit':true}},pipeline:{pipeline:{id:2},stages:[{id:10},{id:11}],deals:[{id:7,contact_id:1,stage_id:10,status:'open',commercial_type:'lead',workflow_uuid:'business-seven',workflow_version:4},{id:8,contact_id:2,stage_id:10,status:'open',commercial_type:'lead',workflow_uuid:'business-eight',workflow_version:2}]}};
 const context={state,capturedUser:state.user,csrfToken:'session-one',pipelineMoving:new Set(),pipelineSelected:new Set([7,8]),pipelineRenderVersion:10,navigationToken:5,pipelineSession:1,
  scopedPreference:name=>`${name}:${state.user.companyId}:${state.user.id}`,companyRequestHeaders:()=>({'X-Atenva-Company':state.user.companySlug}),
  pipelineWriteScope:()=>`write:${state.user.companyId}:${state.user.id}`,pipelineReadPath:()=>`/api/pipeline?pipeline_id=${state.selectedPipelineId}&status=open`,
  document:{querySelector:selector=>selector==='#deal-bulk-toolbar'?toolbar:selector==='#select-visible-deals'?master:null,
   querySelectorAll:selector=>selector==='[data-select-deal]:not(:disabled)'?selectionInputs:[],
   createElement(){const node=element();node.remove=()=>{node.isConnected=false;if(node.parentElement?.children)node.parentElement.children=node.parentElement.children.filter(child=>child!==node);};return node;}},
  api:async(path,options)=>{requests.push({path,options});if(pause)await gate.promise;if(failMutation)throw Object.assign(Error('Versão recusada pelo servidor'),{status:409});const rows=state.pipeline.deals.map(deal=>({...deal,pipeline_id:reuse?2:3,stage_id:11,workflow_version:deal.workflow_version+1}));return path==='/api/deals/bulk'?{updated:2,ids:[7,8],deals:rows}:rows[0];},
  applyPipelineMovement:(updates,options)=>{merges.push({updates,options});const deals=mergePipelineMovement(state.pipeline,updates,{status:'open'});if(!deals)return false;state.pipeline.deals=deals;return true;},
  renderPipeline:async options=>{renders.push(options);context.pipelineRenderVersion++;if(failRefresh)throw Error('GET do funil indisponível');},
  reconcilePipelineOrder:()=>{reconciles++;},toast:(...args)=>toasts.push(args),
  confirm:()=>assert.fail('stage movement must not confirm'),escapeHtml:String};
 runInNewContext(`${scopeSource}\n${liveSource}\n${movementSource}\n${bulkSource}\nthis.move=movePipelineDeal;this.bindBulk=bindPipelineBulk;`,context);
 return {context,state,gate,requests,renders,toasts,placements,merges,card,stage,owner,locked,original,sibling,target,toolbar,controls,bulkControls,selectionInputs,master,
  get reconciles(){return reconciles;},move:()=>context.move(7,{stage_id:11},{node:card,target}),
  bindBulk(){context.bindBulk();return controls['#apply-deal-bulk'];},
  revisit(){state.view='contacts';context.navigationToken++;state.view='pipeline';context.navigationToken++;},
  selected:()=>[...context.pipelineSelected]};
}

test('a confirmed movement followed by a failed refresh is saved and never rolled back',async()=>{
 const f=fixture({failRefresh:true});await f.move();
 assert.equal(f.requests.length,1);assert.equal(f.requests[0].path,'/api/deals/7');assert.equal(f.requests[0].options.method,'PATCH');
 assert.deepEqual(f.placements,['target'],'an accepted movement cannot return to the original column');assert.equal(f.card.parentElement,f.target);
 assert.equal(f.reconciles,0);assert.equal(f.renders.length,1);assert.deepEqual(plain(f.renders[0]),{preserve:true,fresh:true});
 assert.ok(f.toasts.some(([title,body])=>title==='Movimentação salva'&&body.includes('Não foi possível atualizar')));
 assert.ok(!f.toasts.some(([title])=>/não confirmada|Não foi possível mover/.test(title)));
 assert.equal(f.card.getAttribute('aria-busy'),null);assert.equal(f.card.draggable,true);assert.equal(f.owner.disabled,false);assert.equal(f.locked.disabled,true);assert.equal(f.card.children.length,0);assert.equal(f.context.pipelineMoving.size,0);
});

test('a complete movement ACK updates the board without another read and duplicate moves share the pending lock',async()=>{
 const f=fixture({pause:true,reuse:true}),moving=f.move();
 assert.equal(f.requests.length,1);assert.equal(f.card.getAttribute('aria-busy'),'true');assert.equal(f.card.draggable,false);assert.equal(f.stage.disabled,true);assert.equal(f.owner.disabled,true);assert.equal(f.card.children[0].textContent,'Movendo…');
 await f.move();assert.equal(f.requests.length,1,'a second action while pending must not POST again');
 f.gate.resolve();await moving;assert.equal(f.renders.length,0);assert.equal(f.state.pipeline.deals[0].stage_id,11);assert.equal(f.context.pipelineMoving.size,0);assert.equal(f.card.getAttribute('aria-busy'),null);
});

test('an unconfirmed movement restores the original placement and selection without claiming success',async()=>{
 const f=fixture({failMutation:true});await f.move();
 assert.deepEqual(f.placements,['target','original']);assert.equal(f.card.parentElement,f.original);assert.equal(f.stage.value,'10');assert.equal(f.reconciles,1);assert.equal(f.renders.length,0);
 assert.deepEqual(f.original.children,[f.card,f.sibling],'rollback preserves the original sibling position');assert.equal(f.state.pipeline.deals[0].stage_id,10);
 assert.ok(f.toasts.some(([title])=>title==='Movimentação não confirmada'));assert.ok(!f.toasts.some(([title])=>title==='Funil atualizado'||title==='Movimentação salva'));
});

test('returning to the same board or replacing the login while a movement is pending ignores its late ACK',async()=>{
 for(const invalidate of [f=>f.revisit(),f=>{f.context.csrfToken='session-two';}]){
  const f=fixture({pause:true,reuse:true}),moving=f.move();invalidate(f);f.context.pipelineSelected=new Set([8]);f.gate.resolve();await moving;
  assert.equal(f.requests.length,1);assert.equal(f.renders.length,0);assert.equal(f.state.pipeline.deals[0].stage_id,10);assert.equal(f.toasts.length,0);assert.deepEqual(f.selected(),[8]);assert.equal(f.context.pipelineMoving.size,0);
 }
});

test('a saved bulk operation whose refresh fails clears busy and restores usable controls',async()=>{
 const f=fixture({pause:true,failRefresh:true}),apply=f.bindBulk(),moving=apply.onclick();
 assert.equal(f.toolbar.dataset.busy,'true');assert.equal(apply.textContent,'Executando…');assert.ok(f.bulkControls.every(control=>control.disabled));assert.ok(f.selectionInputs.every(control=>control.disabled));assert.equal(f.master.disabled,true);
 assert.deepEqual(f.selected(),[7,8],'selection stays intact while acceptance is unknown');assert.ok(f.state.pipeline.deals.every(deal=>deal.stage_id===10));
 await apply.onclick();assert.equal(f.requests.length,1,'the busy toolbar must not submit twice');
 assert.equal(f.requests[0].path,'/api/deals/bulk');assert.equal(f.requests[0].options.body.return_deals,true);assert.equal(f.requests[0].options.method,'POST');
 f.gate.resolve();await moving;
 assert.equal(f.renders.length,1);assert.deepEqual(plain(f.renders[0]),{preserve:true,fresh:true});assert.equal(f.toolbar.dataset.busy,undefined);assert.equal(apply.textContent,'Executar ação');assert.equal(f.toolbar.hidden,true);assert.deepEqual(f.selected(),[]);
 assert.ok(f.selectionInputs.every(control=>!control.disabled));assert.equal(f.master.disabled,false);assert.ok(f.bulkControls.filter(control=>control!==apply).every(control=>!control.disabled));assert.equal(apply.disabled,true,'empty selection naturally disables Apply');
 assert.ok(f.toasts.some(([title,body])=>title==='Ação salva'&&body.includes('Não foi possível atualizar')));assert.ok(!f.toasts.some(([title])=>title==='Não foi possível executar a ação'));
});

test('bulk ACK reuses complete rows with no forced GET and a revisit preserves the newly selected rows',async()=>{
 const saved=fixture({reuse:true}),apply=saved.bindBulk();await apply.onclick();assert.deepEqual(plain(saved.renders),[{reuse:true,preserve:true}]);
 assert.equal(saved.merges.length,1);assert.deepEqual(plain(saved.merges[0].options),{paint:false},'bulk merge must not paint the old rows before rendering the reused workspace');
 assert.deepEqual(saved.state.pipeline.deals.map(deal=>[deal.id,deal.stage_id,deal.workflow_version]),[[7,11,5],[8,11,3]]);assert.deepEqual(saved.selected(),[]);
 for(const invalidate of [f=>f.revisit(),f=>{f.state.user={...f.state.user};}]){
  const f=fixture({pause:true,reuse:true}),apply=f.bindBulk(),moving=apply.onclick();invalidate(f);f.context.pipelineSelected=new Set([8]);f.gate.resolve();await moving;
  assert.equal(f.requests.length,1);assert.equal(f.renders.length,0);assert.equal(f.toasts.length,0);assert.deepEqual(f.selected(),[8],'a late accepted bulk cannot clear the new board selection');
  if(f.context.csrfToken==='session-one'&&f.state.user===f.context.capturedUser){assert.equal(f.toolbar.dataset.busy,undefined,'a cached, still-connected toolbar must stop being busy after a stale-navigation ACK');assert.equal(apply.textContent,'Executar ação');}
 }
});

test('permission changes within the same user object make pending board and bulk ACKs obsolete',async()=>{
 for(const bulk of [false,true]){
  const f=fixture({pause:true,reuse:true}),moving=bulk?f.bindBulk().onclick():f.move();f.state.user.permissions={'deals.edit':false};f.gate.resolve();await moving;
  assert.equal(f.requests.length,1);assert.equal(f.renders.length,0);assert.equal(f.merges.length,0);assert.equal(f.state.pipeline.deals[0].stage_id,10);assert.equal(f.toasts.length,0);assert.deepEqual(f.selected(),[7,8]);
 }
});

test('a rejected bulk restores the original selection and removes the pending marker',async()=>{
 const f=fixture({failMutation:true}),apply=f.bindBulk();await apply.onclick();
 assert.equal(f.toolbar.dataset.busy,undefined);assert.equal(f.toolbar.hidden,false);assert.deepEqual(f.selected(),[7,8]);assert.equal(apply.disabled,false);assert.equal(f.master.disabled,false);assert.equal(f.renders.length,0);
 assert.ok(f.toasts.some(([title])=>title==='Não foi possível executar a ação'));assert.ok(!f.toasts.some(([title])=>title==='Ação salva'));
});
