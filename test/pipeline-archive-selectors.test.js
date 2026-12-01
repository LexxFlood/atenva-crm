import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'pipeline-archive-selectors-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
for(const name of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'])delete process.env[name];
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {archivePipeline,pipelineDeletionMetadata}=await import('../src/pipeline-deletion.js');
const {inboxFunnelStages}=await import('../src/inbox-funnel.js');
const {availableOutcomeStages,savePipelineOutcomes,configuredOutcomeTarget}=await import('../src/pipeline-outcomes.js');
const {whatsappNumberRouting,inboundWhatsAppStage}=await import('../src/whatsapp-number-routing.js');
const {conversationBusinessContext,updateConversationBusiness}=await import('../src/inbox-business.js');
const {contactBrowser}=await import('../src/record-browser.js');
const {searchRecords}=await import('../src/global-search.js');
const {assertContactPipeline,classifyContact}=await import('../src/contact-classification.js');
const {activationPipelines,relationshipOverview}=await import('../src/relationships.js');
const {qualificationConfig,saveQualificationConfig}=await import('../src/qualification.js');
const {workflowPipeline,saveWorkflowPolicy,workflowEnabled}=await import('../src/pipeline-workflow-policy.js');
const {workflowDeal,workflowEtag,workflowDetail,bindWorkflowDeal,moveWorkflowDeal,flushWorkflowEvents}=await import('../src/pipeline-workflow.js');
const {processWorkflowContextJobs}=await import('../src/workflow-context.js');
const {businessImportPreview}=await import('../src/business-import.js');
const originalFetch=globalThis.fetch;globalThis.fetch=()=>{throw Error('Archive fixtures must never call an external provider');};
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
const api=(f,method,path,body={})=>routeApi({method,headers:{}},null,new URL('http://archive-selector-fixture'+path),body,f.context);
const remove=f=>{const meta=pipelineDeletionMetadata(f.companyId,f.pipeline.id,1);return archivePipeline(f.companyId,f.pipeline.id,1,{expected_uuid:meta.uuid,expected_version:meta.version,confirmation_name:meta.name});};
async function fixture({kind='custom',contextRule=false}={}){
 const n=++serial,companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Archive selector ${n}`,`archive-selector-${n}`]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[companyId]);ensureCompanyPipelines(companyId);
 const f={companyId,context:{user:{id:1,companyId,role:'admin',companyRole:'owner',isMaster:true}}};
 f.pipeline=await api(f,'POST','/api/pipelines',{name:`Funil exclusivo arquivo ${n}`,stages:[`Entrada exclusiva ${n}`,`Próxima exclusiva ${n}`]});
 if(kind!=='custom')run('UPDATE pipelines SET kind=? WHERE id=?',[kind,f.pipeline.id]);
 f.stages=(await api(f,'GET',`/api/pipeline?pipeline_id=${f.pipeline.id}`)).stages;
 f.contactId=Number(run('INSERT INTO contacts(company_id,name,phone,commercial_type,consent_status) VALUES(?,?,?,?,?)',[companyId,`Pessoa arquivo ${n}`,`+551198800${String(n).padStart(4,'0')}`,'lead','granted']).lastInsertRowid);
 f.conversationId=Number(run("INSERT INTO conversations(contact_id,status,mode) VALUES(?,'open','human')",[f.contactId]).lastInsertRowid);
 f.deal=await api(f,'POST','/api/deals',{contact_id:f.contactId,stage_id:f.stages[0].id,title:`Negócio preservado ${n}`,value_cents:123450});bindWorkflowDeal(companyId,f.conversationId,f.deal.id,1);if(kind==='customers')classifyContact(companyId,1,f.contactId,'customer');
 if(contextRule){const previous=workflowPipeline(companyId,f.pipeline.id);f.policy=saveWorkflowPolicy(companyId,f.pipeline.id,1,{revision:previous.revision,enabled:true,config:{manual_policy:'none',context_analysis_enabled:true},stages:{[f.stages[1].id]:{on_enter:[{action:'CREATE_TASK',type:'followup',title:'Somente funil ativo',due_in_minutes:5}]}},rules:[{from_stage_id:f.stages[0].id,to_stage_id:f.stages[1].id,event_type:'CONTEXT_MATCHED',mode:'automatic',natural_context:'O cliente recebeu a proposta e pediu os próximos passos.',context_managed:true,conditions:[],required_evidence:[]}]});}
 return f;
}

test('archived funnels disappear from operational catalogs while the exact deal and its historical location remain readable',async()=>{
 const f=await fixture(),before={...workflowDeal(f.companyId,f.deal.id)},history=workflowDetail(f.companyId,f.deal.id).history;
 assert.ok(inboxFunnelStages(f.companyId).some(stage=>stage.pipeline_id===f.pipeline.id));assert.ok(availableOutcomeStages(f.companyId).some(stage=>stage.pipeline_id===f.pipeline.id));
 assert.ok(whatsappNumberRouting(f.companyId).pipelines.some(p=>p.id===f.pipeline.id));
 remove(f);
 assert.deepEqual({...workflowDeal(f.companyId,f.deal.id)},before);assert.deepEqual(workflowDetail(f.companyId,f.deal.id).history,history);assert.ok(get('SELECT id FROM approved_deals WHERE id=?',[f.deal.id]));
 const detail=await api(f,'GET',`/api/deals/${f.deal.id}`);assert.ok(detail.pipeline_archived_at);assert.equal(detail.pipeline_name,f.pipeline.name);assert.equal(detail.workflow_uuid,f.deal.workflow_uuid);
 assert.ok(!ensureCompanyPipelines(f.companyId).some(p=>p.id===f.pipeline.id));
 assert.ok(!inboxFunnelStages(f.companyId).some(stage=>stage.pipeline_id===f.pipeline.id));assert.ok(!availableOutcomeStages(f.companyId).some(stage=>stage.pipeline_id===f.pipeline.id));assert.ok(!whatsappNumberRouting(f.companyId).pipelines.some(p=>p.id===f.pipeline.id));
 const browser=contactBrowser(f.companyId,new URL('http://fixture/api/contacts'));assert.ok(!browser.options.pipelines.some(p=>p.id===f.pipeline.id));assert.ok(!browser.options.stages.includes(f.stages[0].name));
 const search=searchRecords(f.companyId,f.pipeline.name);assert.ok(!search.results.some(row=>['pipeline','stage'].includes(row.type)&&row.pipeline_id===f.pipeline.id));assert.ok(search.results.some(row=>row.type==='deal'&&row.id===f.deal.id),'the historical business remains searchable');
 const business=conversationBusinessContext(f.companyId,f.conversationId);assert.ok(!business.deals.some(deal=>deal.id===f.deal.id));assert.ok(!business.stages.some(stage=>stage.pipeline_id===f.pipeline.id));
 assert.throws(()=>updateConversationBusiness(f.context,f.conversationId,{deal_id:f.deal.id,expected_deal_uuid:f.deal.workflow_uuid,deal_title:'Atualização por seletor obsoleto'}),error=>error.statusCode===409);assert.equal(workflowDeal(f.companyId,f.deal.id).stage_id,f.stages[0].id);assert.equal((await api(f,'GET',`/api/deals/${f.deal.id}`)).title,before.title);
});

test('stale destinations cannot create or move into an archived funnel, while a historical business may move out to an active funnel',async()=>{
 const f=await fixture(),target=(await api(f,'GET','/api/pipelines')).find(p=>p.kind==='sales'),targetStage=inboxFunnelStages(f.companyId).find(stage=>stage.pipeline_id===target.id);remove(f);
 assert.throws(()=>assertContactPipeline(f.companyId,f.contactId,f.stages[0].id),error=>error.code==='PIPELINE_ARCHIVED');
 assert.doesNotThrow(()=>assertContactPipeline(f.companyId,f.contactId,f.stages[0].id,{creating:false,existingDealId:f.deal.id}));
 assert.throws(()=>moveWorkflowDeal(f.companyId,f.deal.id,1,{to_stage_id:f.stages[1].id,expected_version:workflowEtag(workflowDeal(f.companyId,f.deal.id)),reason:'Etapa antiga não disponível.'}),error=>error.code==='PIPELINE_ARCHIVED');
 const importInput={file_name:'archive.csv',content_base64:Buffer.from('Negócio,Nome,Telefone\nImportado,Pessoa nova,5511988889999').toString('base64'),options:{pipeline_id:f.pipeline.id,stage_id:f.stages[0].id,default_type:'lead'}};
 await assert.rejects(()=>businessImportPreview(f.companyId,importInput),error=>error.statusCode===404);
 assert.throws(()=>savePipelineOutcomes(f.companyId,target.id,{lost_stage_id:f.stages[0].id}),error=>error.statusCode===400);
 const config=qualificationConfig(f.companyId);assert.throws(()=>saveQualificationConfig({...config,mql_stage_id:f.stages[0].id},f.companyId),error=>error.statusCode===400);
 const policy=workflowPipeline(f.companyId,f.pipeline.id);assert.equal(policy.enabled,false);assert.equal(workflowEnabled(f.companyId,f.stages[0].id),false);assert.throws(()=>saveWorkflowPolicy(f.companyId,f.pipeline.id,1,{...policy,enabled:true,stages:{}}),error=>error.code==='PIPELINE_ARCHIVED');
 moveWorkflowDeal(f.companyId,f.deal.id,1,{to_stage_id:targetStage.id,pipeline_id:target.id,expected_version:workflowEtag(workflowDeal(f.companyId,f.deal.id)),reason:'Transferir para o funil ativo.'});assert.equal(workflowDeal(f.companyId,f.deal.id).pipeline_id,target.id);assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[f.contactId]).n,1);
});

test('archiving during contextual inference retires the claim and cannot move or create a stage task',async()=>{
 const f=await fixture({contextRule:true}),text='Recebi a proposta e quero os próximos passos.',messageId=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES(?,'inbound','contact',?,'received')",[f.conversationId,text]).lastInsertRowid);flushWorkflowEvents({companyId:f.companyId});let calls=0;
 const result=await processWorkflowContextJobs({companyId:f.companyId,deadline:Date.now()+30000,withDatabase:async callback=>callback(),requestModel:async prepared=>{calls++;remove(f);return {rule_id:prepared.rules[0].id,confidence:.99,reason:'O contexto foi citado.',evidence:[{message_id:messageId,quote:text,speaker:'contact'}],event_id:null};}});
 assert.equal(calls,1);assert.equal(result.applied,0);assert.equal(result.suggested,0);assert.equal(workflowDeal(f.companyId,f.deal.id).stage_id,f.stages[0].id);assert.equal(get('SELECT COUNT(*) AS n FROM tasks WHERE deal_id=?',[f.deal.id]).n,0);assert.equal(get('SELECT status FROM workflow_context_jobs WHERE company_id=?',[f.companyId]).status,'skipped');
});

test('archived customer funnels leave the active base filter without removing the customer or relationship history',async()=>{
 const f=await fixture({kind:'customers'});assert.ok(activationPipelines(f.companyId).some(p=>p.id===f.pipeline.id));remove(f);assert.ok(!activationPipelines(f.companyId).some(p=>p.id===f.pipeline.id));
 const overview=relationshipOverview(f.companyId);assert.ok(overview.contacts.some(contact=>contact.id===f.contactId));assert.equal(get('SELECT id FROM approved_deals WHERE id=?',[f.deal.id]),undefined);assert.ok(get('SELECT id FROM deals WHERE id=?',[f.deal.id]));
});

test('removing every funnel never recreates them for the existing organization; new organizations receive clean active defaults',async()=>{
 const f=await fixture();for(const pipeline of all('SELECT * FROM pipelines WHERE company_id=? AND archived_at IS NULL',[f.companyId])){const meta=pipelineDeletionMetadata(f.companyId,pipeline.id,1);archivePipeline(f.companyId,pipeline.id,1,{expected_uuid:meta.uuid,expected_version:meta.version,confirmation_name:meta.name});}
 const count=get('SELECT COUNT(*) AS n FROM pipelines WHERE company_id=?',[f.companyId]).n;assert.deepEqual(ensureCompanyPipelines(f.companyId),[]);assert.equal(get('SELECT COUNT(*) AS n FROM pipelines WHERE company_id=?',[f.companyId]).n,count);assert.equal(inboundWhatsAppStage(f.companyId,null),null);
 const before=get('SELECT COUNT(*) AS n FROM pipelines WHERE company_id=?',[f.companyId]).n;const classification=classifyContact(f.companyId,1,f.contactId,'customer');assert.equal(classification.lifecycle.customer_deal_id,null);assert.equal(get('SELECT COUNT(*) AS n FROM pipelines WHERE company_id=?',[f.companyId]).n,before,'classification must not silently recreate a removed customer funnel');
 const freshCompany=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Nova organização sem modelos','new-company-clean-defaults','active')").lastInsertRowid),fresh=ensureCompanyPipelines(freshCompany,f.companyId);assert.deepEqual(fresh.map(p=>p.kind).sort(),['customers','sales']);assert.ok(fresh.every(p=>!p.archived_at&&p.workflow_uuid));assert.ok(fresh.every(p=>inboxFunnelStages(freshCompany).some(stage=>stage.pipeline_id===p.id)));assert.ok(!fresh.some(p=>p.name===f.pipeline.name));assert.deepEqual(ensureCompanyPipelines(f.companyId),[]);
});
