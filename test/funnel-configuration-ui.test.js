import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const extract=(start,end)=>{const from=source.indexOf(start),to=source.indexOf(end,from);assert.ok(from>=0&&to>from);return source.slice(from,to);};
const controller=extract('async function renderPipeline(','\nfunction pipelineToolsHtml(');
const editor=extract('let pipelineEditorTicket=0;','\nfunction bindPipelineDeletion(');

function fixture({canEdit=true,canDelete=true,pauseClose=false}={}){
 const requests=[],deletedEditors=[],toasts=[],events=new Map(),gate=Promise.withResolvers();let closed=0;
 const node=()=>({innerHTML:'',hidden:false,value:'',children:[],classList:{remove(){}},addEventListener(type,listener){this[type]=listener;},querySelector(){return null;}});
 const host=node(),submit=node(),modal=node();modal.hidden=true;
 const form={...node(),querySelector:selector=>selector==='[type=submit]'?submit:null};
 const controls=new Map(['#view-pipeline','#funnel-switcher','#funnel-switcher-menu','#new-pipeline','#new-deal','#edit-pipeline-name'].map(id=>[id,node()]));
 controls.set('#pipeline-stage-editor',host);controls.set('#edit-pipeline-form',form);controls.set('#edit-pipeline-modal',modal);
 const root=controls.get('#view-pipeline');
 const state={view:'pipeline',user:{id:7,companyId:3},selectedPipelineId:11};
 const pipelines=[{id:11,name:'Primeiro funil'},{id:22,name:'Funil escolhido'}];
 const choices=pipelines.map(pipeline=>({...node(),dataset:{funnelId:String(pipeline.id)}}));
 const context={state,pipelineRenderVersion:0,pipelineLiveRevision:0,pipelineSelected:new Set(),pipelineFilter:{scope:'pipeline-filters:3'},pipelineDataKey:'',pipelinePaginationKey:'',pipelineStageVisible:new Map(),pipelineListPageSize:30,pipelineListVisible:30,funnelDropdown:null,
  scopedPreference:key=>`${key}:${state.user.companyId}`,setLoading(){},pipelineReadPath:()=>`/api/pipeline?pipeline_id=${state.selectedPipelineId}`,ensureContactTypes:async()=>{},sortInboundActivity:rows=>rows,activeOrganizationOwners:rows=>rows,escapeHtml:String,icon:name=>`[${name}]`,canUse:()=>canEdit,
  document:{querySelector:selector=>{if(['#configure-pipeline','#edit-pipeline'].includes(selector)){if(!root.innerHTML.includes(`id="${selector.slice(1)}"`))return null;if(!events.has(selector))events.set(selector,node());return events.get(selector);}return controls.get(selector)||null;},querySelectorAll:selector=>selector==='[data-funnel-id]'?choices:[]},
  api:async(path,options)=>{requests.push({path,options});if(path.endsWith('/editor'))return {deletion:{can_delete:canDelete,name:state.pipeline.pipeline.name},conversation_rules:[]};const pipeline=pipelines.find(row=>row.id===state.selectedPipelineId);return {pipeline,stages:[{id:pipeline.id*10,name:'Entrada '+pipeline.name}],deals:[],pipelines,users:[],lead_sources:[]};},
  bindFunnelDropdown:()=>({destroy(){},close:async()=>{closed++;if(pauseClose)await gate.promise;}}),
  openNewPipeline(){},openNewDeal(){},pipelineToolsHtml:()=>'',pipelineContentHtml:()=>'',bindLossReasonControls(){},bindPipelineTools(){},bindDealLeadControls(){},bindDragAndDrop(){},bindPipelinePages(){},schedulePipelineLive(){},
  pipelineStageRow:stage=>`<div>${stage.name}</div>`,bindPipelineEditorRows(){},workflowContext:()=>({api:context.api,isCurrent:()=>true}),openModal(){modal.hidden=false;},bindPipelineDeletion:(_form,current)=>deletedEditors.push(current.pipelineId),toast:(...args)=>toasts.push(args)
 };
 runInNewContext(`${controller}\n${editor}\nthis.render=renderPipeline;this.openEditor=openPipelineEditor;`,context);
 return {context,state,root,choices,controls,events,requests,deletedEditors,toasts,gate,get closed(){return closed;}};
}

test('the dropdown configuration follows the selected funnel and uses its existing editor and administrator deletion metadata',async()=>{
 const f=fixture();await f.context.render();
 assert.ok(f.root.innerHTML.indexOf('id="configure-pipeline"')>f.root.innerHTML.indexOf('id="new-pipeline"'));
 await f.choices[1].click();assert.equal(f.state.selectedPipelineId,22);
 await f.events.get('#configure-pipeline').click();
 assert.equal(f.controls.get('#edit-pipeline-name').value,'Funil escolhido');
 assert.match(f.controls.get('#pipeline-stage-editor').innerHTML,/Entrada Funil escolhido/);
 assert.equal(f.requests.at(-1).path,'/api/pipelines/22/editor');
 assert.equal(f.controls.get('#edit-pipeline-form').__pipelineEditor.pipelineId,22);
 assert.deepEqual(f.deletedEditors,[22]);assert.equal(f.closed,2);
});

test('a permitted manager can personalize a funnel without receiving administrator deletion controls',async()=>{
 const f=fixture({canDelete:false});await f.context.render();await f.events.get('#configure-pipeline').click();
 assert.equal(f.requests.at(-1).path,'/api/pipelines/11/editor');assert.deepEqual(f.deletedEditors,[]);
 assert.equal(f.controls.get('#edit-pipeline-modal').hidden,false);assert.equal(f.controls.get('#edit-pipeline-form').querySelector('[type=submit]').disabled,false);
});

test('an access without funnel editing permission cannot open configuration through either entry or a direct call',async()=>{
 const f=fixture({canEdit:false});await f.context.render();assert.ok(!f.root.innerHTML.includes('id="configure-pipeline"'));assert.ok(!f.root.innerHTML.includes('id="edit-pipeline"'));
 const count=f.requests.length;await f.context.openEditor();assert.equal(f.requests.length,count);assert.equal(f.controls.get('#edit-pipeline-modal').hidden,true);assert.equal(f.toasts[0][0],'Acesso restrito');
});

test('a delayed close cannot open configuration after switching organization or leaving the funnel workspace',async()=>{
 for(const change of [f=>f.state.user.companyId=8,f=>f.state.view='inbox',f=>f.state.selectedPipelineId=22]){
  const f=fixture({pauseClose:true});await f.context.render();const count=f.requests.length,pending=f.events.get('#configure-pipeline').click();change(f);f.gate.resolve();await pending;
  assert.equal(f.requests.length,count);assert.equal(f.controls.get('#edit-pipeline-modal').hidden,true);
 }
});
