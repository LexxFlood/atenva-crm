import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const folder=mkdtempSync(join(tmpdir(),'deal-mutation-response-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),WHATSAPP_SIMULATE:'true',NODE_ENV:'test'});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {workflowPipeline,saveWorkflowPolicy}=await import('../src/pipeline-workflow-policy.js');
const {workflowDeal,workflowEtag,workflowDetail,recordWorkflowEvent,flushWorkflowEvents}=await import('../src/pipeline-workflow.js');
const {sourceByCode}=await import('../src/lead-sources.js');
run("INSERT OR IGNORE INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(1,1,'owner',1),(1,2,'agent',1)");
const context={user:{id:1,companyId:1,role:'admin',companyRole:'owner',isMaster:true}};
const api=(method,path,body={},headers={},ctx=context)=>routeApi({method,headers},null,new URL('http://fixture'+path),body,ctx);
const plain=value=>JSON.parse(JSON.stringify(value));
let serial=0;
async function fixture({automatic=false,suggest=false}={}){
 const number=++serial,pipeline=await api('POST','/api/pipelines',{name:`Response ${number}`,stages:['Entrada','Contato','Proposta','Ganho','Perdido']}),stages=(await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`)).stages;
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,custom_fields) VALUES(1,?,?,'lead',?)",[`Pessoa ${number}`,`response:${number}`,JSON.stringify({objective:'Dados que o formulário deve manter'})]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,mode,summary) VALUES(?,'human','Resumo atual')",[contact]).lastInsertRowid),deal=await api('POST','/api/deals',{contact_id:contact,stage_id:stages[0].id,title:`Negócio ${number}`});
 if(automatic||suggest){const policy=workflowPipeline(1,pipeline.id);saveWorkflowPolicy(1,pipeline.id,1,{revision:policy.revision,enabled:true,config:{manual_policy:'none'},stages:automatic?{[stages[1].id]:{on_enter:[{action:'CREATE_TASK',type:'followup',title:'Retornar proposta',due_in_minutes:30}]}}:{},rules:[{from_stage_id:stages[suggest?0:1].id,to_stage_id:stages[2].id,event_type:suggest?'LEAD_QUALIFIED':'FOLLOW_UP_SCHEDULED',mode:suggest?'suggest':'automatic',allow_skip:suggest}]});}
 return {pipeline,stages,contact,conversation,deal:workflowDeal(1,deal.id),historyCount:workflowDetail(1,deal.id).history.length};
}
const guarded=f=>({'idempotency-key':randomUUID(),'if-match':workflowEtag(workflowDeal(1,f.deal.id))});
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('PATCH returns the complete fresh GET projection, including scoped owner, origin, contact and task state',async()=>{
 const f=await fixture(),origin=sourceByCode(1,'site');
 run("INSERT INTO tasks(company_id,contact_id,deal_id,title,type,status,due_at) VALUES(1,?,?,'Atividade existente','task','pending','2099-01-01 12:00:00')",[f.contact,f.deal.id]);
 run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES(?,'inbound','contact','text','Mensagem recebida','received')",[f.conversation]);
 const saved=await api('PATCH',`/api/deals/${f.deal.id}`,{stage_id:f.stages[1].id,owner_id:1,lead_source_id:origin.id,lead_temperature:'hot'},guarded(f));
 assert.deepEqual(plain(saved),plain(await api('GET',`/api/deals/${f.deal.id}`)));
 assert.equal(saved.owner_name,get('SELECT name FROM users WHERE id=1').name);assert.equal(saved.lead_source.id,origin.id);assert.equal(saved.lead_temperature,'hot');assert.equal(saved.pipeline_name,f.pipeline.name);assert.equal(saved.pipeline_kind,get('SELECT kind FROM pipelines WHERE id=?',[f.pipeline.id]).kind);assert.equal(saved.commercial_type,'lead');assert.equal(saved.ai_summary,'Resumo atual');assert.equal(JSON.parse(saved.custom_fields).objective,'Dados que o formulário deve manter');assert.equal(saved.task_activity.pending,1);assert.ok(saved.last_inbound_id);
 const foreign=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Outra empresa',?)",[`response-owner-${serial}`]).lastInsertRowid),owner=Number(run("INSERT INTO users(name,email,role,is_active) VALUES('Nome externo privado',?,'agent',1)",[`response-owner-${serial}@fixture.test`]).lastInsertRowid);ensureCompanyPipelines(foreign);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[foreign,owner]);run('UPDATE deals SET owner_id=? WHERE id=?',[owner,f.deal.id]);
 const hidden=await api('PATCH',`/api/deals/${f.deal.id}`,{title:'Editar sem legitimar responsável externo'});assert.equal(hidden.owner_name,null);assert.equal(hidden.owner_avatar,null);
 await assert.rejects(()=>api('PATCH',`/api/deals/${f.deal.id}`,{title:'Outra empresa'},{},{user:{...context.user,companyId:foreign}}),error=>error.statusCode===404);
});

test('PATCH projection is taken after synchronous workflow flushing and includes tasks created by the movement',async()=>{
 const f=await fixture({automatic:true}),saved=await api('PATCH',`/api/deals/${f.deal.id}`,{stage_id:f.stages[1].id},guarded(f));
 assert.equal(saved.stage_id,f.stages[2].id);assert.equal(saved.stage_name,f.stages[2].name);assert.equal(saved.workflow_version,workflowDeal(1,f.deal.id).workflow_version);assert.equal(saved.task_activity.pending,1);assert.deepEqual(plain(saved),plain(await api('GET',`/api/deals/${f.deal.id}`)));assert.equal(workflowDetail(1,f.deal.id).history.length,f.historyCount+2);
});

test('terminal PATCH records the historical sale and customer qualification while preserving the selected Lead type',async()=>{
 const f=await fixture(),won=await api('PATCH',`/api/deals/${f.deal.id}`,{stage_id:f.stages[3].id},guarded(f));
 assert.equal(won.status,'won');assert.equal(won.stage_id,f.stages[3].id);assert.equal(won.commercial_type,'lead');assert.equal(won.lifecycle,'lead');assert.equal(won.qualification,'customer');assert.equal(won.commercial_excluded,0);assert.equal(won.historical_commercial_won,1);assert.deepEqual(plain(won),plain(await api('GET',`/api/deals/${f.deal.id}`)));
});

test('move and reopen keep their legacy envelope and return the final workflow detail without a follow-up read',async()=>{
 const f=await fixture({automatic:true}),moved=await api('POST',`/api/deals/${f.deal.id}/move`,{to_stage_id:f.stages[1].id},guarded(f));
 assert.ok(moved.history_id);assert.equal(moved.deal.stage_id,f.stages[2].id);assert.equal(moved.etag,workflowEtag(moved.deal));assert.deepEqual(plain(moved.workflow_detail),plain({...workflowDetail(1,f.deal.id),deal:moved.deal}));assert.equal(moved.workflow_detail.actions.some(action=>action.status==='completed'),true);
 const other=await fixture();await api('PATCH',`/api/deals/${other.deal.id}`,{status:'lost',lost_reason:'Preço'},guarded(other));const reopened=await api('POST',`/api/deals/${other.deal.id}/reopen`,{to_stage_id:other.stages[0].id},guarded(other));assert.equal(reopened.deal.status,'open');assert.equal(reopened.workflow_detail.history[0].to_status,'open');assert.equal(reopened.etag,reopened.workflow_detail.etag);
});

test('approved suggestions retain the existing workflow-detail response shape and current final data',async()=>{
 const f=await fixture({suggest:true});recordWorkflowEvent({companyId:1,contactId:f.contact,dealId:f.deal.id,eventType:'LEAD_QUALIFIED',source:'CRM',sourceEventId:randomUUID()});flushWorkflowEvents({companyId:1});const suggestion=workflowDetail(1,f.deal.id).suggestions[0];assert.ok(suggestion);
 const saved=await api('POST',`/api/pipeline-workflow/suggestions/${suggestion.id}`,{action:'approve'},guarded(f));assert.equal(saved.deal.stage_id,f.stages[2].id);assert.equal(saved.suggestions.length,0);assert.equal(saved.etag,workflowEtag(saved.deal));assert.ok(saved.history[0]);assert.equal(saved.workflow_detail,undefined);assert.deepEqual(plain(saved),plain({...workflowDetail(1,f.deal.id),deal:saved.deal}));
});

test('bulk opt-in returns final rich records in requested order while the default compact response stays unchanged',async()=>{
 const f=await fixture(),second=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(1,'Segunda pessoa',?,'lead')",[`response-second:${serial}`]).lastInsertRowid),other=await api('POST','/api/deals',{contact_id:second,stage_id:f.stages[0].id,title:'Segundo negócio'}),ids=[other.id,f.deal.id],body={ids,pipeline_id:f.pipeline.id,action:'stage',stage_id:f.stages[1].id,return_deals:true},headers={'idempotency-key':randomUUID()};
 const saved=await api('POST','/api/deals/bulk',body,headers);assert.equal(saved.updated,2);assert.deepEqual(saved.deals.map(deal=>deal.id),ids);for(const deal of saved.deals)assert.deepEqual(plain(deal),plain(await api('GET',`/api/deals/${deal.id}`)));
 const versions=saved.deals.map(deal=>deal.workflow_version);await api('POST','/api/deals/bulk',body,headers);assert.deepEqual(ids.map(id=>workflowDeal(1,id).workflow_version),versions);
 assert.deepEqual(await api('POST','/api/deals/bulk',{ids,pipeline_id:f.pipeline.id,action:'stage',stage_id:f.stages[2].id}),{updated:2,ids});
 for(const action of ['lost','won']){const closed=await api('POST','/api/deals/bulk',{ids,pipeline_id:f.pipeline.id,action,return_deals:true,...(action==='lost'?{lost_reason:'Preço'}:{})});assert.equal(closed.deals.length,2);for(const deal of closed.deals){assert.equal(deal.status,action);assert.deepEqual(plain(deal),plain(await api('GET',`/api/deals/${deal.id}`)));}}
});

test('idempotent response enrichment never substitutes a recycled deal identity for the original one',async()=>{
 const f=await fixture(),body={title:'Resultado da identidade original'},headers=guarded(f),first=await api('PATCH',`/api/deals/${f.deal.id}`,body,headers);run('DELETE FROM deals WHERE id=?',[f.deal.id]);run("INSERT INTO deals(id,contact_id,stage_id,title) VALUES(?,?,?,'Dados da nova identidade')",[f.deal.id,f.contact,f.stages[0].id]);const replacement=workflowDeal(1,f.deal.id),replayed=await api('PATCH',`/api/deals/${f.deal.id}`,body,headers);assert.notEqual(replacement.workflow_uuid,first.workflow_uuid);assert.equal(replayed.workflow_uuid,first.workflow_uuid);assert.equal(replayed.title,'Resultado da identidade original');assert.equal(replayed.custom_fields,undefined);
 const bulkFixture=await fixture(),bulkBody={ids:[bulkFixture.deal.id],pipeline_id:bulkFixture.pipeline.id,action:'stage',stage_id:bulkFixture.stages[1].id,return_deals:true},bulkHeaders={'idempotency-key':randomUUID()};await api('POST','/api/deals/bulk',bulkBody,bulkHeaders);run('DELETE FROM deals WHERE id=?',[bulkFixture.deal.id]);run("INSERT INTO deals(id,contact_id,stage_id,title) VALUES(?,?,?,'Não retornar dados reciclados')",[bulkFixture.deal.id,bulkFixture.contact,bulkFixture.stages[0].id]);assert.deepEqual((await api('POST','/api/deals/bulk',bulkBody,bulkHeaders)).deals,[]);
});
