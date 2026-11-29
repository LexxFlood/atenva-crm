import {prepareConversationSummary,completeConversationSummary,finishConversationSummary,conversationSummary,buildConversationSummary} from './conversation-summary.js';

export async function processConversationSummary({read,write,companyId,conversationId,authorize=()=>{},deadline=Date.now()+65000,maxBatches=2,force=true}={}){
 if(typeof read!=='function'||typeof write!=='function'||!Number.isSafeInteger(companyId)||companyId<1||!Number.isSafeInteger(conversationId)||conversationId<1||!Number.isInteger(maxBatches)||maxBatches<1||maxBatches>10||!Number.isFinite(deadline))throw new TypeError('Escopo e leitura/gravação sincronizadas são necessários para resumir a conversa.');
 let result;
 for(let batch=0;batch<maxBatches;batch++){
  const prepared=await read(()=>{authorize();return prepareConversationSummary(companyId,conversationId,{force:force&&batch===0});});
  if(prepared.done)return prepared.result;
  if(prepared.method==='model'&&Date.now()+26000>=deadline){if(!result)throw Object.assign(Error('O tempo disponível terminou antes de iniciar o resumo. Tente novamente.'),{code:'SUMMARY_BUDGET_EXHAUSTED',statusCode:503});break;}
  let generated;
  try{generated=await completeConversationSummary(prepared);}
  catch(error){if(!['SUMMARY_MODEL_UNAVAILABLE','SUMMARY_MODEL_INVALID'].includes(error.code))throw error;generated={...buildConversationSummary({conversation:prepared.snapshot.conversation,messages:prepared.snapshot.messages,deal:prepared.snapshot.deal,tasks:prepared.snapshot.tasks,at:prepared.snapshot.at}),summary_method:'local',summary_fallback_reason:error.code};}
  result=await write(()=>{authorize();return finishConversationSummary(prepared,generated);});
  if(result.summary_progress.complete||generated.summary_fallback_reason)return result;
 }
 return result||read(()=>{authorize();return conversationSummary(companyId,conversationId);});
}
