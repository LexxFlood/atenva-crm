import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const folder=mkdtempSync(join(tmpdir(),'manual-workflow-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {workflowPipeline,saveWorkflowPolicy}=await import('../src/pipeline-workflow-policy.js');
const {workflowDeal,workflowEtag,workflowDetail,moveWorkflowDeal,recordWorkflowEvent,flushWorkflowEvents,reviewWorkflowSuggestion}=await import('../src/pipeline-workflow.js');
const {resolveLossReason,lossReasonMetrics}=await import('../src/loss-reasons.js');
const admin={user:{id:1,companyId:1,role:'admin',isMaster:true}},agent={user:{id:2,companyId:1,role:'agent',companyRole:'agent'}};
const api=(method,path,body={},headers={},context=admin)=>routeApi({method,headers},null,new URL('http://fixture'+path),body,context);
let serial=0;
async function fixture({enabled=true,terminal=true,conditions=true}={}){
 const pipeline=await api('POST','/api/pipelines',{name:`Manual ${++serial}`,stages:terminal?['Entrada','Contato','Proposta','Ganho','Perdido']:['Entrada','Contato','Proposta']}),stages=(await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`)).stages;
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(1,'Pessoa',?,'lead')",[`manual-free:${serial}`]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'human')",[contact]).lastInsertRowid),created=await api('POST','/api/deals',{contact_id:contact,stage_id:stages[0].id,title:'Negócio'}),policy=workflowPipeline(1,pipeline.id);
 saveWorkflowPolicy(1,pipeline.id,1,{revision:policy.revision,enabled,config:{manual_policy:'none'},stages:conditions?{[stages[2].id]:{entry_conditions:[{field:'deal.score',operator:'gte',value:95}],required_evidence:['proof']}}:{},rules:[{from_stage_id:stages[0].id,to_stage_id:stages[2].id,event_type:'LEAD_QUALIFIED',mode:'automatic',allow_skip:true,conditions:conditions?[{field:'profile.need',operator:'exists'}]:[],required_evidence:conditions?['proof']:[]}]});
 return {pipeline,stages,contact,conversation,deal:workflowDeal(1,created.id)};
}
const patch=(f,body,context=agent,key=randomUUID())=>api('PATCH',`/api/deals/${f.deal.id}`,{...body,workflow_expected_version:workflowEtag(workflowDeal(1,f.deal.id))},{'idempotency-key':key},context);
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('human stage jumps and backward moves require neither criteria, evidence, reason nor override permission',async()=>{
 const f=await fixture(),key=randomUUID(),body={stage_id:f.stages[2].id,workflow_expected_version:workflowEtag(f.deal)};
 await api('PATCH',`/api/deals/${f.deal.id}`,body,{'idempotency-key':key},agent);await api('PATCH',`/api/deals/${f.deal.id}`,body,{'idempotency-key':key},agent);
 assert.equal(workflowDeal(1,f.deal.id).stage_id,f.stages[2].id);assert.equal(workflowDeal(1,f.deal.id).workflow_version,f.deal.workflow_version+1);
 const first=workflowDetail(1,f.deal.id).history[0];assert.equal(first.initiated_by_type,'human');assert.equal(first.reason,'');assert.equal(first.context.override,false);assert.equal(first.rule_id,null);
 await patch(f,{stage_id:f.stages[0].id});assert.equal(workflowDeal(1,f.deal.id).stage_id,f.stages[0].id);
 const current=workflowDeal(1,f.deal.id);await api('POST',`/api/deals/${f.deal.id}/move`,{to_stage_id:f.stages[1].id,override:true},{'if-match':workflowEtag(current),'idempotency-key':randomUUID()},agent);assert.equal(workflowDeal(1,f.deal.id).stage_id,f.stages[1].id);
});

test('human losses require a configured reason, reopen implicitly, and keep historical unknown losses in the reports',async()=>{
 for(const enabled of [false,true]){
  const f=await fixture({enabled}),reason=get('SELECT id,name FROM company_loss_reasons WHERE company_id=1 AND is_active=1 ORDER BY id LIMIT 1');await assert.rejects(()=>patch(f,{stage_id:f.stages[4].id}),error=>error.statusCode===400);assert.equal(workflowDeal(1,f.deal.id).status,'open');await patch(f,{stage_id:f.stages[4].id,lost_reason_id:reason.id});const lost=workflowDeal(1,f.deal.id);assert.equal(lost.status,'lost');assert.equal(lost.loss_reason_id,reason.id);assert.equal(lost.lost_reason,reason.name);assert.equal(lost.recovery_strategy,'arquivar');assert.ok(lossReasonMetrics(1,{pipelineId:f.pipeline.id}).some(row=>row.label===reason.name&&row.value===1));const legacy=await fixture({enabled});run("UPDATE deals SET status='lost',loss_reason_id=NULL,lost_reason=NULL WHERE id=?",[legacy.deal.id]);assert.ok(lossReasonMetrics(1,{pipelineId:legacy.pipeline.id}).some(row=>row.label==='Não informado'&&row.value===1));
  await patch(f,{stage_id:f.stages[0].id});const reopened=workflowDeal(1,f.deal.id);assert.equal(reopened.status,'open');assert.equal(reopened.closed_at,null);assert.equal(reopened.loss_reason_id,null);if(enabled)assert.equal(workflowDetail(1,f.deal.id).history[0].context.event_type,'DEAL_REOPENED');
 }
});

test('explicit human outcomes work without a configured terminal stage or a fabricated stage',async()=>{
 for(const status of ['lost','won']){
  const f=await fixture({terminal:false});await patch(f,{status,...(status==='lost'?{lost_reason_id:get('SELECT id FROM company_loss_reasons WHERE company_id=1 AND is_active=1 ORDER BY id LIMIT 1').id}:{})});const closed=workflowDeal(1,f.deal.id);assert.equal(closed.status,status);assert.equal(closed.stage_id,f.deal.stage_id);assert.ok(closed.closed_at);assert.equal(closed.value_cents,f.deal.value_cents);
  if(status==='lost'){await patch(f,{status:'open'});assert.equal(workflowDeal(1,f.deal.id).status,'open');}
  else{assert.equal(get('SELECT commercial_type FROM contacts WHERE id=?',[f.contact]).commercial_type,'customer');assert.equal(closed.historical_commercial_won,1);assert.equal(get('SELECT 1 FROM approved_deals WHERE id=?',[f.deal.id]),undefined);await assert.rejects(()=>patch(f,{stage_id:f.stages[1].id}),error=>error.statusCode===409);}
 }
});

test('explicit terminal stages determine status and reopening rejects unavailable or terminal destinations',async()=>{
 for(const [index,status]of [[3,'won'],[4,'lost']]){
  const f=await fixture();await api('POST',`/api/deals/${f.deal.id}/move`,{to_stage_id:f.stages[index].id,status:'open',statusOnly:true,...(status==='lost'?{lost_reason_id:get('SELECT id FROM company_loss_reasons WHERE company_id=1 AND is_active=1 ORDER BY id LIMIT 1').id}:{})},{'if-match':workflowEtag(f.deal),'idempotency-key':randomUUID()},agent);assert.equal(workflowDeal(1,f.deal.id).status,status);
 }
 const f=await fixture();await patch(f,{status:'lost',lost_reason_id:get('SELECT id FROM company_loss_reasons WHERE company_id=1 AND is_active=1 ORDER BY id LIMIT 1').id});const lost=workflowDeal(1,f.deal.id),company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Foreign reopen',?,'active')",[`manual-reopen-foreign-${serial}`]).lastInsertRowid);ensureCompanyPipelines(company);const foreign=get('SELECT id FROM pipeline_stages WHERE company_id=? LIMIT 1',[company]);
 for(const [target,status]of [[999999,404],[foreign.id,404],[f.stages[3].id,400],[f.stages[4].id,400]]){
  await assert.rejects(()=>api('POST',`/api/deals/${f.deal.id}/reopen`,{to_stage_id:target},{'if-match':workflowEtag(lost),'idempotency-key':randomUUID()},agent),error=>error.statusCode===status);assert.equal(workflowDeal(1,f.deal.id).workflow_version,lost.workflow_version);
 }
 await api('POST',`/api/deals/${f.deal.id}/reopen`,{to_stage_id:f.stages[0].id,status:'won'},{'if-match':workflowEtag(lost),'idempotency-key':randomUUID()},agent);assert.equal(workflowDeal(1,f.deal.id).status,'open');assert.equal(workflowDeal(1,f.deal.id).stage_id,f.stages[0].id);
});

test('an eligible closed business can be reopened through bulk without losing atomic replay',async()=>{
 const f=await fixture();await patch(f,{status:'lost',lost_reason_id:get('SELECT id FROM company_loss_reasons WHERE company_id=1 AND is_active=1 ORDER BY id LIMIT 1').id});const lost=workflowDeal(1,f.deal.id),key=randomUUID(),body={ids:[lost.id],pipeline_id:f.pipeline.id,action:'stage',stage_id:f.stages[1].id,workflow_versions:{[lost.id]:workflowEtag(lost)}};
 await api('POST','/api/deals/bulk',body,{'idempotency-key':key},agent);const after=workflowDeal(1,lost.id);assert.equal(after.status,'open');assert.equal(after.stage_id,f.stages[1].id);await api('POST','/api/deals/bulk',body,{'idempotency-key':key},agent);assert.equal(workflowDeal(1,lost.id).workflow_version,after.workflow_version);
});

test('explicit unavailable loss reasons still fail atomically and automation still requires one',async()=>{
 const f=await fixture(),before=workflowDeal(1,f.deal.id),reason=get('SELECT id FROM company_loss_reasons WHERE company_id=1 AND is_active=1 ORDER BY id LIMIT 1');
 for(const lost_reason_id of [999999])await assert.rejects(()=>patch(f,{status:'lost',lost_reason_id,title:'Não salvar'}),error=>error.statusCode===400);
 assert.equal(workflowDeal(1,f.deal.id).title,before.title);assert.equal(workflowDeal(1,f.deal.id).status,'open');assert.throws(()=>resolveLossReason(1,{}),/motivo/);
 await patch(f,{status:'lost',lost_reason_id:reason.id,recovery_strategy:'remarketing'});assert.equal(workflowDeal(1,f.deal.id).loss_reason_id,reason.id);assert.equal(workflowDeal(1,f.deal.id).recovery_strategy,'remarketing');
});

test('moving an already lost business preserves omitted loss metadata and its original closing date',async()=>{
 const f=await fixture({conditions:false}),reason=get('SELECT id,name FROM company_loss_reasons WHERE company_id=1 AND is_active=1 ORDER BY id LIMIT 1');await patch(f,{status:'lost',lost_reason_id:reason.id,recovery_strategy:'retomada'});run("UPDATE deals SET closed_at='2026-05-10T12:00:00Z' WHERE id=?",[f.deal.id]);
 const policy=workflowPipeline(1,f.pipeline.id);saveWorkflowPolicy(1,f.pipeline.id,1,{...policy,enabled:true,stages:{[f.stages[2].id]:{stage_type:'ARCHIVED'}},rules:policy.rules});await api('DELETE',`/api/loss-reasons/${reason.id}`);
 try{await patch(f,{stage_id:f.stages[2].id});const moved=workflowDeal(1,f.deal.id);assert.equal(moved.status,'lost');assert.equal(moved.loss_reason_id,reason.id);assert.equal(moved.lost_reason,reason.name);assert.equal(moved.recovery_strategy,'retomada');assert.equal(moved.closed_at,'2026-05-10T12:00:00Z');}
 finally{run('UPDATE company_loss_reasons SET is_active=1 WHERE id=?',[reason.id]);}
});

test('hidden, foreign, stale, classified and unauthorized writes retain structural guards',async()=>{
 const f=await fixture(),company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Foreign',?,'active')",[`manual-foreign-${serial}`]).lastInsertRowid);ensureCompanyPipelines(company);const foreign=get('SELECT id FROM pipeline_stages WHERE company_id=? LIMIT 1',[company]);
 assert.throws(()=>moveWorkflowDeal(1,f.deal.id,2,{to_stage_id:foreign.id,expected_version:workflowEtag(f.deal)}),error=>error.statusCode===404);
 run('INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES(1,?,?,3,0)',[f.stages[2].id,'Oculta']);assert.throws(()=>moveWorkflowDeal(1,f.deal.id,2,{to_stage_id:f.stages[2].id,expected_version:workflowEtag(f.deal)}),error=>error.statusCode===404);
 await patch(f,{stage_id:f.stages[1].id});assert.throws(()=>moveWorkflowDeal(1,f.deal.id,2,{to_stage_id:f.stages[0].id,expected_version:workflowEtag(f.deal)}),error=>error.code==='WORKFLOW_VERSION_CONFLICT');
 const key='company-role-permissions:1',prior=get('SELECT value FROM settings WHERE key=?',[key]);run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,JSON.stringify({roles:{agent:{'deals.edit':false}}})]);try{await assert.rejects(()=>patch(f,{stage_id:f.stages[0].id}),error=>error.statusCode===403);}finally{if(prior)run('UPDATE settings SET value=? WHERE key=?',[prior.value,key]);else run('DELETE FROM settings WHERE key=?',[key]);}
 await api('PATCH',`/api/contacts/${f.contact}/commercial-type`,{commercial_type:'staff'});await assert.rejects(()=>patch(f,{stage_id:f.stages[0].id}),error=>error.statusCode===409);
});

test('event-driven moves keep criteria even for HUMAN events, while suggestion approval is an explicit manual choice',async()=>{
 const f=await fixture();for(const source of ['CRM','HUMAN']){const event=recordWorkflowEvent({companyId:1,contactId:f.contact,dealId:f.deal.id,conversationId:f.conversation,eventType:'LEAD_QUALIFIED',source,sourceEventId:randomUUID()});flushWorkflowEvents({companyId:1});assert.equal(get('SELECT status FROM workflow_events WHERE id=?',[event.id]).status,'ignored');assert.equal(workflowDeal(1,f.deal.id).stage_id,f.deal.stage_id);}
 const allowed=await fixture({conditions:false}),policy=workflowPipeline(1,allowed.pipeline.id);saveWorkflowPolicy(1,allowed.pipeline.id,1,{...policy,enabled:true,config:{manual_policy:'none'},stages:{},rules:policy.rules.map(rule=>({...rule,mode:'suggest'}))});const event=recordWorkflowEvent({companyId:1,contactId:allowed.contact,dealId:allowed.deal.id,eventType:'LEAD_QUALIFIED',source:'CRM',sourceEventId:randomUUID()});flushWorkflowEvents({companyId:1});const suggestion=workflowDetail(1,allowed.deal.id).suggestions[0];assert.ok(suggestion);reviewWorkflowSuggestion(1,suggestion.id,2,{action:'approve',expected_version:workflowEtag(allowed.deal)});assert.equal(workflowDeal(1,allowed.deal.id).stage_id,allowed.stages[2].id);assert.equal(get('SELECT review_reason FROM workflow_suggestions WHERE id=?',[suggestion.id]).review_reason,'');assert.equal(get('SELECT status FROM workflow_events WHERE id=?',[event.id]).status,'suggested');
});
