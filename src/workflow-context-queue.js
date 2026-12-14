import {randomUUID} from 'node:crypto';
import {all,get,run,now,asJson,transaction} from './db.js';
import {workflowPipeline} from './pipeline-workflow-policy.js';
import {workflowContextModelStatus} from './workflow-context-model.js';

const eventTypes=new Set(['MESSAGE_RECEIVED','MESSAGE_SENT','MEETING_SCHEDULED','MEETING_COMPLETED','PROPOSAL_CREATED','PROPOSAL_SENT','PROPOSAL_ACCEPTED','CONTRACT_SENT','CONTRACT_SIGNED','PAYMENT_CREATED','PAYMENT_CONFIRMED','QUALIFICATION_COMPLETED','LEAD_QUALIFIED','FOLLOW_UP_COMPLETED']);
const messageTypes=new Set(['MESSAGE_RECEIVED','MESSAGE_SENT']);
const maxAttempts=3,claimSeconds=120;
const stamp=value=>{const text=String(value||'');return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/i.test(text)?text:text.replace(' ','T')+'Z');};
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const messageMetadata="CASE WHEN json_valid(m.metadata) THEN m.metadata ELSE '{}' END";
const caption=`COALESCE(NULLIF(json_extract(${messageMetadata},'$.media.caption'),''),NULLIF(json_extract(${messageMetadata},'$.attachment.caption'),''),'')`;
const effectiveContent=`CASE WHEN m.type IN('image','video','document','audio') AND (trim(m.content)='' OR trim(m.content) GLOB '[[]*]') THEN ${caption} ELSE m.content END`;
// Select only conversational facts. Never load attachment/audio bytes into a job.
const messageFields=`m.id,m.conversation_id,m.direction,m.sender_type,m.sender_id,m.type,${effectiveContent} AS content,m.status,m.created_at`;
const usableMessage=`((m.direction='inbound' AND m.sender_type='contact' AND m.status NOT IN('queued','failed')) OR (m.direction='outbound' AND m.sender_type IN('human','ai') AND m.status IN('sent','delivered','read'))) AND m.type IN('text','button','interactive','image','video','document','audio') AND COALESCE(json_extract(${messageMetadata},'$.audio_pending'),0)!=1 AND trim(${effectiveContent})!='' AND ${effectiveContent} NOT LIKE '[Áudio sem transcrição]%'`;
let jobListener=null;
export function setWorkflowContextJobListener(listener){jobListener=typeof listener==='function'?listener:null;}
export function workflowCompanyActive(companyId){return positive(companyId)&&Boolean(get("SELECT 1 FROM company_profiles WHERE id=? AND deleted_at IS NULL AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))",[Number(companyId)]));}

