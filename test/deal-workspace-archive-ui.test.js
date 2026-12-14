import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {contactTypes,contactType,contactTypeOptions,contactAllowsPipeline} from '../public/assets/contact-type-policy.js';
import {personFieldsMarkup,companyFieldsMarkup} from '../public/assets/contact-record-fields.js';
import {dealTabsMarkup} from '../public/assets/deal-workspace-panels.js';

const source=readFileSync(new URL('../public/assets/deal-workspace.js',import.meta.url),'utf8');
const helpers=source.slice(source.indexOf(' function displayedImmediate('),source.indexOf(' async function drainImmediateMutations('));
const paint=source.slice(source.indexOf(' function paint(){'),source.indexOf('  bindPeopleForms();'))+'\n }';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base=()=>({id:7,contact_id:8,title:'Negócio histórico',pipeline_id:10,pipeline_name:'Funil preservado',pipeline_kind:'custom',pipeline_archived_at:'2026-11-30T12:00:00Z',stage_id:11,stage_name:'Etapa histórica',status:'open',commercial_type:'lead',commercial_excluded:0,owner_id:null,contact_name:'Pessoa preservada',phone:'+5511988888888',conversation_id:9,workflow_uuid:'immutable-business',workflow_version:5,value_cents:123400,currency:'BRL',created_at:'2026-11-01',updated_at:'2026-11-30'});
const catalogs=()=>({stages:[{id:11,pipeline_id:10,name:'Etapa histórica'},{id:12,pipeline_id:10,name:'Etapa antiga seguinte'},{id:21,pipeline_id:20,name:'Entrada ativa'}],pipelines:[{id:20,name:'Funil ativo',kind:'custom',archived_at:null},{id:30,name:'Outro excluído',kind:'custom',archived_at:'2026-11-20'}],users:[{id:3,name:'Responsável ativo'}],sources:[],catalogsReady:true,pipelineCatalogReady:true});
function node(){const attributes=new Map();return {disabled:false,textContent:'',value:'',dataset:{},classList:{toggle(){}},setAttribute:(key,value)=>attributes.set(key,value),removeAttribute:key=>attributes.delete(key),hasAttribute:key=>attributes.has(key),attributes};}
function fixture({record=base(),resources=catalogs(),canEdit=true,current=true}={}){
 const fieldset=node(),save=node(),stageField={...node(),dataset:{pipelineId:String(record.pipeline_id)}},ownerField=node(),titleField={value:'Rascunho do título mantido'},pipelineSelect=node(),hint=node(),ownerButton={...node(),querySelector:()=>node()},panel=node(),heading=node(),badge=node(),ribbon={dataset:{pipelineId:String(record.pipeline_id)},buttons:[],_html:''};
 const buttonFor=id=>({...node(),dataset:{dealRibbonStage:String(id)},closest:()=>node()});ribbon.buttons=resources.stages.filter(item=>item.pipeline_id===record.pipeline_id).map(item=>buttonFor(item.id));
 Object.defineProperty(ribbon,'innerHTML',{set(value){this._html=value;this.buttons=[...value.matchAll(/data-deal-ribbon-stage="(\d+)"/g)].map(match=>buttonFor(match[1]));},get(){return this._html;}});ribbon.querySelectorAll=()=>ribbon.buttons;
 const form={elements:{stage_id:stageField,owner_id:ownerField,title:titleField},querySelector:selector=>selector==='fieldset'?fieldset:null,querySelectorAll:()=>[save]},nodes=new Map([['[data-deal-form]',form],['.deal-stage-ribbon',ribbon],['[data-deal-pipeline]',pipelineSelect],['[data-deal-pipeline-hint]',hint],['.deal-stage-panel',panel],['[data-deal-owner-picker]',ownerButton],['.deal-heading-meta .overline',heading],['.deal-page-status',badge]]),root={isConnected:true,innerHTML:'',querySelector:selector=>nodes.get(selector)||null,querySelectorAll:selector=>selector==='[data-deal-ribbon-stage]'?ribbon.buttons:[]};
 const feedback=[],immediatePending=new Map(),context={record,resources,canEdit,canDelete:true,canViewTasks:true,canSendEmail:true,current,valid:()=>context.current,root,document:{querySelector:()=>null},immediatePending,immediateActive:null,immediateRunning:true,immediatePromise:'current request',busy:true,noteBusy:false,emailBusy:false,status:(...args)=>feedback.push(args),esc,contactTypes,contactType,contactTypeOptions,contactAllowsPipeline,icon:()=>'',tabsController:null,primaryPerson:()=>({...record,name:record.contact_name}),peopleDrafts:new Map(),companyDraft:null,otherPeopleHtml:()=>'',notesHtml:()=>'<p>Anotação preservada</p>',contactName:value=>value.contact_name||value.name,organizationOwnerOptions:()=>'<option value="3">Responsável ativo</option>',leadSourceOptions:()=>'',temperatureOptions:()=>'',personFieldsMarkup,companyFieldsMarkup,dealTabsMarkup,dealOriginDetails:()=>'<p>Origem preservada</p>',date:value=>value||'—'};
 const actual=runInNewContext(`${helpers}\n${paint}\n({pipelineArchived,pipelineHint,pipelineOptions,availablePipelines,syncImmediatePresentation,queueImmediateMutation,paint})`,context);
 return {...actual,context,record,resources,root,form,fieldset,save,stageField,ownerField,titleField,pipelineSelect,hint,ownerButton,ribbon,feedback,immediatePending};
}
const openTag=(html,pattern)=>html.match(pattern)?.[0]||assert.fail(`Expected element ${pattern}`);

