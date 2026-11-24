import {db,databasePath} from './db.js';
import {persistDatabaseSnapshot} from './remote-snapshot.js';
import {claimWorkflowContextJob,finishWorkflowContextJob} from './workflow-context-queue.js';
import {applyWorkflowContextDecision} from './pipeline-workflow.js';
import {requestWorkflowContextDecision} from './workflow-context-model.js';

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
    const status=value.status==='stale'?'skipped':'completed';
    if(!finishWorkflowContextJob(prepared.job.id,prepared.job.claim_token,{status,result:value}))return {status:'stale',reason:'claim_expired'};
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
  result.results.push({id:prepared.job.id,...outcome});
  if(onlyId!==null)break;
 }
 return result;
}
