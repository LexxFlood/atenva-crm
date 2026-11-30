import {db,databasePath,all,get} from './db.js';
import {persistDatabaseSnapshot} from './remote-snapshot.js';
import {claimWorkflowContextJob,finishWorkflowContextJob,workflowCompanyActive} from './workflow-context-queue.js';
import {applyWorkflowContextDecision} from './pipeline-workflow.js';
import {requestWorkflowContextDecision,workflowContextModelStatus} from './workflow-context-model.js';
import {workflowPipeline} from './pipeline-workflow-policy.js';

// Public operational metadata only; this read never seeds configuration,
// claims work, reveals a model prompt or changes any tenant's queue.
export function workflowContextRuntimeStatus(companyId){
 if(!Number.isSafeInteger(companyId)||companyId<=0)throw new TypeError('A company is required for workflow context status.');
 const policies=all('SELECT pipeline_id FROM workflow_pipeline_policies WHERE company_id=? AND enabled=1',[companyId]);
 let configured=0,contextEnabled=0,contextConfigured=0;
 for(const policy of policies){const pipeline=workflowPipeline(companyId,policy.pipeline_id),stages=new Map(pipeline.stages.map(stage=>[stage.id,stage]));
  if(pipeline.config.context_analysis_enabled)contextEnabled++;
  let native=false,context=false;
  for(const rule of pipeline.rules){const from=stages.get(rule.from_stage_id),to=stages.get(rule.to_stage_id);if(!['automatic','suggest'].includes(rule.mode)||!from?.is_visible||!to?.is_visible||!from.policy.automatic_transition_enabled||!to.policy.automatic_transition_enabled)continue;
   if(rule.event_type!=='CONTEXT_MATCHED')native=true;
   else if(pipeline.config.context_analysis_enabled&&typeof rule.natural_context==='string'&&rule.natural_context.trim().length>=8&&to.local_position>from.local_position)context=true;
  }
  if(native||context)configured++;if(context)contextConfigured++;
 }
 const counts=get("SELECT SUM(status='pending') AS pending_count,SUM(status='processing') AS running_count,SUM(status='failed') AS failed_count,MAX(CASE WHEN status='completed' THEN updated_at END) AS last_completed_at,MAX(CASE WHEN status='failed' THEN updated_at END) AS last_failed_at,MAX(CASE WHEN status='completed' AND json_valid(result) AND json_extract(result,'$.status')='applied' THEN updated_at END) AS last_applied_at FROM workflow_context_jobs WHERE company_id=?",[companyId]);
 const recent=get("SELECT status FROM workflow_context_jobs WHERE company_id=? AND status IN('completed','failed') ORDER BY julianday(updated_at) DESC,id DESC LIMIT 1",[companyId]);
 const provider=workflowContextModelStatus();
 let status='idle',reason=null;
 if(!workflowCompanyActive(companyId)){status='disabled';reason='company_inactive';}
 else if(!policies.length){status='disabled';reason='not_configured';}
 else if(!configured)reason='no_rules';
 else if(contextConfigured&&!provider.available){status='unavailable';reason='provider_unavailable';}
 else if(counts.running_count>0)status='running';
 else if(counts.pending_count>0)status='pending';
 else if(recent?.status==='failed'){status='failed';reason='analysis_failed';}
 else if(counts.last_completed_at)status='completed';
 return {status,reason,enabled:policies.length>0&&workflowCompanyActive(companyId),enabled_pipelines:policies.length,context_enabled_pipelines:contextEnabled,configured_pipelines:configured,pending_count:Number(counts.pending_count||0),running_count:Number(counts.running_count||0),failed_count:Number(counts.failed_count||0),last_completed_at:counts.last_completed_at||null,last_failed_at:counts.last_failed_at||null,last_applied_at:counts.last_applied_at||null};
}

// Only the preparation and commit phases reserve the database. Model latency
// must never keep a WhatsApp delivery or another company's request waiting.
export async function processWorkflowContextJobs({companyId=null,onlyId=null,deadline=Date.now()+55_000,withDatabase=null,requestModel=requestWorkflowContextDecision,limit=3}={}){
 const phase=withDatabase||(async callback=>{const result=callback();await persistDatabaseSnapshot(databasePath,db);return result;});
 const result={processed:0,applied:0,suggested:0,failed:0,results:[]};
 const bounded=Math.max(1,Math.min(20,Number.isSafeInteger(limit)?limit:3));
 const reserve=requestModel===requestWorkflowContextDecision?21_000:1;
 while(result.processed<bounded&&Date.now()+reserve<deadline){
  const prepared=await phase(()=>claimWorkflowContextJob(companyId,onlyId));if(!prepared)break;
  let outcome;
  try{
   const decision=await requestModel(prepared);
   outcome=await phase(()=>{
    const value=applyWorkflowContextDecision(prepared,decision);
    const status=value.status==='stale'?'skipped':value.status==='invalid_evidence'?'failed':'completed';
    if(!finishWorkflowContextJob(prepared.job.id,prepared.job.claim_token,{status,result:value,error:status==='failed'?'WORKFLOW_CONTEXT_INVALID_EVIDENCE':null}))return {status:'stale',reason:'claim_expired'};
    return value;
   });
  }catch(error){
   // Never persist a provider body, conversation text or a credential in logs.
   const code=['WORKFLOW_CONTEXT_MODEL_UNAVAILABLE','WORKFLOW_CONTEXT_MODEL_TIMEOUT','WORKFLOW_CONTEXT_MODEL_REJECTED','WORKFLOW_CONTEXT_INVALID_RESPONSE'].includes(error?.code)?error.code:'WORKFLOW_CONTEXT_PROCESSING_FAILED';
   const retry=prepared.job.attempts<3;
   await phase(()=>finishWorkflowContextJob(prepared.job.id,prepared.job.claim_token,{status:retry?'pending':'failed',result:{status:retry?'retry_scheduled':'failed'},error:code}));
   outcome={status:retry?'retry_scheduled':'failed',reason:code};result.failed++;
  }
  result.processed++;
  if(outcome.status==='applied')result.applied++;
  if(outcome.status==='suggested')result.suggested++;
  if(outcome.status==='invalid_evidence')result.failed++;
  result.results.push({id:prepared.job.id,...outcome});
  if(onlyId!==null)break;
 }
 return result;
}