function ownedDeal(companyId,dealId){return get(`SELECT d.*,s.pipeline_id FROM approved_deals d JOIN contacts c ON c.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=c.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=c.company_id WHERE c.company_id=? AND d.id=? AND d.status='open' AND d.admission_status='approved' AND COALESCE(ps.is_visible,1)=1`,[companyId,dealId]);}
function held(companyId,dealId){const control=get('SELECT hold_policy,hold_until FROM workflow_deal_controls WHERE company_id=? AND deal_id=?',[companyId,dealId]);return Boolean(control&&(control.hold_policy==='permanent'||control.hold_policy==='deterministic'||control.hold_policy==='timed'&&stamp(control.hold_until)>Date.now()));}
function uniqueDeal(companyId,contactId,dealId){const rows=all(`SELECT d.id FROM approved_deals d JOIN contacts c ON c.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=c.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=c.company_id WHERE c.company_id=? AND c.id=? AND d.status='open' AND d.admission_status='approved' AND COALESCE(ps.is_visible,1)=1 LIMIT 2`,[companyId,contactId]);return rows.length===1&&rows[0].id===dealId;}
function conversationAllowed(companyId,deal,conversationId){
 const conversation=get("SELECT c.id,c.contact_id,c.status FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=? AND c.contact_id=? AND c.status!='closed'",[conversationId,companyId,deal.contact_id]);if(!conversation)return false;
 const binding=get('SELECT deal_id FROM workflow_conversation_deals WHERE company_id=? AND conversation_id=? AND is_primary=1',[companyId,conversationId]);
 return binding?binding.deal_id===deal.id:uniqueDeal(companyId,deal.contact_id,deal.id);
}
function resolveConversation(companyId,deal,event){
 if(event.conversation_id&&conversationAllowed(companyId,deal,event.conversation_id))return event.conversation_id;
 // A message is inseparable from its original conversation, even after rebinding.
 if(messageTypes.has(event.event_type))return null;
 const bound=get("SELECT b.conversation_id FROM workflow_conversation_deals b JOIN conversations c ON c.id=b.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE b.company_id=? AND b.deal_id=? AND b.is_primary=1 AND ct.company_id=? AND c.contact_id=? AND c.status!='closed' ORDER BY b.created_at DESC,c.id DESC LIMIT 1",[companyId,deal.id,companyId,deal.contact_id]);if(bound)return bound.conversation_id;
 if(!uniqueDeal(companyId,deal.contact_id,deal.id))return null;
 return get("SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=? AND c.contact_id=? AND c.status!='closed' AND NOT EXISTS(SELECT 1 FROM workflow_conversation_deals b WHERE b.company_id=? AND b.conversation_id=c.id AND b.is_primary=1 AND b.deal_id!=?) ORDER BY c.id DESC LIMIT 1",[companyId,deal.contact_id,companyId,deal.id])?.id||null;
}
function contextRules(pipeline,stage){return pipeline.rules.filter(rule=>{
 const to=pipeline.stages.find(value=>value.id===rule.to_stage_id);
 return rule.from_stage_id===stage.id&&rule.event_type==='CONTEXT_MATCHED'&&['automatic','suggest'].includes(rule.mode)&&typeof rule.natural_context==='string'&&rule.natural_context.trim().length>=8&&to?.is_visible&&to.local_position>stage.local_position&&to.policy.automatic_transition_enabled;
 }).map(rule=>{const to=pipeline.stages.find(value=>value.id===rule.to_stage_id);return {...rule,to_stage_name:to.name,from_policy:stage.policy,to_policy:to.policy};});}
function policyContext(companyId,deal,event){
 if(!workflowCompanyActive(companyId))return null;
 const pipeline=workflowPipeline(companyId,deal.pipeline_id),stage=pipeline.stages.find(value=>value.id===deal.stage_id);
 const saved=get('SELECT updated_at FROM workflow_pipeline_policies WHERE company_id=? AND pipeline_id=?',[companyId,deal.pipeline_id]);
 if(!pipeline.enabled||pipeline.config.context_analysis_enabled!==true||!stage?.is_visible||!stage.policy.automatic_transition_enabled||held(companyId,deal.id))return null;
 const occurred=stamp(event.occurred_at),enabled=stamp(pipeline.enabled_at),updated=stamp(saved?.updated_at),evidence=typeof event.evidence==='object'?event.evidence:asJson(event.evidence,{});
 // Native SQLite events have second precision. Durable floors reject backlog in
 // that same second without dropping events inserted immediately after a save.
 if(!Number.isFinite(occurred)||!Number.isFinite(enabled)||!Number.isFinite(updated)||occurred<Math.floor(enabled/1000)*1000||occurred<Math.floor(updated/1000)*1000||event.id<=Number(pipeline.config.context_event_floor_id||0))return null;
 if(Object.hasOwn(evidence,'source_outbox_id')&&(!positive(evidence.source_outbox_id)||Number(evidence.source_outbox_id)<=Number(pipeline.config.context_outbox_floor_id||0)))return null;
 const rules=contextRules(pipeline,stage);return rules.length?{pipeline,stage,rules}:null;
}
function eventMessage(event,conversationId){
 const evidence=typeof event.evidence==='object'?event.evidence:asJson(event.evidence,{}),id=Number(evidence.message_id);
 if(!positive(id))return null;
 const message=readWorkflowContextMessage(id,conversationId);
 return message&&((event.event_type==='MESSAGE_RECEIVED'&&message.direction==='inbound')||(event.event_type==='MESSAGE_SENT'&&message.direction==='outbound'))?message:null;
}
function loadEvent(id){return get('SELECT * FROM workflow_events WHERE id=?',[id]);}

