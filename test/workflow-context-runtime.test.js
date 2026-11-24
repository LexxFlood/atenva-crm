import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const folder=mkdtempSync(join(tmpdir(),'atenva-context-runtime-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {ensureCompanyAgentConfig}=await import('../src/agent.js');
const {workflowPipeline,saveWorkflowPolicy}=await import('../src/pipeline-workflow-policy.js');
const {classifyContact}=await import('../src/contact-classification.js');
const {workflowDeal,workflowEtag,workflowDetail,bindWorkflowDeal,recordWorkflowEvent,flushWorkflowEvents,setWorkflowControl}=await import('../src/pipeline-workflow.js');
const {processWorkflowContextJobs}=await import('../src/workflow-context.js');
const originalFetch=globalThis.fetch;
globalThis.fetch=()=>{throw new Error('Context runtime fixtures must never contact an external provider');};
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(folder,{recursive:true,force:true});});

let serial=0;
const leadText='Recebi a proposta e quero conhecer os próximos passos.';
const teamText='Enviei a proposta comercial com os valores acordados.';
const naturalContext='O cliente recebeu a proposta e pediu os próximos passos da negociação.';
const contextFor=companyId=>({user:{id:1,companyId,companyRole:'owner',role:'admin',isMaster:true}});
const api=(f,method,path,body={},headers={})=>routeApi({method,headers},null,new URL('http://context-fixture'+path),body,contextFor(f.companyId));

