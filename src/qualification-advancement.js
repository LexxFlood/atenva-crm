import {createHash} from 'node:crypto';
import {all,asJson,get,now,run,transaction} from './db.js';
import {registerBeforeSnapshot} from './persistence-hooks.js';
import {qualificationAdvancementCandidate,qualificationAdvancementCandidates,registerQualificationObserver} from './qualification.js';

const prefix='qualification-advance:',runtimePrefix='qualification-evaluation:';
let handler=null,flushing=false;
const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('base64url');
const companyId=value=>{const id=Number(value);if(!Number.isSafeInteger(id)||id<1)throw Object.assign(new Error('Organização inválida.'),{statusCode:400});return id;};
const activeCompany=id=>get("SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))",[id]);
const jobKey=candidate=>`${prefix}${candidate.company_id}:${candidate.deal_uuid}`;
const save=(key,value)=>run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key,JSON.stringify(value),now()]);
const policyVersion=candidate=>{const policy=get('SELECT revision,enabled FROM workflow_pipeline_policies WHERE company_id=? AND pipeline_id=?',[candidate.company_id,candidate.pipeline_id]);return `${policy?.revision||0}:${policy?.enabled||0}`;};

export function registerQualificationAdvancementHandler(next){handler=typeof next==='function'?next:null;}

function evaluated({company_id,contacts,config}){
 if(!contacts.length||!activeCompany(company_id))return;
 const stamp=now();save(runtimePrefix+company_id,{last_evaluated_at:stamp,auto_move_enabled:Boolean(config.auto_move)});
 const candidates=qualificationAdvancementCandidates(company_id,contacts,config),currentKeys=new Set(candidates.map(jobKey)),ids=contacts.map(contact=>contact.id);
 // A removed required field, a closed deal or disabling auto_move also retires
 // an older job. Its former eligibility must not linger in the status panel.
 for(let offset=0;offset<ids.length;offset+=256){const batch=ids.slice(offset,offset+256);for(const row of all(`SELECT key,value FROM settings WHERE key LIKE ? AND json_valid(value) AND json_extract(value,'$.candidate.contact_id') IN(${batch.map(()=>'?').join(',')}) AND json_extract(value,'$.status') IN('pending','blocked','failed','suggested')`,[`${prefix}${company_id}:%`,...batch]))if(!currentKeys.has(row.key)){const job=asJson(row.value,{});save(row.key,{...job,status:'stale',reason_code:'qualification_stale',reason:'Os critérios atuais já não autorizam este avanço.',processed_at:stamp});}}
 for(const candidate of candidates){
  const key=jobKey(candidate),previous=asJson(get('SELECT value FROM settings WHERE key=?',[key])?.value,null),candidate_hash=fingerprint(candidate),policy_version=policyVersion(candidate);
  if(previous?.candidate_hash===candidate_hash&&previous.policy_version===policy_version&&!['stale','failed'].includes(previous.status))continue;
  save(key,{candidate,candidate_hash,policy_version,status:'pending',queued_at:stamp,last_completed_at:previous?.last_completed_at||null,last_failed_at:previous?.last_failed_at||null});
 }
}
registerQualificationObserver(evaluated);