export function enqueueWorkflowContextEvent(input){
 if(!positive(input?.id))return null;
 const inserted=transaction(()=>{
  const event=loadEvent(Number(input.id));if(!event||event.source==='AI'||!eventTypes.has(event.event_type)||!positive(event.company_id)||!positive(event.deal_id)||!workflowCompanyActive(event.company_id))return null;
  const existing=get('SELECT * FROM workflow_context_jobs WHERE event_id=?',[event.id]);if(existing)return {job:existing,inserted:false};
  // The default is off: avoid materializing portfolio/policies for every message.
  if(!get(`SELECT 1 FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id JOIN workflow_pipeline_policies p ON p.pipeline_id=s.pipeline_id AND p.company_id=s.company_id WHERE d.id=? AND p.company_id=? AND p.enabled=1 AND json_extract(CASE WHEN json_valid(p.config) THEN p.config ELSE '{}' END,'$.context_analysis_enabled')=1`,[event.deal_id,event.company_id]))return null;
  const deal=ownedDeal(event.company_id,event.deal_id);if(!deal||deal.contact_id!==event.contact_id||deal.workflow_uuid!==event.deal_uuid||deal.workflow_version!==event.expected_version||deal.stage_id!==event.expected_stage_id)return null;
  const context=policyContext(event.company_id,deal,event);if(!context)return null;
  const conversationId=resolveConversation(event.company_id,deal,event);if(!conversationId)return null;
  const message=messageTypes.has(event.event_type)?eventMessage(event,conversationId):null;if(messageTypes.has(event.event_type)&&!message)return null;
  const result=run('INSERT OR IGNORE INTO workflow_context_jobs(company_id,event_id,deal_id,deal_uuid,conversation_id,trigger_message_id,pipeline_id,pipeline_revision,expected_version,expected_stage_id) VALUES(?,?,?,?,?,?,?,?,?,?)',[event.company_id,event.id,deal.id,deal.workflow_uuid,conversationId,message?.id||null,deal.pipeline_id,context.pipeline.revision,deal.workflow_version,deal.stage_id]);
  const job=get('SELECT * FROM workflow_context_jobs WHERE event_id=?',[event.id]);
  if(result.changes)run("UPDATE workflow_context_jobs SET status='skipped',error='superseded',updated_at=? WHERE company_id=? AND deal_uuid=? AND pipeline_revision=? AND expected_version=? AND expected_stage_id=? AND status='pending' AND id<?",[now(),job.company_id,job.deal_uuid,job.pipeline_revision,job.expected_version,job.expected_stage_id,job.id]);
  return {job,inserted:Boolean(result.changes)};
 });
 if(inserted?.inserted&&jobListener){try{jobListener(inserted.job);}catch{/* Scheduling cannot invalidate a durable business event. */}}
 return inserted?.job||null;
}

function recoverExpired(companyId=null){
 const scope=companyId===null?'':' AND company_id=?',params=companyId===null?[]:[companyId];
 run(`UPDATE workflow_context_jobs SET status=CASE WHEN attempts>=? THEN 'failed' ELSE 'pending' END,claim_token=NULL,claimed_at=NULL,available_at=CURRENT_TIMESTAMP,error='claim_expired',updated_at=CURRENT_TIMESTAMP WHERE status='processing' AND julianday(claimed_at)<=julianday('now','-${claimSeconds} seconds')${scope}`,[maxAttempts,...params]);
}
const recoverableErrors=new Set(['WORKFLOW_CONTEXT_MODEL_UNAVAILABLE','WORKFLOW_CONTEXT_MODEL_TIMEOUT','WORKFLOW_CONTEXT_MODEL_REJECTED','WORKFLOW_CONTEXT_INVALID_RESPONSE','WORKFLOW_CONTEXT_PROCESSING_FAILED','claim_expired']);
// A temporary outage must not permanently strand otherwise valid work. Retry
// at most one three-attempt cycle per five minutes, and never replay obsolete
// message, policy, ownership or business-version evidence.
export function recoverFailedWorkflowContextJobs({companyId=null,onlyId=null,limit=20}={}){
 if(companyId!==null&&!positive(companyId)||onlyId!==null&&!positive(onlyId)||!workflowContextModelStatus().available)return 0;
 const bounded=Math.max(1,Math.min(100,Number.isSafeInteger(limit)?limit:20));
 return transaction(()=>{let recovered=0;
  const errors=[...recoverableErrors],jobs=all(`SELECT * FROM workflow_context_jobs WHERE status='failed' AND error IN(${errors.map(()=>'?').join(',')}) AND julianday(updated_at)<=julianday('now','-5 minutes')${companyId===null?'':' AND company_id=?'}${onlyId===null?'':' AND id=?'} ORDER BY updated_at,id LIMIT ?`,[...errors,...(companyId===null?[]:[Number(companyId)]),...(onlyId===null?[]:[Number(onlyId)]),bounded]);
  for(const job of jobs){const state=snapshotState(job);
   if(!state.valid){run("UPDATE workflow_context_jobs SET status='skipped',error=?,updated_at=? WHERE id=? AND status='failed'",[state.reason,now(),job.id]);continue;}
   recovered+=Number(run("UPDATE workflow_context_jobs SET status='pending',attempts=0,claim_token=NULL,claimed_at=NULL,available_at=CURRENT_TIMESTAMP,error=NULL,result='{}',updated_at=? WHERE id=? AND status='failed'",[now(),job.id]).changes);
  }
  return recovered;
 });
}
export function listPendingWorkflowContextJobs({companyId=null,limit=20}={}){
 if(companyId!==null&&!positive(companyId))return [];
 const bounded=Math.max(1,Math.min(100,Number.isSafeInteger(limit)?limit:20));
 return transaction(()=>{recoverExpired(companyId);recoverFailedWorkflowContextJobs({companyId,limit:bounded});return all(`SELECT * FROM workflow_context_jobs WHERE status='pending' AND attempts<? AND julianday(available_at)<=julianday('now')${companyId===null?'':' AND company_id=?'} ORDER BY id LIMIT ?`,[maxAttempts,...(companyId===null?[]:[Number(companyId)]),bounded]);});
}

