import {createHash,randomUUID} from 'node:crypto';
import {all,get,run,transaction,asJson,now} from './db.js';
import {summaryIntelligence} from './platform-intelligence.js';
import {platformIntelligenceModel} from './platform-intelligence-model.js';
import {prepareConversationSummary,completeConversationSummary,finishConversationSummary} from './conversation-summary.js';

const PREFIX='conversation-summary-job:v1:',LEASE=90000;
const key=(company,conversation)=>`${PREFIX}${company}:${conversation}`;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const object=value=>{const result=asJson(value,{});return result&&typeof result==='object'&&!Array.isArray(result)?result:{};};
const eligible="type NOT IN('reaction','edit','revoke','status') AND ((direction='inbound' AND sender_type='contact' AND status NOT IN('queued','failed')) OR(direction='outbound' AND sender_type IN('human','ai','system') AND status IN('sent','delivered','read')))";
const companyActive=id=>get("SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))",[id]);
const seedDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let listener=null;
export function setConversationSummaryJobListener(fn){listener=typeof fn==='function'?fn:null;}
function notify(job){try{listener?.({companyId:job.company_id,conversationId:job.conversation_id});}catch{}}
function readJob(company,conversation){const job=object(get('SELECT value FROM settings WHERE key=?',[key(company,conversation)])?.value);return job.version===1&&job.company_id===company&&job.conversation_id===conversation?job:null;}
function saveJob(job){run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key(job.company_id,job.conversation_id),JSON.stringify(job),now()]);return job;}
function scope(companyId,conversationId){
 if(!positive(companyId)||!positive(conversationId)||!companyActive(Number(companyId)))return null;
 companyId=Number(companyId);conversationId=Number(conversationId);const config=summaryIntelligence(companyId);if(!config.enabled)return null;
 const conversation=get('SELECT c.id,c.contact_id,c.created_at,c.assigned_to,c.status,c.mode,c.next_action,ct.created_at AS contact_created_at,ct.name,ct.commercial_type FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);if(!conversation)return null;
 const latest=get(`SELECT id,direction,sender_type,type,content,created_at FROM messages WHERE conversation_id=? AND ${eligible} ORDER BY id DESC LIMIT 1`,[conversationId]);
 const counts=get(`SELECT COUNT(*) AS count,COALESCE(SUM(length(content)),0) AS characters FROM messages WHERE conversation_id=? AND ${eligible}`,[conversationId]);
 return {companyId,conversationId,conversation,config,latest,queue_key:hash([companyId,conversation,config,platformIntelligenceModel().version,latest,counts])};
}
function initial(value,prior,priority='live'){return {version:1,company_id:value.companyId,conversation_id:value.conversationId,contact_id:value.conversation.contact_id,queue_key:value.queue_key,priority:priority==='history'?0:1,status:value.latest?'queued':'completed',skip_reason:value.latest?null:'no_history',revision:(prior?.revision||0)+1,attempts:0,claim_token:null,claimed_at:null,next_attempt_at:null,created_at:prior?.created_at||now(),updated_at:now(),last_completed_at:prior?.last_completed_at||null,last_failed_at:prior?.last_failed_at||null};}

export function queueConversationSummary(companyId,conversationId,{force=false,priority='live'}={}){return transaction(()=>{
 const value=scope(companyId,conversationId);if(!value)return null;const prior=readJob(value.companyId,value.conversationId);
 if(prior?.queue_key===value.queue_key&&prior.status!=='disabled'){
  // Promote a historical job in place when its conversation becomes active.
  // Never invalidate an existing claim/checkpoint merely to change its place
  // in the queue; the evidence fingerprint still protects a concurrent edit.
  if(priority!=='history'&&Number(prior.priority||0)<1){prior.priority=1;prior.updated_at=now();saveJob(prior);if(prior.status==='queued')notify(prior);if(['queued','processing'].includes(prior.status))return prior;}
  if(!force)return prior;
 }
 const job=saveJob(initial(value,prior,priority));if(job.status==='queued')notify(job);return job;
});}
export function cancelConversationSummaryJobs(companyId){
 if(!positive(companyId))return 0;
 return run("UPDATE settings SET value=json_set(value,'$.status','disabled','$.claim_token',NULL,'$.claimed_at',NULL),updated_at=? WHERE key LIKE ? AND json_valid(value) AND json_extract(value,'$.status') IN('queued','processing','failed')",[now(),`${PREFIX}${Number(companyId)}:%`]).changes;
}
export function seedCompanyConversationSummaries(companyId,{limit=100}={}){return transaction(()=>{
 companyId=Number(companyId);if(!positive(companyId)||!companyActive(companyId)||!summaryIntelligence(companyId).enabled)return {queued:0,examined:0,complete:true,disabled:true};
 limit=Number.isInteger(limit)?Math.max(1,Math.min(500,limit)):100;const seedKey=`conversation-summary-seed:v1:${companyId}`,saved=object(get('SELECT value FROM settings WHERE key=?',[seedKey])?.value),day=seedDay(),configHash=hash([summaryIntelligence(companyId),platformIntelligenceModel().version,day]),cursor=saved.config_hash===configHash?Number(saved.cursor)||0:0;
 // Even a completed scan checks for newer conversations. Existing companies
 // without a settings row use the same enabled defaults as new companies.
 const rows=all('SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=? AND c.id>? ORDER BY c.id LIMIT ?',[companyId,cursor,limit]);let queued=0;
 // Daily scans verify current tasks/deal context through prepare's full
 // fingerprint. A fresh synthesis is reused without a provider request, while
 // queued/processing checkpoints and claims are left intact.
 for(const row of rows)if(queueConversationSummary(companyId,row.id,{priority:'history',force:readJob(companyId,row.id)?.status==='completed'})?.status==='queued')queued++;
 const result={config_hash:configHash,day,cursor:rows.at(-1)?.id||cursor,complete:rows.length<limit,updated_at:now()};
 if(rows.length||saved.config_hash!==configHash)run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[seedKey,JSON.stringify(result),now()]);
 return {queued,examined:rows.length,complete:result.complete,cursor:result.cursor};
});}
export function seedPendingConversationSummaries({limit=100,companyId=null}={}){
 limit=Number.isInteger(limit)?Math.max(1,Math.min(500,limit)):100;if(companyId!==null&&!positive(companyId))return {queued:0,companies:[],complete:true};
 const ids=companyId===null?all("SELECT id FROM company_profiles WHERE deleted_at IS NULL AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now')))) ORDER BY id").map(row=>row.id):[Number(companyId)];let examined=0,queued=0;const companies=[];
 for(const id of ids){if(!summaryIntelligence(id).enabled)continue;const result=seedCompanyConversationSummaries(id,{limit:Math.max(1,limit-examined)});examined+=result.examined;queued+=result.queued;companies.push({company_id:id,...result});if(examined>=limit)break;}
 return {queued,companies,complete:companies.every(item=>item.complete)};
}
export function pendingConversationSummaryJobs({companyId=null,limit=10}={}){
 if(companyId!==null&&!positive(companyId))return [];
 limit=Math.max(1,Math.min(100,Number(limit)||10));
 return all("SELECT value FROM settings WHERE key LIKE ? AND json_valid(value) AND json_extract(value,'$.version')=1 AND(json_extract(value,'$.status')='queued' OR(json_extract(value,'$.status')='failed' AND COALESCE(json_extract(value,'$.next_attempt_at'),'')<=?) OR(json_extract(value,'$.status')='processing' AND COALESCE(json_extract(value,'$.claimed_at'),'')<?)) ORDER BY COALESCE(json_extract(value,'$.priority'),0) DESC,updated_at,key LIMIT ?",[companyId===null?`${PREFIX}%`:`${PREFIX}${Number(companyId)}:%`,now(),new Date(Date.now()-LEASE).toISOString(),limit]).map(row=>object(row.value)).map(job=>({company_id:job.company_id,conversation_id:job.conversation_id}));
}
function claim(companyId,conversationId){return transaction(()=>{
 let job=readJob(companyId,conversationId);const value=scope(companyId,conversationId);
 if(!value){if(job)saveJob({...job,status:'disabled',claim_token:null,claimed_at:null,updated_at:now()});return {done:true,status:'disabled'};}
 if(!job||job.queue_key!==value.queue_key||job.status==='disabled')job=saveJob(initial(value,job,job?.priority===0?'history':'live'));
 if(job.status==='completed')return {done:true,status:job.status};
 if(job.status==='processing'&&Date.parse(job.claimed_at)>Date.now()-LEASE)return {busy:true};
 if(job.status==='failed'&&Date.parse(job.next_attempt_at)>Date.now())return {done:true,status:'retry_pending'};
 const prepared=prepareConversationSummary(companyId,conversationId,{force:false});
 if(prepared.done){saveJob({...job,status:'completed',claim_token:null,claimed_at:null,last_completed_at:now(),updated_at:now(),reason:null});return {done:true,status:'completed'};}
 job=saveJob({...job,status:'processing',claim_token:randomUUID(),claimed_at:now(),attempts:Math.min(10000,job.attempts+1),updated_at:now()});return {job,prepared};
});}
function settle(claimed,result,error=null){return transaction(()=>{
 const {job,prepared}=claimed,current=readJob(job.company_id,job.conversation_id);
 if(current?.claim_token!==job.claim_token||current.revision!==job.revision)return {superseded:true};
 const value=scope(job.company_id,job.conversation_id);
 if(!value){saveJob({...current,status:'disabled',claim_token:null,claimed_at:null,updated_at:now()});return {disabled:true};}
 if(value.queue_key!==job.queue_key||error&&['SUMMARY_EVIDENCE_CHANGED','SUMMARY_REFRESH_SUPERSEDED'].includes(error.code)){
  const refreshed=saveJob(initial(value,current,current.priority===0?'history':'live'));notify(refreshed);return {requeued:true};
 }
 if(error){const reason=['SUMMARY_MODEL_UNAVAILABLE','SUMMARY_MODEL_INVALID'].includes(error.code)?error.code:'SUMMARY_PROCESSING_FAILED';
  // Store only a safe failure code, never provider bodies, prompts or tokens.
  if(['SUMMARY_MODEL_UNAVAILABLE','SUMMARY_MODEL_INVALID'].includes(reason))finishConversationSummary(prepared,{summary_method:'local',summary_fallback_reason:reason});
  const retryMs=Math.min(300000,30000*Math.pow(4,Math.max(0,Math.min(3,current.attempts-1))));
  saveJob({...current,status:'failed',reason,claim_token:null,claimed_at:null,last_failed_at:now(),next_attempt_at:new Date(Date.now()+retryMs).toISOString(),updated_at:now()});return {failed:true};
 }
 const saved=finishConversationSummary(prepared,result),complete=saved.summary_progress.complete;
 const updated=saveJob({...current,status:complete?'completed':'queued',attempts:0,claim_token:null,claimed_at:null,next_attempt_at:null,reason:null,last_completed_at:complete?now():current.last_completed_at,updated_at:now()});
 if(!complete)notify(updated);
 return {complete,result:saved,job:updated};
});}