// Jobs are local transactional snapshot data. Only a canonical mutation enqueues
// them; reading fit or runtime status cannot move a deal or claim successful work.
export function flushQualificationAdvancement({companyId:scope=null,limit=100}={}){
 if(flushing)return {processed:0};
 const company=scope==null?null:companyId(scope),budget=Math.max(1,Math.min(500,Number(limit)||100)),totals={processed:0,completed:0,suggested:0,blocked:0,stale:0,failed:0,pending:0};
 if(!handler)return {...totals,unavailable:true};
 if(company!==null&&!activeCompany(company))return {...totals,unavailable:true};
 flushing=true;
 try{
  const scopePrefix=company==null?prefix:`${prefix}${company}:`,json="CASE WHEN json_valid(s.value) THEN s.value ELSE '{}' END";
  // Pending work must not sit behind thousands of unchanged blocked records.
  // Reconsider a blocked request only when its workflow policy actually changes.
  const rows=all(`SELECT s.key,s.value FROM settings s JOIN company_profiles cp ON cp.id=json_extract(${json},'$.candidate.company_id') LEFT JOIN workflow_pipeline_policies p ON p.company_id=cp.id AND p.pipeline_id=json_extract(${json},'$.candidate.pipeline_id') WHERE s.key>=? AND s.key<? AND cp.deleted_at IS NULL AND(cp.status='active' OR(cp.status='trial' AND(cp.trial_ends_at IS NULL OR julianday(cp.trial_ends_at)>julianday('now')))) AND(json_extract(${json},'$.status')='pending' OR(json_extract(${json},'$.status')='blocked' AND(json_extract(${json},'$.policy_version') IS NOT(COALESCE(p.revision,0)||':'||COALESCE(p.enabled,0)) OR julianday(json_extract(${json},'$.next_retry_at'))<=julianday('now')))) ORDER BY CASE json_extract(${json},'$.status') WHEN 'pending' THEN 0 ELSE 1 END,s.updated_at,s.key LIMIT ?`,[scopePrefix,scopePrefix+'\uffff',budget]);
  for(const row of rows){if(totals.processed>=budget)break;const job=asJson(row.value,null);if(!job?.candidate)continue;
   if(!activeCompany(job.candidate.company_id))continue;
   const currentPolicy=policyVersion(job.candidate),retryDue=job.next_retry_at&&Date.parse(job.next_retry_at)<=Date.now();if(job.status==='blocked'&&job.policy_version===currentPolicy&&!retryDue)continue;
   transaction(()=>{
    const fresh=qualificationAdvancementCandidate(job.candidate.company_id,job.candidate.contact_id,job.candidate.deal_id);
    if(!fresh||fingerprint(fresh)!==job.candidate_hash){save(row.key,{...job,status:'stale',reason:'Os critérios, os dados ou a versão do negócio mudaram. Uma nova avaliação é necessária.',processed_at:now()});totals.stale++;totals.processed++;return;}
    save(row.key,{...job,status:'running',policy_version:currentPolicy,started_at:now()});
    let result;
    try{result=transaction(()=>{const outcome=handler(fresh);if(!outcome||typeof outcome.then==='function'||!['completed','suggested','blocked','stale','failed','pending'].includes(outcome.status))throw Error('Não foi possível confirmar o avanço de qualificação.');return outcome;});}
    catch(error){result={status:'failed',reason_code:'failed',reason:error.statusCode&&error.statusCode<500?error.message:'Não foi possível executar o avanço de qualificação. Tente recalcular os contatos.'};}
    const stamp=now(),queued=asJson(get('SELECT value FROM settings WHERE key=?',[row.key])?.value,null),following=queued?.candidate_hash!==job.candidate_hash&&queued?.status==='pending';
    const hold=result.status==='blocked'&&result.reason_code==='qualification_paused'?get("SELECT hold_until FROM workflow_deal_controls WHERE company_id=? AND deal_id=? AND hold_policy='timed'",[fresh.company_id,fresh.deal_id]):null;
    const finished={...job,...result,next_retry_at:hold?.hold_until||null,policy_version:currentPolicy,processed_at:stamp,last_completed_at:result.status==='completed'?stamp:job.last_completed_at,last_failed_at:result.status==='failed'?stamp:job.last_failed_at};
    save(row.key,following?{...queued,last_completed_at:finished.last_completed_at,last_failed_at:finished.last_failed_at}:finished);if(following)rows.push({key:row.key,value:JSON.stringify(queued)});totals[result.status]++;totals.processed++;
   });
  }
 }finally{flushing=false;}
 return totals;
}

export function qualificationRuntimeStatus(value){
 const company=companyId(value),config=get('SELECT auto_move FROM company_qualification_config WHERE company_id=?',[company]),evaluation=asJson(get('SELECT value FROM settings WHERE key=?',[runtimePrefix+company])?.value,{});
 const jobs=all(`SELECT value FROM settings WHERE key LIKE ? AND json_valid(value)`,[`${prefix}${company}:%`]).map(row=>asJson(row.value,{})),enabled=Boolean(config?.auto_move),counts={pending_count:0,running_count:0,failed_count:0,blocked_count:0,suggested_count:0};
 for(const job of jobs)if(Object.hasOwn(counts,job.status+'_count'))counts[job.status+'_count']++;
 const newest=(field)=>jobs.map(job=>job[field]).filter(Boolean).sort().at(-1)||null,last=jobs.filter(job=>job.processed_at).sort((a,b)=>String(b.processed_at).localeCompare(String(a.processed_at)))[0];
 const active=Boolean(activeCompany(company)),status=!active?'unavailable':enabled&&counts.failed_count?'failed':enabled&&counts.running_count?'running':enabled&&counts.pending_count?(handler?'pending':'unavailable'):evaluation.last_evaluated_at?'completed':'idle';
 return {status,...counts,auto_move_enabled:enabled,next_retry_at:jobs.filter(job=>job.status==='blocked').map(job=>job.next_retry_at).filter(Boolean).sort()[0]||null,last_evaluated_at:evaluation.last_evaluated_at||null,last_completed_at:newest('last_completed_at')||evaluation.last_evaluated_at||null,last_failed_at:newest('last_failed_at'),reason:!active?'company_inactive':!enabled?'auto_move_disabled':!handler&&counts.pending_count?'executor_unavailable':last&&['blocked','failed','stale'].includes(last.status)?last.reason_code||(last.status==='failed'?'failed':last.status==='stale'?'qualification_stale':'qualification_policy_blocked'):null};
}

registerBeforeSnapshot(()=>flushQualificationAdvancement({limit:100}));