function snapshotState(job){
 if(!workflowCompanyActive(job.company_id))return {valid:false,reason:'company_inactive'};
 const event=loadEvent(job.event_id);if(!event||event.company_id!==job.company_id||event.deal_id!==job.deal_id||event.deal_uuid!==job.deal_uuid||event.expected_version!==job.expected_version||event.expected_stage_id!==job.expected_stage_id||event.source==='AI'||!eventTypes.has(event.event_type))return {valid:false,reason:'event_changed'};
 const deal=ownedDeal(job.company_id,job.deal_id);if(!deal||deal.workflow_uuid!==job.deal_uuid||deal.workflow_version!==job.expected_version||deal.stage_id!==job.expected_stage_id||deal.contact_id!==event.contact_id||deal.pipeline_id!==job.pipeline_id)return {valid:false,reason:'deal_changed'};
 if(!conversationAllowed(job.company_id,deal,job.conversation_id))return {valid:false,reason:'conversation_changed'};
 const lastUsable=latestMessageId(job.conversation_id);
 if(get(`SELECT 1 FROM messages m WHERE m.conversation_id=? AND m.id>? AND m.direction='inbound' AND m.sender_type='contact' AND m.type='audio' AND m.status!='failed' AND json_extract(${messageMetadata},'$.audio_pending')=1 LIMIT 1`,[job.conversation_id,lastUsable||0]))return {valid:false,reason:'awaiting_transcription'};
 if(messageTypes.has(event.event_type)&&(!job.trigger_message_id||eventMessage(event,job.conversation_id)?.id!==job.trigger_message_id))return {valid:false,reason:'message_changed'};
 if(job.trigger_message_id&&latestMessageId(job.conversation_id)!==job.trigger_message_id)return {valid:false,reason:'newer_message'};
 const context=policyContext(job.company_id,deal,event);if(!context||context.pipeline.revision!==job.pipeline_revision)return {valid:false,reason:'policy_changed_or_held'};
 if(get('SELECT 1 FROM workflow_context_jobs WHERE company_id=? AND deal_uuid=? AND pipeline_revision=? AND expected_version=? AND expected_stage_id=? AND id>? LIMIT 1',[job.company_id,job.deal_uuid,job.pipeline_revision,job.expected_version,job.expected_stage_id,job.id]))return {valid:false,reason:'superseded'};
 return {valid:true,reason:null,event,deal,...context};
}
export function readWorkflowContextMessage(id,conversationId){if(!positive(id)||!positive(conversationId))return null;return get(`SELECT ${messageFields} FROM messages m WHERE m.id=? AND m.conversation_id=? AND ${usableMessage}`,[Number(id),Number(conversationId)])||null;}
export function latestWorkflowContextMessageId(conversationId){if(!positive(conversationId))return null;return get(`SELECT m.id FROM messages m WHERE m.conversation_id=? AND ${usableMessage} ORDER BY m.id DESC LIMIT 1`,[Number(conversationId)])?.id||null;}
const latestMessageId=latestWorkflowContextMessageId;
export function claimWorkflowContextJob(companyId=null,onlyId=null){
 if(companyId!==null&&!positive(companyId)||onlyId!==null&&!positive(onlyId))return null;
 return transaction(()=>{
  recoverExpired(companyId);
  recoverFailedWorkflowContextJobs({companyId,onlyId});
  // Bounded traversal also retires obsolete entries without an unbounded cron run.
  const candidates=all(`SELECT * FROM workflow_context_jobs WHERE status='pending' AND attempts<? AND julianday(available_at)<=julianday('now')${companyId===null?'':' AND company_id=?'}${onlyId===null?'':' AND id=?'} ORDER BY id LIMIT 100`,[maxAttempts,...(companyId===null?[]:[Number(companyId)]),...(onlyId===null?[]:[Number(onlyId)])]);
  for(const job of candidates){
   const state=snapshotState(job);if(!state.valid){run("UPDATE workflow_context_jobs SET status='skipped',error=?,updated_at=? WHERE id=? AND status='pending'",[state.reason,now(),job.id]);continue;}
   const token=randomUUID(),claimedAt=now();if(!run("UPDATE workflow_context_jobs SET status='processing',claim_token=?,claimed_at=?,attempts=attempts+1,updated_at=? WHERE id=? AND status='pending'",[token,claimedAt,claimedAt,job.id]).changes)continue;
   const latest=latestMessageId(job.conversation_id),bound=job.trigger_message_id||latest;
   const history=bound?all(`SELECT ${messageFields} FROM messages m WHERE m.conversation_id=? AND m.id<=? AND ${usableMessage} ORDER BY m.id DESC LIMIT 20`,[job.conversation_id,bound]).reverse():[];
   return {job:{...job,status:'processing',claim_token:token,claimed_at:claimedAt,attempts:job.attempts+1,updated_at:claimedAt},event:{...state.event,evidence:asJson(state.event.evidence,{})},deal:state.deal,contact:get('SELECT * FROM contacts WHERE id=? AND company_id=?',[state.deal.contact_id,job.company_id]),pipeline:state.pipeline,stage:state.stage,rules:state.rules,history,last_message_id:latest};
  }
  return null;
 });
}

