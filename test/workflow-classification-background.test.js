import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'workflow-classification-jobs-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,all,get,run}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi,processScheduledMessages}=await import('../src/api.js');
const {workflowPipeline,saveWorkflowPolicy}=await import('../src/pipeline-workflow-policy.js');
const {checkWorkflowSlas,flushWorkflowEvents,retryWorkflowAction,workflowDeal,workflowEtag,moveWorkflowDeal,recordWorkflowEvent}=await import('../src/pipeline-workflow.js');
const {classifyContact}=await import('../src/contact-classification.js');
const {ensureCompanyAgentConfig}=await import('../src/agent.js');ensureCompanyAgentConfig(1);run('UPDATE company_agent_config SET enabled=1 WHERE company_id=1');
const {flushRevenueDomainEvents,enqueueRevenueExport}=await import('../src/revenue-ledger.js');
const context={user:{id:1,role:'admin',companyRole:'owner',companyId:1,isMaster:true}},api=(method,path,body={},ctx=context)=>routeApi({method,headers:{}},null,new URL('http://fixture'+path),body,ctx);
let serial=0;
async function fixture({actions=[],wonActions=[]}={}){
 const pipeline=await api('POST','/api/pipelines',{name:`Background ${++serial}`,stages:['Entrada','Qualificado','Ganho']}),stages=(await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`)).stages;
 const policy=workflowPipeline(1,pipeline.id);saveWorkflowPolicy(1,pipeline.id,1,{revision:policy.revision,enabled:true,config:{manual_policy:'none'},stages:{[stages[0].id]:{sla_minutes:10,sla_warning_ratio:.8,on_enter:actions},[stages[2].id]:{stage_type:'WON',on_enter:wonActions}},rules:[]});
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,consent_status) VALUES(1,?,?,'lead','granted')",[`Background ${serial}`,`+55119999${String(serial).padStart(5,'0')}`]).lastInsertRowid),conversation=Number(run("INSERT INTO conversations(contact_id,mode,customer_window_until) VALUES(?,'autopilot','2099-01-01T12:00:00Z')",[contact]).lastInsertRowid);
 const id=Number(run("INSERT INTO deals(contact_id,stage_id,title,value_cents) VALUES(?,?,?,990000)",[contact,stages[0].id,`Background ${serial}`]).lastInsertRowid),deal=workflowDeal(1,id),history=get('SELECT * FROM workflow_stage_history WHERE company_id=1 AND deal_uuid=? ORDER BY id DESC LIMIT 1',[deal.workflow_uuid]);
 return {pipeline,stages,contact,conversation,deal,history};
}
const taskAction=title=>({action:'CREATE_TASK',title,type:'followup',due_in_minutes:10});
const taskCount=deal=>get('SELECT COUNT(*) AS n FROM tasks WHERE deal_id=?',[deal]).n;
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('SLA ignores staff/partner/other and original customer sale while customer portfolio stays eligible',async()=>{
 for(const type of ['staff','partner','other','customer']){
  const f=await fixture();run("UPDATE deals SET stage_entered_at=datetime('now','-20 minutes') WHERE id=?",[f.deal.id]);run("UPDATE workflow_pipeline_policies SET enabled_at=datetime('now','-20 minutes') WHERE pipeline_id=?",[f.pipeline.id]);
  const classified=classifyContact(1,1,f.contact,type);assert.equal(get('SELECT commercial_excluded FROM deals WHERE id=?',[f.deal.id]).commercial_excluded,1);
  checkWorkflowSlas({companyId:1});assert.equal(taskCount(f.deal.id),0);assert.equal(get('SELECT COUNT(*) AS n FROM workflow_alerts WHERE deal_id=?',[f.deal.id]).n,0);
  if(type==='customer'){
   const portfolio=workflowDeal(1,classified.lifecycle.customer_deal_id),policy=workflowPipeline(1,portfolio.pipeline_id);saveWorkflowPolicy(1,portfolio.pipeline_id,1,{revision:policy.revision,enabled:true,config:{manual_policy:'none'},stages:{[portfolio.stage_id]:{sla_minutes:10,sla_warning_ratio:.8}},rules:[]});
   run("UPDATE deals SET stage_entered_at=datetime('now','-20 minutes') WHERE id=?",[portfolio.id]);run("UPDATE workflow_pipeline_policies SET enabled_at=datetime('now','-20 minutes') WHERE pipeline_id=?",[portfolio.pipeline_id]);
   assert.equal(checkWorkflowSlas({companyId:1}).breaches,1);assert.equal(taskCount(portfolio.id),1);
  }
 }
});

test('delayed creation entry and queued events become audited skips after classification, never replayed',async()=>{
 const f=await fixture({actions:[taskAction('Delayed excluded task')]}),event=recordWorkflowEvent({companyId:1,contactId:f.contact,dealId:f.deal.id,conversationId:f.conversation,eventType:'LEAD_QUALIFIED',source:'HUMAN',sourceEventId:'classification-delayed-fixture',evidence:{reason:'Queued before classification'}});
 classifyContact(1,1,f.contact,'staff');flushWorkflowEvents({companyId:1});
 const initialized=get("SELECT status,result FROM workflow_action_runs WHERE company_id=1 AND history_id=? AND action_key='stage_initialized'",[f.history.id]);assert.equal(initialized.status,'skipped');assert.match(initialized.result,/classificação/);assert.equal(taskCount(f.deal.id),0);
 const saved=get('SELECT status,evidence FROM workflow_events WHERE id=?',[event.id]);assert.equal(saved.status,'ignored');assert.match(saved.evidence,/Queued before classification/);
 classifyContact(1,1,f.contact,'lead');flushWorkflowEvents({companyId:1});assert.equal(taskCount(f.deal.id),0);assert.equal(get('SELECT COUNT(*) AS n FROM workflow_stage_history WHERE company_id=1 AND deal_uuid=?',[f.deal.workflow_uuid]).n,1);
});

test('failed entry task retry is permanently skipped with original failure and history retained',async()=>{
 const f=await fixture({actions:[taskAction('Retry excluded task')]});
 db.exec("CREATE TRIGGER excluded_task_failure BEFORE INSERT ON tasks WHEN NEW.title='Retry excluded task' BEGIN SELECT RAISE(ABORT,'Original retry fixture error');END;");
 try{flushWorkflowEvents({companyId:1});}finally{db.exec('DROP TRIGGER excluded_task_failure');}
 const action=get("SELECT * FROM workflow_action_runs WHERE history_id=? AND status='failed'",[f.history.id]);assert.ok(action);assert.equal(taskCount(f.deal.id),0);
 classifyContact(1,1,f.contact,'partner');retryWorkflowAction(1,action.id);
 const saved=get('SELECT * FROM workflow_action_runs WHERE id=?',[action.id]);assert.equal(saved.status,'skipped');assert.equal(saved.attempts,action.attempts);assert.match(saved.last_error,/Original retry fixture error/);assert.match(saved.result,/classificação/);assert.equal(taskCount(f.deal.id),0);
 assert.throws(()=>retryWorkflowAction(1,action.id),error=>error.statusCode===404);assert.ok(get('SELECT 1 FROM workflow_stage_history WHERE id=?',[f.history.id]));
});

test('excluded workflow scheduled message is cancelled with payload/audit while explicit human schedule sends only in simulation',async()=>{
 const f=await fixture();classifyContact(1,1,f.contact,'staff');const current=workflowDeal(1,f.deal.id);
 const queued=Number(run("INSERT INTO scheduled_messages(conversation_id,send_at,payload) VALUES(?,datetime('now','-1 minute'),?)",[f.conversation,JSON.stringify({kind:'workflow',automatic:true,content:'Never send excluded workflow fixture',deal_id:f.deal.id,deal_uuid:f.deal.workflow_uuid,deal_version:current.workflow_version,workflow_history_id:f.history.id})]).lastInsertRowid);
 run("INSERT INTO workflow_action_runs(company_id,history_id,action_key,status,result) VALUES(1,?,'stage:0:SEND_MESSAGE','completed',?)",[f.history.id,JSON.stringify({scheduled_message_id:queued})]);
 run("UPDATE scheduled_messages SET status='failed',last_error='Failure before classification' WHERE id=?",[queued]);
 await api('POST',`/api/automations/scheduled/${queued}/retry`,{reviewed_delivery:true});
 const manual=Number(run("INSERT INTO scheduled_messages(conversation_id,send_at,payload) VALUES(?,datetime('now','-1 minute'),?)",[f.conversation,JSON.stringify({kind:'followup',content:'Explicit human fixture message',created_by:1})]).lastInsertRowid);
 const originalFetch=globalThis.fetch;globalThis.fetch=()=>{throw Error('No real provider calls are permitted');};
 try{await processScheduledMessages(1,{inboundResult:{processed:0},withDatabase:callback=>callback()});}finally{globalThis.fetch=originalFetch;}
 const schedule=get('SELECT * FROM scheduled_messages WHERE id=?',[queued]);assert.equal(schedule.status,'cancelled');assert.equal(schedule.claimed_at,null);assert.match(schedule.payload,/workflow_ineligible/);assert.match(schedule.payload,/Never send excluded workflow fixture/);
 assert.equal(get("SELECT status FROM workflow_action_runs WHERE history_id=? AND action_key='stage:0:SEND_MESSAGE'",[f.history.id]).status,'skipped');
 assert.equal(get('SELECT status FROM scheduled_messages WHERE id=?',[manual]).status,'sent');assert.equal(get("SELECT COUNT(*) AS n FROM messages WHERE conversation_id=? AND direction='outbound'",[f.conversation]).n,1);assert.match(get("SELECT metadata FROM messages WHERE conversation_id=? AND direction='outbound'",[f.conversation]).metadata,/simulated.*true/);
});

test('eligible workflow schedules still dispatch; stale UUID and a different contact cannot borrow their history',async()=>{
 const f=await fixture(),other=await fixture(),base={kind:'workflow',automatic:true,content:'Eligible workflow fixture',deal_id:f.deal.id,deal_uuid:f.deal.workflow_uuid,deal_version:f.deal.workflow_version,workflow_history_id:f.history.id};
 const schedule=payload=>Number(run("INSERT INTO scheduled_messages(conversation_id,send_at,payload) VALUES(?,datetime('now','-1 minute'),?)",[f.conversation,JSON.stringify(payload)]).lastInsertRowid);
 const current=schedule(base),legacy=schedule({...base,deal_uuid:undefined}),stale=schedule({...base,deal_uuid:other.deal.workflow_uuid}),wrongContact=schedule({...base,deal_id:other.deal.id,deal_uuid:other.deal.workflow_uuid,deal_version:other.deal.workflow_version,workflow_history_id:other.history.id});
 const originalFetch=globalThis.fetch;globalThis.fetch=()=>{throw Error('No real provider calls are permitted');};
 try{await processScheduledMessages(1,{inboundResult:{processed:0},withDatabase:callback=>callback()});}finally{globalThis.fetch=originalFetch;}
 for(const id of [current,legacy])assert.equal(get('SELECT status FROM scheduled_messages WHERE id=?',[id]).status,'sent');
 for(const id of [stale,wrongContact]){const row=get('SELECT status,payload FROM scheduled_messages WHERE id=?',[id]);assert.equal(row.status,'cancelled');assert.match(row.payload,/workflow_ineligible/);}
 assert.equal(get("SELECT COUNT(*) AS n FROM messages WHERE conversation_id=? AND direction='outbound'",[f.conversation]).n,2);assert.equal(get("SELECT COUNT(*) AS n FROM messages WHERE conversation_id=? AND direction='outbound'",[other.conversation]).n,0);
});

test('genuine winning sale keeps native financial ledger but excluded terminal entry tasks/messages/intermediate conversions skip',async()=>{
 const template=Number(run("INSERT INTO message_templates(company_id,meta_name,provider_name,display_name,category,body,status,source) VALUES(1,'background_won_fixture','background_won_fixture','Won fixture','utility','Terminal message fixture','approved','meta')").lastInsertRowid);
 const f=await fixture({wonActions:[taskAction('Excluded won task'),{action:'SEND_MESSAGE',template_id:template,delay_minutes:10},{action:'RECORD_CONVERSION',event_name:'proposal'}]});
 moveWorkflowDeal(1,f.deal.id,1,{to_stage_id:f.stages[2].id,expected_version:workflowEtag(f.deal),reason:'Venda confirmada pela equipe.'},{override:true});flushRevenueDomainEvents({companyId:1});
 const deal=workflowDeal(1,f.deal.id);assert.equal(deal.status,'won');assert.equal(deal.historical_commercial_won,1);assert.equal(deal.commercial_excluded,1);assert.equal(taskCount(f.deal.id),0);
 assert.equal(get("SELECT COUNT(*) AS n FROM scheduled_messages WHERE json_extract(payload,'$.deal_id')=?",[f.deal.id]).n,0);
 assert.equal(get("SELECT COUNT(*) AS n FROM revenue_journey_events WHERE deal_id=? AND event_name='proposal'",[f.deal.id]).n,0);
 const sales=all("SELECT * FROM revenue_journey_events WHERE deal_id=? AND event_name='sale'",[f.deal.id]);assert.equal(sales.length,1);assert.equal(sales[0].financial_eligible,1);assert.equal(sales[0].event_value_cents,990000);enqueueRevenueExport(1,sales[0].id,{destination:'meta',validateOnly:true});enqueueRevenueExport(1,sales[0].id,{destination:'meta',validateOnly:true});assert.equal(get('SELECT COUNT(*) AS n FROM revenue_conversion_exports WHERE journey_event_id=?',[sales[0].id]).n,1);
 flushWorkflowEvents({companyId:1});flushRevenueDomainEvents({companyId:1});assert.equal(get("SELECT COUNT(*) AS n FROM revenue_journey_events WHERE deal_id=? AND event_name='sale'",[f.deal.id]).n,1);
});