test('an archived current funnel remains visible as a disabled historical option while an active destination remains selectable',()=>{
 const f=fixture();f.context.busy=false;f.context.immediateRunning=false;f.paint();const html=f.root.innerHTML;
 assert.match(html,/<option value="10" selected disabled>Funil preservado \(excluído · histórico\)<\/option>/);assert.match(html,/<option value="20"[^>]*>Funil ativo<\/option>/);assert.doesNotMatch(html,/Outro excluído/);
 assert.doesNotMatch(openTag(html,/<select data-deal-pipeline[^>]*>/),/disabled/);assert.match(html,/Este funil foi excluído[\s\S]*negócio e seu histórico foram preservados/);
 assert.match(openTag(html,/<select name="stage_id"[^>]*>/),/disabled/);for(const match of html.matchAll(/<button[^>]*data-deal-ribbon-stage[^>]*>/g))assert.match(match[0],/disabled/);
 for(const marker of ['data-deal-form','data-deal-person-form="8"','data-deal-company-form'])assert.match(html,new RegExp(`<form ${marker}><fieldset\\s*>`));
 assert.doesNotMatch(openTag(html,/<textarea id="deal-note-text"[^>]*>/),/disabled/);assert.match(html,/Anotação preservada/);assert.match(html,/data-deal-panel="tasks"/);assert.match(html,/data-deal-panel="history"/);assert.match(html,/name="title"[^>]*value="Negócio histórico"/);assert.match(html,/Origem preservada/);
});

test('the historical current stage remains readable when active catalogs omit every stage of the archived funnel',()=>{
 const resources=catalogs();resources.stages=resources.stages.filter(stage=>stage.pipeline_id!==10);const f=fixture({resources});f.paint();
 assert.match(f.root.innerHTML,/<li class="current"[^>]*title="Etapa histórica">Etapa histórica<\/li>/);assert.match(f.root.innerHTML,/<option value="11">Etapa histórica<\/option>/);assert.match(openTag(f.root.innerHTML,/<select name="stage_id"[^>]*>/),/disabled/);
 assert.match(f.root.innerHTML,/data-deal-person-form="8"/);assert.match(f.root.innerHTML,/data-deal-panel="history"/);
});

test('actual immediate handlers block stage changes inside the archive and permit moving the same deal to an active funnel',()=>{
 const f=fixture();f.syncImmediatePresentation();assert.equal(f.stageField.disabled,true);assert.equal(f.pipelineSelect.disabled,false);assert.equal(f.ownerButton.disabled,false);assert.equal(f.fieldset.disabled,false);assert.ok(f.ribbon.buttons.every(button=>button.disabled));
 f.queueImmediateMutation('stage_id',12);assert.equal(f.immediatePending.size,0);assert.match(f.feedback.at(-1)[0],/funil foi excluído/);
 f.queueImmediateMutation('pipeline_id',30);assert.equal(f.immediatePending.size,0);f.queueImmediateMutation('pipeline_id',20);const intent=f.immediatePending.get('stage_id');assert.equal(intent.value,21);assert.equal(intent.pipeline_id,20);assert.equal(f.stageField.disabled,false);assert.equal(f.pipelineSelect.value,'20');assert.doesNotMatch(f.hint.textContent,/excluído/);assert.equal(f.titleField.value,'Rascunho do título mantido');
 f.immediatePending.clear();f.syncImmediatePresentation();assert.equal(f.stageField.disabled,true);assert.match(f.hint.textContent,/preservados/);assert.equal(f.titleField.value,'Rascunho do título mantido');
});

test('archive restrictions preserve owner edits, read-only permissions and stale workspace guards',()=>{
 const f=fixture();f.queueImmediateMutation('owner_id',3);assert.equal(f.immediatePending.get('owner_id').value,3);assert.equal(f.titleField.value,'Rascunho do título mantido');
 const readonly=fixture({canEdit:false});readonly.syncImmediatePresentation();assert.equal(readonly.stageField.disabled,true);assert.equal(readonly.pipelineSelect.disabled,true);assert.equal(readonly.ownerButton.disabled,true);assert.equal(readonly.fieldset.disabled,true);readonly.queueImmediateMutation('pipeline_id',20);assert.equal(readonly.immediatePending.size,0);
 const stale=fixture({current:false});stale.queueImmediateMutation('pipeline_id',20);assert.equal(stale.immediatePending.size,0);assert.equal(stale.feedback.length,0);
});

test('active funnel controls retain their existing stage editing behavior and archived labels remain escaped',()=>{
 const record={...base(),pipeline_archived_at:null},resources=catalogs();resources.pipelines.push({id:10,name:'Funil atual ativo',kind:'custom',archived_at:null});const f=fixture({record,resources});f.syncImmediatePresentation();assert.equal(f.stageField.disabled,false);assert.equal(f.ribbon.buttons.find(button=>button.dataset.dealRibbonStage==='12').disabled,false);assert.doesNotMatch(f.pipelineOptions(10),/excluído · histórico/);
 const malicious=fixture({record:{...base(),pipeline_name:'<script>nome histórico</script>'}});assert.doesNotMatch(malicious.pipelineOptions(10),/<script>/);assert.match(malicious.pipelineOptions(10),/&lt;script&gt;/);
 const cached=catalogs();cached.pipelines.push({id:10,name:'Catálogo anterior à exclusão',kind:'custom',archived_at:null});const staleCatalog=fixture({resources:cached});assert.match(staleCatalog.pipelineOptions(10),/<option value="10" selected disabled>/);assert.equal(staleCatalog.availablePipelines().some(pipeline=>pipeline.id===10),false);
});