export async function processPendingConversationSummaries({read,write,companyId=null,deadline=Date.now()+65000,maxBatches=2,limit=10,authorize=null}={}){
 if(typeof read!=='function'||typeof write!=='function'||companyId!==null&&!positive(companyId)||!Number.isInteger(maxBatches)||maxBatches<1||maxBatches>20||!Number.isInteger(limit)||limit<1||limit>20||!Number.isFinite(deadline))throw new TypeError('Escopo e leitura/gravação sincronizadas são necessários para resumir conversas.');
 const stats={processed:0,completed:0,failed:0,busy:0,requeued:0};const jobs=await read(()=>pendingConversationSummaryJobs({companyId,limit}));
 for(const job of jobs){for(let batch=0;batch<maxBatches&&stats.processed<limit&&Date.now()+26000<deadline;batch++){
  const claimed=await write(()=>{authorize?.(job.company_id,job.conversation_id);return claim(job.company_id,job.conversation_id);});
  if(claimed.done){if(claimed.status==='completed')stats.completed++;break;}if(claimed.busy){stats.busy++;break;}
  let generated,error;try{generated=await completeConversationSummary(claimed.prepared);}catch(failure){error=failure;}
  let settled;try{settled=await write(()=>{authorize?.(job.company_id,job.conversation_id);return settle(claimed,generated,error);});}catch(failure){if(['SUMMARY_EVIDENCE_CHANGED','SUMMARY_REFRESH_SUPERSEDED','INTELLIGENCE_DISABLED'].includes(failure.code)){settled=await write(()=>settle(claimed,null,failure));}else throw failure;}
  stats.processed++;if(settled.failed){stats.failed++;break;}if(settled.complete){stats.completed++;break;}if(settled.requeued){stats.requeued++;break;}if(settled.superseded||settled.disabled)break;
 }if(stats.processed>=limit||Date.now()+26000>=deadline)break;}
 return stats;
}
export function conversationSummaryRuntime(companyId){
 companyId=Number(companyId);const config=summaryIntelligence(companyId),model=platformIntelligenceModel();
 const counts=get("SELECT SUM(CASE WHEN json_extract(value,'$.status')='queued' THEN 1 ELSE 0 END) AS pending_count,SUM(CASE WHEN json_extract(value,'$.status')='processing' THEN 1 ELSE 0 END) AS running_count,SUM(CASE WHEN json_extract(value,'$.status')='failed' THEN 1 ELSE 0 END) AS failed_count,MAX(json_extract(value,'$.last_completed_at')) AS last_completed_at,MAX(json_extract(value,'$.last_failed_at')) AS last_failed_at FROM settings WHERE key LIKE ? AND json_valid(value)",[`${PREFIX}${companyId}:%`]);
 const pending_count=Number(counts.pending_count)||0,running_count=Number(counts.running_count)||0,failed_count=Number(counts.failed_count)||0,status=!config.enabled?'disabled':!model.available?'unavailable':running_count?'running':pending_count?'pending':failed_count?'failed':counts.last_completed_at?'completed':'idle';
 return {status,pending_count,running_count,failed_count,last_completed_at:counts.last_completed_at||null,last_failed_at:counts.last_failed_at||null,...(status==='unavailable'?{reason:'SUMMARY_MODEL_UNAVAILABLE'}:status==='failed'?{reason:'SUMMARY_PROCESSING_FAILED'}:{})};
}