export function validateWorkflowContextSnapshot(prepared){
 const job=prepared?.job;if(!positive(job?.id)||!job.claim_token)return {valid:false,reason:'claim_missing'};
 const current=get('SELECT * FROM workflow_context_jobs WHERE id=? AND company_id=?',[job.id,job.company_id]);
 if(!current||current.status!=='processing'||current.claim_token!==job.claim_token||stamp(current.claimed_at)+claimSeconds*1000<=Date.now())return {valid:false,reason:'claim_expired'};
 const state=snapshotState(current);if(!state.valid)return {valid:false,reason:state.reason};
 if(latestMessageId(current.conversation_id)!==prepared.last_message_id)return {valid:false,reason:'newer_message'};
 return {valid:true,reason:null};
}

export function finishWorkflowContextJob(id,claimToken,{status='completed',result={},error=null,retryAfterSeconds=null}={}){
 if(!positive(id)||typeof claimToken!=='string'||!claimToken||!['pending','completed','failed','skipped'].includes(status))return false;
 return transaction(()=>{
  const job=get("SELECT * FROM workflow_context_jobs WHERE id=? AND status='processing' AND claim_token=?",[Number(id),claimToken]);if(!job||stamp(job.claimed_at)+claimSeconds*1000<=Date.now())return false;
  let finalStatus=status;if(status==='pending'&&job.attempts>=maxAttempts)finalStatus='failed';
  const seconds=retryAfterSeconds===null?Math.min(60,5*2**job.attempts):Math.max(1,Math.min(300,Number(retryAfterSeconds)||1));
  return Boolean(run("UPDATE workflow_context_jobs SET status=?,result=?,error=?,available_at=?,claim_token=NULL,claimed_at=NULL,updated_at=? WHERE id=? AND status='processing' AND claim_token=?",[finalStatus,JSON.stringify(result??{}),error===null?null:String(error).slice(0,1000),finalStatus==='pending'?new Date(Date.now()+seconds*1000).toISOString():job.available_at,now(),job.id,claimToken]).changes);
 });
}
