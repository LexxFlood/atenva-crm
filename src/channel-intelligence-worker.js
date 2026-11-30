import {pendingChannelIntelligenceJobs,prepareChannelIntelligence,completeChannelIntelligence,finishChannelIntelligence,failChannelIntelligence} from './channel-intelligence.js';

export async function processChannelIntelligence({read,write,companyId=null,conversationId=null,deadline=Date.now()+65000,maxBatches=2,limit=10,authorize=null}={}){
 if(typeof read!=='function'||typeof write!=='function'||!Number.isInteger(maxBatches)||maxBatches<1||maxBatches>20||!Number.isInteger(limit)||limit<1||limit>20||!Number.isFinite(deadline)||conversationId!==null&&(!Number.isSafeInteger(Number(companyId))||!Number.isSafeInteger(Number(conversationId))))throw new TypeError('Escopo e leitura/gravação sincronizadas são necessários para atribuir canais.');
 const result={processed:0,completed:0,applied:0,failed:0,busy:0,attempted:0};
 const jobs=conversationId!==null?[{company_id:Number(companyId),conversation_id:Number(conversationId)}]:await read(()=>pendingChannelIntelligenceJobs({companyId,limit}));
 for(const job of jobs){for(let index=0;index<maxBatches&&result.attempted<limit&&Date.now()+26000<deadline;index++){
  result.attempted++;
  let prepared;try{prepared=await write(()=>{authorize?.(job.company_id,job.conversation_id);return prepareChannelIntelligence(job.company_id,job.conversation_id);});}catch(error){if([401,403,404].includes(error.statusCode)){result.failed++;break;}throw error;}
  if(prepared.done){if(prepared.status==='completed')result.completed++;break;}if(prepared.busy){result.busy++;break;}
  try{
   const generated=await completeChannelIntelligence(prepared);
   const settled=await write(()=>{authorize?.(job.company_id,job.conversation_id);return finishChannelIntelligence(prepared,generated);});result.processed++;if(settled.applied)result.applied++;if(settled.complete){result.completed++;break;}
  }catch(error){await write(()=>failChannelIntelligence(prepared,error));result.failed++;break;}
 }if(result.attempted>=limit||Date.now()+26000>=deadline)break;}
 return result;
}
