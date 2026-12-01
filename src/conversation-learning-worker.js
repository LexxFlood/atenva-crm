import {get,run,now} from './db.js';
import {privateCompanyAllowed} from './private-company.js';
import {claimConversationLearningBatch,completeConversationLearningBatch,applyConversationLearningBatch,failConversationLearningBatch,pendingConversationLearningJobIds} from './conversation-learning.js';
import {resolveAgentChannel} from './agent-channel-scope.js';

const denied=()=>Object.assign(new Error('Seu acesso não permite analisar as conversas desta empresa.'),{statusCode:403});
export function requireConversationLearningAccess(context){
 const id=Number(context?.user?.id),companyId=Number(context?.user?.companyId);
 const user=get('SELECT * FROM users WHERE id=? AND is_active=1',[id]);
 const company=get("SELECT * FROM company_profiles WHERE id=? AND deleted_at IS NULL AND (status='active' OR(status='trial' AND(trial_ends_at IS NULL OR datetime(trial_ends_at)>datetime('now'))))",[companyId]);
 const membership=user&&company&&get('SELECT role FROM user_company_memberships WHERE user_id=? AND company_id=? AND is_active=1',[id,companyId]);
 if(!user||!company||!privateCompanyAllowed(companyId,user)||!user.is_master&&!['owner','admin','manager'].includes(membership?.role))throw denied();
 return {companyId,userId:user.id};
}
function backgroundAllowed(companyId,jobId){
 const job=get('SELECT created_by,phone_number_id FROM conversation_learning_jobs WHERE id=? AND company_id=?',[jobId,companyId]);
 if(!job)return false;
 try{requireConversationLearningAccess({user:{id:job.created_by,companyId}});if(job.phone_number_id!=='__legacy_instagram__')resolveAgentChannel(companyId,job.phone_number_id||undefined);return true;}catch{return false;}
}
export async function processConversationLearningJobs({read,write,companyId=null,phoneNumberId,jobId=null,authorize=null,deadline=Date.now()+60000,maxBatches=2}={}){
 if(typeof read!=='function'||typeof write!=='function')throw new TypeError('O executor precisa de leitura e gravação sincronizadas.');
 const result={processed:0,completed:0,failed:0,busy:false,job:null};
 const jobs=jobId?[{id:Number(jobId),company_id:Number(companyId),phone_number_id:phoneNumberId}]:await read(()=>pendingConversationLearningJobIds({companyId,phoneNumberId,limit:5}));
 for(const job of jobs){
  const selectedPhone=job.phone_number_id==='__legacy_instagram__'||job.phone_number_id===null?null:job.phone_number_id||undefined;
  for(let index=0;index<maxBatches&&Date.now()+30000<deadline;index++){
   const settled=await read(()=>{
    if(authorize)authorize(job.company_id,job.id,selectedPhone);
    const state=get('SELECT status,claimed_at FROM conversation_learning_jobs WHERE company_id=? AND id=?',[job.company_id,job.id]);
    if(!state)throw Object.assign(new Error('Aprendizado não encontrado.'),{statusCode:404});
    return state.status==='completed'||state.status==='processing'&&Date.parse(state.claimed_at)>Date.now()-90000?claimConversationLearningBatch(job.company_id,job.id,selectedPhone):null;
   });
   if(settled){result.job=settled.status;if(settled.done)result.completed++;if(settled.busy)result.busy=true;break;}
   const prepared=await write(()=>{
    if(authorize)authorize(job.company_id,job.id,selectedPhone);
    else if(!backgroundAllowed(job.company_id,job.id)){
     run("UPDATE conversation_learning_jobs SET status='failed',error='O acesso que iniciou a análise não está mais disponível. Um administrador da empresa pode retomar o aprendizado.',claim_token=NULL,claimed_at=NULL,updated_at=? WHERE id=? AND company_id=? AND status!='completed'",[now(),job.id,job.company_id]);
     return {blocked:true};
    }
    return claimConversationLearningBatch(job.company_id,job.id,selectedPhone);
   });
   if(prepared.blocked){result.failed++;break;}
   if(prepared.done){result.job=prepared.status;result.completed++;break;}
   if(prepared.busy){result.busy=true;result.job=prepared.status;break;}
   try{
    // Provider calls never hold the database writer or its remote lease.
    const generated=await completeConversationLearningBatch(prepared);
    result.job=await write(()=>{
     if(authorize)authorize(job.company_id,job.id,selectedPhone);
     else if(!backgroundAllowed(job.company_id,job.id))throw denied();
     return applyConversationLearningBatch(job.company_id,job.id,prepared,generated,selectedPhone);
    });
    result.processed++;
    if(result.job.status==='completed'){result.completed++;break;}
   }catch(error){
    result.job=await write(()=>failConversationLearningBatch(job.company_id,job.id,prepared.job.claim_token));result.failed++;
    if(error?.statusCode===401||error?.statusCode===403)throw error;
    break;
   }
  }
  if(Date.now()+30000>=deadline)break;
 }
 return result;
}