async function fixture({optIn=true,enabled=true,target=1,twoRules=false,actions=[]}={}){
 const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Context runtime ${++serial}`,`context-runtime-${serial}`]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[companyId]);
 ensureCompanyPipelines(companyId);ensureCompanyAgentConfig(companyId);
 run('UPDATE company_agent_config SET enabled=0,autonomy_level=0 WHERE company_id=?',[companyId]);
 const f={companyId};
 f.pipeline=await api(f,'POST','/api/pipelines',{name:`Context pipeline ${serial}`,stages:['Entrada','Proposta','Negociação','Ganho','Perdido']});
 f.stages=(await api(f,'GET',`/api/pipeline?pipeline_id=${f.pipeline.id}`)).stages;
 f.contactId=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,consent_status) VALUES(?,?,?,'lead','granted')",[companyId,`Pessoa ${serial}`,`context-runtime:${serial}`]).lastInsertRowid);
 f.conversationId=Number(run("INSERT INTO conversations(contact_id,status,mode) VALUES(?,'open','human')",[f.contactId]).lastInsertRowid);
 f.deal=await api(f,'POST','/api/deals',{contact_id:f.contactId,stage_id:f.stages[0].id,title:`Context business ${serial}`});
 bindWorkflowDeal(companyId,f.conversationId,f.deal.id,1);
 const prior=workflowPipeline(companyId,f.pipeline.id);
 const makeRule=(to,context)=>({from_stage_id:f.stages[0].id,to_stage_id:f.stages[to].id,event_type:'CONTEXT_MATCHED',mode:'automatic',natural_context:context,context_managed:true,allow_skip:to>1,conditions:[],required_evidence:[]});
 f.policy=saveWorkflowPolicy(companyId,f.pipeline.id,1,{revision:prior.revision,enabled,config:{manual_policy:'none',...(optIn===null?{}:{context_analysis_enabled:optIn})},stages:{[f.stages[1].id]:{on_enter:actions},[f.stages[3].id]:{stage_type:'WON'},[f.stages[4].id]:{stage_type:'LOST'}},rules:twoRules?[makeRule(1,'O cliente pediu apenas uma apresentação inicial do produto.'),makeRule(2,naturalContext)]:[makeRule(target,naturalContext)]});
 f.deal=workflowDeal(companyId,f.deal.id);f.rule=f.policy.rules[twoRules?1:0];
 return f;
}
function message(f,{content=leadText,direction='inbound',sender='contact',status=direction==='inbound'?'received':'sent',type='text',metadata={},conversationId=f.conversationId}={}){
 return Number(run('INSERT INTO messages(conversation_id,direction,sender_type,content,status,type,metadata) VALUES(?,?,?,?,?,?,?)',[conversationId,direction,sender,content,status,type,JSON.stringify(metadata)]).lastInsertRowid);
}
function trigger(f,options){const id=message(f,options);flushWorkflowEvents({companyId:f.companyId});return id;}
const decision=(f,id,extra={})=>({rule_id:f.rule.id,confidence:.99,reason:'O contexto configurado foi demonstrado pela mensagem citada.',evidence:[{message_id:id,quote:leadText,speaker:'contact'}],event_id:null,...extra});
const outboundCount=f=>get("SELECT COUNT(*) AS n FROM messages WHERE conversation_id=? AND direction='outbound'",[f.conversationId]).n;
const transitionCount=f=>get('SELECT COUNT(*) AS n FROM workflow_stage_history WHERE company_id=? AND deal_uuid=? AND from_stage_id IS NOT NULL',[f.companyId,f.deal.workflow_uuid]).n;
async function work(f,respond){
 let insideDatabase=0,calls=0;
 const result=await processWorkflowContextJobs({companyId:f.companyId,deadline:Date.now()+15000,withDatabase:async callback=>{insideDatabase++;try{const value=callback();assert.equal(typeof value?.then,'undefined','database phases must stay synchronous');return value;}finally{insideDatabase--;}},requestModel:async prepared=>{assert.equal(insideDatabase,0,'model I/O must execute outside the database callback');calls++;return respond(prepared,calls);}});
 return {result,calls};
}
function noMove(f){assert.equal(workflowDeal(f.companyId,f.deal.id).stage_id,f.deal.stage_id);assert.equal(transitionCount(f),0);}

test('context analysis is opt-in and a disabled funnel does not schedule model work',async()=>{
 for(const options of [{optIn:null},{optIn:false},{enabled:false}]){
  const f=await fixture(options),id=trigger(f);
  if(options.optIn===null)assert.equal(workflowPipeline(f.companyId,f.pipeline.id).config.context_analysis_enabled,false);
  const {result,calls}=await work(f,()=>decision(f,id));assert.equal(calls,0);assert.equal(result.applied,0);noMove(f);assert.equal(outboundCount(f),0);
 }
});

test('explicit context opt-in works with a disabled agent without enabling or sending replies',async()=>{
 const f=await fixture({actions:[{action:'CREATE_TASK',title:'Preparar próximos passos',type:'followup',due_in_minutes:10}]}),id=trigger(f);
 noMove(f);
 const {result,calls}=await work(f,prepared=>{assert.equal(prepared.deal.id,f.deal.id);assert.ok(JSON.stringify(prepared).includes(naturalContext));assert.ok(JSON.stringify(prepared).includes(leadText));return decision(f,id);});
 assert.equal(calls,1);assert.equal(result.applied,1);assert.equal(workflowDeal(f.companyId,f.deal.id).stage_id,f.rule.to_stage_id);assert.equal(transitionCount(f),1);
 const detail=workflowDetail(f.companyId,f.deal.id),event=detail.events.find(row=>row.event_type==='CONTEXT_MATCHED');
 assert.equal(event.source,'AI');assert.equal(detail.history[0].rule_id,f.rule.id);assert.equal(detail.history[0].pipeline_revision,f.policy.revision);assert.equal(detail.history[0].initiated_by_type,'ai');
 assert.equal(get('SELECT COUNT(*) AS n FROM tasks WHERE deal_id=?',[f.deal.id]).n,1);assert.equal(outboundCount(f),0);assert.deepEqual({...get('SELECT enabled,autonomy_level FROM company_agent_config WHERE company_id=?',[f.companyId])},{enabled:0,autonomy_level:0});assert.equal(get('SELECT mode FROM conversations WHERE id=?',[f.conversationId]).mode,'human');
 await work(f,()=>{assert.fail('a completed job must not request another model decision');});assert.equal(transitionCount(f),1);assert.equal(get('SELECT COUNT(*) AS n FROM tasks WHERE deal_id=?',[f.deal.id]).n,1);
});

test('native messages do not bypass contextual analysis and the selected exact rule determines the transition',async()=>{
 const f=await fixture({twoRules:true}),id=trigger(f);noMove(f);
 const native=all('SELECT event_type,source FROM workflow_events WHERE company_id=? AND conversation_id=?',[f.companyId,f.conversationId]);assert.ok(native.some(row=>row.event_type==='MESSAGE_RECEIVED'&&row.source==='WHATSAPP'));assert.ok(!native.some(row=>row.event_type==='CONTEXT_MATCHED'));
 const {result}=await work(f,()=>decision(f,id));assert.equal(result.applied,1);const detail=workflowDetail(f.companyId,f.deal.id);assert.equal(detail.deal.stage_id,f.stages[2].id);assert.equal(detail.history[0].rule_id,f.policy.rules[1].id);assert.equal(transitionCount(f),1);
});

test('confirmed team outbound evidence retains its role and cannot impersonate a lead statement',async()=>{
 for(const sender of ['human','ai'])for(const speaker of ['team','contact']){
  const f=await fixture(),id=trigger(f,{direction:'outbound',sender,content:teamText});
  const {result}=await work(f,()=>decision(f,id,{evidence:[{message_id:id,quote:teamText,speaker}]}));
  if(speaker==='team'){assert.equal(result.applied,1);assert.equal(workflowDeal(f.companyId,f.deal.id).stage_id,f.rule.to_stage_id);}else{assert.equal(result.applied,0);noMove(f);}
  assert.equal(outboundCount(f),1,'analysis itself must not send a second message');
 }
});

test('fabricated, foreign, failed and system evidence cannot authorize a contextual move',async()=>{
 for(const kind of ['fabricated','other-thread','foreign-company','failed','system']){
  const f=await fixture();let proofId,proofText=leadText,speaker='contact';
  if(kind==='other-thread'){const thread=Number(run("INSERT INTO conversations(contact_id,status,mode) VALUES(?,'open','human')",[f.contactId]).lastInsertRowid);proofId=message(f,{conversationId:thread});}
  else if(kind==='foreign-company'){const foreign=await fixture();proofId=message(foreign);}
  else if(kind==='failed')proofId=message(f,{status:'failed'});
  else if(kind==='system')proofId=message(f,{type:'system'});
  const id=trigger(f);proofId??=id;if(kind==='fabricated')proofText='Esta frase nunca foi enviada nesta conversa.';
  const {result}=await work(f,()=>decision(f,id,{evidence:[{message_id:proofId,quote:proofText,speaker}]}));assert.equal(result.applied,0,kind);noMove(f);assert.equal(workflowDetail(f.companyId,f.deal.id).suggestions.length,0,kind);
 }
});

test('media captions are usable evidence without exposing attachment bytes to the model',async()=>{
 const f=await fixture(),secret='ATTACHMENT_BYTES_MUST_NOT_REACH_CONTEXT_MODEL',id=trigger(f,{type:'document',content:'[Documento]',metadata:{attachment:{filename:'proposta.pdf',caption:leadText,data:secret}}});
 const {result,calls}=await work(f,prepared=>{assert.ok(JSON.stringify(prepared.history).includes(leadText));assert.ok(!JSON.stringify(prepared).includes(secret));return decision(f,id);});assert.equal(calls,1);assert.equal(result.applied,1);assert.equal(workflowDeal(f.companyId,f.deal.id).stage_id,f.rule.to_stage_id);assert.equal(outboundCount(f),0);
});

test('newer reaction, system and failed rows do not invalidate the latest valid conversational trigger',async()=>{
 const f=await fixture(),id=trigger(f);message(f,{type:'reaction',content:'👍'});message(f,{type:'system',content:'Evento interno'});message(f,{status:'failed',content:'Mensagem não recebida'});
 const {result,calls}=await work(f,()=>decision(f,id));assert.equal(calls,1);assert.equal(result.applied,1);assert.equal(workflowDeal(f.companyId,f.deal.id).stage_id,f.rule.to_stage_id);
});

test('a policy revision or conversation binding changed during inference invalidates the old decision',async()=>{
 for(const change of ['rule-context','binding']){
  const f=await fixture();let second;
  if(change==='binding'){second=await api(f,'POST','/api/deals',{contact_id:f.contactId,stage_id:f.stages[0].id,title:'Outra oportunidade'});bindWorkflowDeal(f.companyId,f.conversationId,f.deal.id,1);}
  const id=trigger(f),etag=workflowEtag(workflowDeal(f.companyId,f.deal.id));
  const {result}=await work(f,()=>{
   if(change==='rule-context'){const p=workflowPipeline(f.companyId,f.pipeline.id);saveWorkflowPolicy(f.companyId,f.pipeline.id,1,{...p,stages:{},rules:p.rules.map(rule=>({...rule,natural_context:'Agora é necessário que o cliente confirme um prazo específico.'}))});assert.equal(workflowEtag(workflowDeal(f.companyId,f.deal.id)),etag);}
   else bindWorkflowDeal(f.companyId,f.conversationId,second.id,1);
   return decision(f,id);
  });
  assert.equal(result.applied,0,change);noMove(f);assert.equal(workflowDetail(f.companyId,f.deal.id).suggestions.length,0);if(second)assert.equal(workflowDeal(f.companyId,second.id).stage_id,second.stage_id);
 }
});

test('manual permanent, timed and deterministic holds continue blocking context automation',async()=>{
 for(const hold_policy of ['permanent','timed','deterministic']){
  const f=await fixture(),p=workflowPipeline(f.companyId,f.pipeline.id);f.policy=saveWorkflowPolicy(f.companyId,f.pipeline.id,1,{...p,stages:{},rules:p.rules.map(rule=>({...rule,allow_hold_override:true}))});f.rule=f.policy.rules[0];setWorkflowControl(f.companyId,f.deal.id,1,{expected_version:workflowEtag(f.deal),hold_policy,minutes:60,reason:'Aguardar a análise da equipe.'});f.deal=workflowDeal(f.companyId,f.deal.id);const id=trigger(f);
  const {result}=await work(f,()=>decision(f,id));assert.equal(result.applied,0,hold_policy);noMove(f);assert.equal(outboundCount(f),0);
 }
});

test('context rule mode is independent of agent permissions but stage automation and closed-conversation guards remain effective',async()=>{
 for(const kind of ['automatic','suggest','from-disabled','to-disabled','closed']){
  const f=await fixture(),p=workflowPipeline(f.companyId,f.pipeline.id);
  f.policy=saveWorkflowPolicy(f.companyId,f.pipeline.id,1,{...p,stages:{[f.stages[0].id]:{ai_enabled:false,ai_can_classify:false,ai_can_reply:false,ai_can_move_deal:false,...(kind==='from-disabled'?{automatic_transition_enabled:false}:{})},[f.stages[1].id]:kind==='to-disabled'?{automatic_transition_enabled:false}:{}},rules:p.rules.map(rule=>({...rule,mode:kind==='suggest'?'suggest':'automatic'}))});f.rule=f.policy.rules[0];
  if(kind==='closed')run("UPDATE conversations SET status='closed' WHERE id=?",[f.conversationId]);
  const id=trigger(f),{result}=await work(f,()=>decision(f,id));
  assert.equal(result.applied,kind==='automatic'?1:0,kind);assert.equal(result.suggested,kind==='suggest'?1:0,kind);if(kind!=='automatic')noMove(f);assert.equal(outboundCount(f),0);
 }
});

test('an exact native task event can supply evidence without fabricating a conversation message',async()=>{
 const f=await fixture();
 const task=Number(run("INSERT INTO tasks(company_id,contact_id,deal_id,conversation_id,title,type,due_at,status) VALUES(?,?,?,?,?,'meeting',?,'pending')",[f.companyId,f.contactId,f.deal.id,f.conversationId,'Reunião confirmada pela equipe','2099-03-10T12:00:00Z']).lastInsertRowid);
 flushWorkflowEvents({companyId:f.companyId});noMove(f);
 const event=get("SELECT id,source,evidence FROM workflow_events WHERE company_id=? AND deal_id=? AND event_type='MEETING_SCHEDULED' ORDER BY id DESC LIMIT 1",[f.companyId,f.deal.id]);assert.ok(event);assert.equal(event.source,'TASK');assert.equal(JSON.parse(event.evidence).task_id,task);
 const {result}=await work(f,()=>decision(f,0,{evidence:[],event_id:event.id}));assert.equal(result.applied,1);assert.equal(workflowDeal(f.companyId,f.deal.id).stage_id,f.rule.to_stage_id);assert.equal(outboundCount(f),0);
});

test('contextual terminal and critical conclusions remain suggestions without financial or customer side effects',async()=>{
 for(const target of [3,4]){
  const f=await fixture({target}),id=trigger(f);
  const {result}=await work(f,()=>decision(f,id));assert.equal(result.applied,0);assert.equal(result.suggested,1);noMove(f);const detail=workflowDetail(f.companyId,f.deal.id);assert.equal(detail.suggestions.length,1);assert.equal(detail.suggestions[0].to_stage_id,f.stages[target].id);
  assert.equal(get('SELECT commercial_type FROM contacts WHERE id=?',[f.contactId]).commercial_type,'lead');assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[f.contactId]).n,1);assert.equal(get("SELECT COUNT(*) AS n FROM revenue_journey_events WHERE company_id=? AND deal_id=? AND event_name='sale'",[f.companyId,f.deal.id]).n,0);assert.equal(outboundCount(f),0);
 }
});

test('unknown or another tenant rule cannot be used by a decision, while legacy AI still respects disabled agent gates',async()=>{
 const foreign=await fixture();
 for(const ruleId of [999999,foreign.rule.id]){
  const f=await fixture(),id=trigger(f),{result}=await work(f,()=>decision(f,id,{rule_id:ruleId}));assert.equal(result.applied,0);noMove(f);assert.equal(workflowDetail(f.companyId,f.deal.id).suggestions.length,0);
 }
 const f=await fixture(),p=workflowPipeline(f.companyId,f.pipeline.id);f.policy=saveWorkflowPolicy(f.companyId,f.pipeline.id,1,{...p,stages:{},rules:[{...p.rules[0],event_type:'LEAD_QUALIFIED',natural_context:'',context_managed:false}]});f.rule=f.policy.rules[0];const id=message(f);
 const event=recordWorkflowEvent({companyId:f.companyId,contactId:f.contactId,dealId:f.deal.id,conversationId:f.conversationId,eventType:'LEAD_QUALIFIED',source:'AI',sourceEventId:randomUUID(),confidence:.99,evidence:{message_id:id,quote:leadText}});flushWorkflowEvents({companyId:f.companyId});assert.equal(get('SELECT status FROM workflow_events WHERE id=?',[event.id]).status,'ignored');noMove(f);
});

test('provider failures leave a bounded retry without leaking text or applying a partial transition',async()=>{
 const f=await fixture(),id=trigger(f),secret='PRIVATE_PROVIDER_BODY_AND_CONVERSATION_TEXT';
 const failed=await work(f,()=>{throw new Error(secret);});assert.equal(failed.calls,1);assert.equal(failed.result.failed,1);assert.equal(failed.result.applied,0);noMove(f);
 const job=get('SELECT * FROM workflow_context_jobs WHERE company_id=? ORDER BY id DESC LIMIT 1',[f.companyId]);assert.equal(job.status,'pending');assert.equal(job.attempts,1);assert.ok(!JSON.stringify(job).includes(secret));assert.ok(!JSON.stringify(failed.result).includes(secret));
 run("UPDATE workflow_context_jobs SET available_at=datetime('now','-1 minute') WHERE id=?",[job.id]);
 const retried=await work(f,()=>decision(f,id));assert.equal(retried.calls,1);assert.equal(retried.result.applied,1);assert.equal(transitionCount(f),1);assert.equal(get('SELECT attempts FROM workflow_context_jobs WHERE id=?',[job.id]).attempts,2);assert.equal(outboundCount(f),0);
});

test('custom funnels and customer portfolios advance the same persisted business shown by the API and reports',async()=>{
 for(const kind of ['custom','customers']){
  const f=await fixture();let originalDeal=null;
  if(kind==='customers'){
   originalDeal=f.deal;const classification=classifyContact(f.companyId,1,f.contactId,'customer');f.deal=workflowDeal(f.companyId,classification.lifecycle.customer_deal_id);assert.notEqual(f.deal.id,originalDeal.id);
   f.pipeline=get('SELECT * FROM pipelines WHERE id=? AND company_id=?',[f.deal.pipeline_id,f.companyId]);f.stages=(await api(f,'GET',`/api/pipeline?pipeline_id=${f.pipeline.id}`)).stages;
   const p=workflowPipeline(f.companyId,f.pipeline.id);f.policy=saveWorkflowPolicy(f.companyId,f.pipeline.id,1,{revision:p.revision,enabled:true,config:{manual_policy:'none',context_analysis_enabled:true},stages:{},rules:[{from_stage_id:f.deal.stage_id,to_stage_id:f.stages[1].id,event_type:'CONTEXT_MATCHED',mode:'automatic',natural_context:naturalContext,context_managed:true,conditions:[],required_evidence:[]}]});f.rule=f.policy.rules[0];bindWorkflowDeal(f.companyId,f.conversationId,f.deal.id,1);
  }
  assert.equal(f.pipeline.kind,kind);const id=trigger(f),{result}=await work(f,()=>decision(f,id));assert.equal(result.applied,1,kind);
  const current=await api(f,'GET',`/api/deals/${f.deal.id}`),board=await api(f,'GET',`/api/pipeline?pipeline_id=${f.pipeline.id}&status=all`);assert.equal(current.id,f.deal.id);assert.equal(current.workflow_uuid,f.deal.workflow_uuid);assert.equal(current.stage_id,f.rule.to_stage_id);assert.equal(board.deals.filter(row=>row.id===f.deal.id).length,1);assert.equal(board.deals.find(row=>row.id===f.deal.id).stage_id,f.rule.to_stage_id);
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(new Date()),report=await api(f,'GET',`/api/insights/dashboard?start=${day}&end=${day}&pipeline=${f.pipeline.id}`);
  assert.equal(report.overview.stage_basis,'current_business_stage');assert.equal(report.overview.stages.find(stage=>stage.id===f.rule.to_stage_id).current_value,1);assert.equal(report.overview.stages.reduce((sum,stage)=>sum+stage.current_value,0),1);assert.equal(transitionCount(f),1);assert.equal(outboundCount(f),0);
  if(originalDeal){assert.equal(workflowDeal(f.companyId,originalDeal.id).stage_id,originalDeal.stage_id);assert.equal(get('SELECT commercial_excluded FROM deals WHERE id=?',[originalDeal.id]).commercial_excluded,1);assert.equal(get("SELECT COUNT(*) AS n FROM revenue_journey_events WHERE company_id=? AND contact_id=? AND event_name='sale'",[f.companyId,f.contactId]).n,0);}
 }
});

test('a context suggestion can be approved explicitly by a human once, preserving holds, evidence and one entry task',async()=>{
 const f=await fixture({actions:[{action:'CREATE_TASK',title:'Acompanhar proposta aprovada',type:'followup',due_in_minutes:15}]}),p=workflowPipeline(f.companyId,f.pipeline.id);
 f.policy=saveWorkflowPolicy(f.companyId,f.pipeline.id,1,{...p,stages:{},rules:p.rules.map(rule=>({...rule,mode:'suggest'}))});f.rule=f.policy.rules[0];const id=trigger(f),analysis=await work(f,()=>decision(f,id));
 assert.equal(analysis.result.suggested,1);assert.equal(analysis.result.applied,0);noMove(f);assert.equal(get('SELECT COUNT(*) AS n FROM tasks WHERE deal_id=?',[f.deal.id]).n,0);
 const suggestion=workflowDetail(f.companyId,f.deal.id).suggestions[0],path=`/api/pipeline-workflow/suggestions/${suggestion.id}`,etag=workflowEtag(workflowDeal(f.companyId,f.deal.id)),body={action:'approve'};
 // Isolate the human-vs-automation hold gate without invalidating the captured
 // version. The public pause action intentionally stales pending suggestions.
 run("INSERT INTO workflow_deal_controls(deal_id,company_id,hold_policy,updated_by) VALUES(?,?,'permanent',1) ON CONFLICT(deal_id) DO UPDATE SET hold_policy='permanent',hold_until=NULL",[f.deal.id,f.companyId]);
 await assert.rejects(()=>api(f,'POST',path,body,{'idempotency-key':randomUUID(),'if-match':`${f.deal.workflow_uuid}:999999`}),error=>error.statusCode===409);noMove(f);assert.equal(get('SELECT status FROM workflow_suggestions WHERE id=?',[suggestion.id]).status,'pending');
 const key=randomUUID(),headers={'idempotency-key':key,'if-match':etag},approved=await api(f,'POST',path,body,headers);assert.equal(approved.deal.id,f.deal.id);assert.equal(approved.deal.stage_id,f.rule.to_stage_id);
 const history=workflowDetail(f.companyId,f.deal.id).history[0];assert.equal(history.initiated_by_type,'human');assert.equal(history.initiated_by_id,1);assert.equal(history.rule_id,f.rule.id);assert.equal(history.context.evidence.citations[0].message_id,id);assert.equal(get('SELECT hold_policy FROM workflow_deal_controls WHERE deal_id=?',[f.deal.id]).hold_policy,'permanent');
 await api(f,'POST',path,body,headers);await assert.rejects(()=>api(f,'POST',path,body,{'idempotency-key':randomUUID(),'if-match':workflowEtag(workflowDeal(f.companyId,f.deal.id))}),error=>error.statusCode===409);
 assert.equal(transitionCount(f),1);assert.equal(get('SELECT COUNT(*) AS n FROM tasks WHERE deal_id=?',[f.deal.id]).n,1);assert.equal(get('SELECT status FROM workflow_suggestions WHERE id=?',[suggestion.id]).status,'approved');assert.equal(outboundCount(f),0);
});

test('a critical context suggestion closes a sale only after human approval and records one sale and customer portfolio',async()=>{
 const f=await fixture({target:3}),value=990000;run('UPDATE deals SET value_cents=? WHERE id=?',[value,f.deal.id]);const id=trigger(f),analysis=await work(f,()=>decision(f,id));
 assert.equal(analysis.result.applied,0);assert.equal(analysis.result.suggested,1);noMove(f);assert.equal(get('SELECT commercial_type FROM contacts WHERE id=?',[f.contactId]).commercial_type,'lead');assert.equal(get("SELECT COUNT(*) AS n FROM revenue_journey_events WHERE company_id=? AND deal_id=? AND event_name='sale'",[f.companyId,f.deal.id]).n,0);
 const suggestion=workflowDetail(f.companyId,f.deal.id).suggestions[0],path=`/api/pipeline-workflow/suggestions/${suggestion.id}`,body={action:'approve'},headers={'idempotency-key':randomUUID(),'if-match':workflowEtag(workflowDeal(f.companyId,f.deal.id))};
 const approved=await api(f,'POST',path,body,headers);assert.equal(approved.deal.status,'won');assert.equal(approved.deal.stage_id,f.rule.to_stage_id);assert.equal(approved.deal.workflow_uuid,f.deal.workflow_uuid);assert.equal(get('SELECT commercial_type FROM contacts WHERE id=?',[f.contactId]).commercial_type,'customer');
 const sales=all("SELECT event_value_cents,financial_eligible FROM revenue_journey_events WHERE company_id=? AND deal_id=? AND event_name='sale'",[f.companyId,f.deal.id]);assert.equal(sales.length,1);assert.equal(sales[0].event_value_cents,value);assert.equal(sales[0].financial_eligible,1);
 const portfolio=all("SELECT d.id,d.value_cents,d.status FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='customers' AND d.contact_id=?",[f.companyId,f.contactId]);assert.equal(portfolio.length,1);assert.notEqual(portfolio[0].id,f.deal.id);assert.equal(portfolio[0].value_cents,0);assert.equal(portfolio[0].status,'open');
 await api(f,'POST',path,body,headers);await assert.rejects(()=>api(f,'POST',path,body,{'idempotency-key':randomUUID(),'if-match':workflowEtag(workflowDeal(f.companyId,f.deal.id))}),error=>error.statusCode===409);
 assert.equal(transitionCount(f),1);assert.equal(get("SELECT COUNT(*) AS n FROM revenue_journey_events WHERE company_id=? AND deal_id=? AND event_name='sale'",[f.companyId,f.deal.id]).n,1);assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[f.contactId]).n,2);assert.equal(outboundCount(f),0);
});
