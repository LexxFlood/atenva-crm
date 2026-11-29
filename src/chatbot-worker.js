import {claimChatbotJob,validateChatbotJob,finishChatbotJob,nextChatbotJobDue} from './chatbots.js';
import {prepareWhatsAppTextDelivery,prepareWhatsAppListDelivery} from './whatsapp.js';

const running=new Map();
const positive=value=>Number.isSafeInteger(value)&&value>0;
const rejected=()=>Object.assign(new Error('A etapa do chatbot não está mais disponível.'),{code:'CHATBOT_JOB_STALE'});
function providerFor(prepared){
 if(!positive(prepared?.company_id)||!positive(prepared?.conversation_id)||!positive(prepared?.contact_id)||typeof prepared.to!=='string'||!/^\d{10,15}$/.test(prepared.to))throw rejected();
 if(typeof prepared.phone_number_id!=='string'||!/^\d{1,32}$/.test(prepared.phone_number_id))throw Object.assign(new Error('O número de origem do chatbot não foi confirmado.'),{code:'CHATBOT_ORIGIN_REQUIRED'});
 if(typeof prepared.text!=='string'||!prepared.text.trim()||prepared.text.length>(prepared.kind==='options'?1024:4096))throw Object.assign(new Error('O texto do chatbot está fora do limite permitido.'),{code:'CHATBOT_INVALID_TEXT'});
 const options={conversationId:prepared.conversation_id,phoneNumberId:prepared.phone_number_id};
 if(prepared.kind==='text')return prepareWhatsAppTextDelivery(prepared.to,prepared.text,prepared.company_id,options);
 if(prepared.kind==='options')return prepareWhatsAppListDelivery(prepared.to,{text:prepared.text,options:prepared.options,button:prepared.button||'Ver opções'},prepared.company_id,options);
 throw rejected();
}
function errorDetails(error,{beforeSend=false}={}){
 // Provider messages can contain customer identifiers or credentials. Persist
 // only a bounded machine code and a fixed explanation for reconciliation.
 const code=typeof error?.code==='string'&&/^[A-Z0-9_]{1,100}$/.test(error.code)?error.code:beforeSend?'CHATBOT_SEND_BLOCKED':'DELIVERY_UNKNOWN';
 return {code,message:beforeSend?'O envio foi interrompido antes de chamar o WhatsApp.':'O resultado do envio não foi confirmado. Confira o histórico antes de retomar o chatbot.'};
}
function uncertain(error){
 const status=Number(error?.upstreamStatus);
 return error?.code==='DELIVERY_UNKNOWN'||!Number.isInteger(status)||status<400||status>=500||status===408;
}
function deliveryDetails(value,prepared){
 if(typeof value?.id!=='string'||!value.id||value.id.length>500)throw Object.assign(new Error('O WhatsApp não confirmou o identificador da mensagem.'),{code:'DELIVERY_UNKNOWN'});
 return {id:value.id,status:['queued','sent','delivered','read'].includes(value.status)?value.status:'sent',simulated:value.simulated===true,provider:'whatsapp',...(prepared.phone_number_id?{phone_number_id:prepared.phone_number_id}:{})};
}

async function execute({read,write,companyId,conversationId,deadline,maxSteps}){
 const result={processed:0,sent:0,failed:0,skipped:0,unknown:0,next_due_at:null,handoffs:[]},handoffKeys=new Set();
 const includeHandoffs=values=>{
  for(const item of Array.isArray(values)?values:[]){
   if(!positive(item?.company_id)||!positive(item?.conversation_id)||!positive(item?.message_id)||companyId!==null&&item.company_id!==companyId||conversationId!==null&&item.conversation_id!==conversationId)continue;
   const key=`${item.company_id}:${item.conversation_id}:${item.message_id}`;
   if(!handoffKeys.has(key)){handoffKeys.add(key);result.handoffs.push({company_id:item.company_id,conversation_id:item.conversation_id,message_id:item.message_id});}
  }
 };
 for(let index=0;index<maxSteps&&Date.now()+20000<deadline;index++){
  // A claim is not permission to send until the caller has durably persisted
  // it. A failed/ambiguous claim commit therefore never calls the provider.
  const prepared=await write(()=>claimChatbotJob({companyId,conversationId}));
  if(!prepared)break;
  result.processed++;
  if(prepared.kind==='state'){includeHandoffs(prepared.handoffs);continue;}
  let send;
  try{
   send=await read(()=>{
    if(!validateChatbotJob(prepared))return null;
    return providerFor(prepared);
   });
  }catch(error){
   await write(()=>finishChatbotJob(prepared,{status:'failed',error:errorDetails(error,{beforeSend:true})}));
   result.failed++;continue;
  }
  if(!send){await write(()=>finishChatbotJob(prepared,{status:'skipped',error:{code:'CHATBOT_JOB_STALE',message:'A conversa ou o chatbot mudou antes do envio.'}}));result.skipped++;continue;}
  let delivery;
  try{
   // No network call, timer sleep, or provider retry holds SQLite or its lease.
   delivery=deliveryDetails(await send(),prepared);
  }catch(error){
   const status=uncertain(error)?'unknown':'failed';
   await write(()=>finishChatbotJob(prepared,{status,error:errorDetails(error)}));
   result[status]++;continue;
  }
  try{
   const finished=await write(()=>finishChatbotJob(prepared,{status:'sent',delivery}));
   if(finished?.applied){result.sent++;includeHandoffs(finished.handoffs);}
   else result.skipped++;
  }catch(error){
   // The provider may already have accepted the message. Never replay it after
   // an uncertain snapshot commit. The core's CAS retains an already committed
   // success, or records a reconciliation hold against this same claim.
   result.unknown++;
   try{await write(()=>finishChatbotJob(prepared,{status:'unknown',delivery,error:{code:'CHATBOT_PERSISTENCE_PENDING',message:'O WhatsApp aceitou a mensagem, mas o registro requer conferência antes de retomar o chatbot.'}}));}catch{}
   break;
  }
 }
 result.next_due_at=await read(()=>nextChatbotJobDue({companyId,conversationId}));
 return result;
}

export function processChatbotJobs({read,write,companyId=null,conversationId=null,deadline=Date.now()+75000,maxSteps=20}={}){
 if(typeof read!=='function'||typeof write!=='function')throw new TypeError('O chatbot precisa de leitura e gravação sincronizadas.');
 if(companyId!==null&&!positive(companyId)||conversationId!==null&&!positive(conversationId)||!Number.isFinite(deadline)||!Number.isSafeInteger(maxSteps)||maxSteps<1||maxSteps>100)throw new TypeError('Escopo ou limite do executor de chatbots inválido.');
 const key=`${companyId??'*'}:${conversationId??'*'}`;
 if(running.has(key))return running.get(key);
 const operation=execute({read,write,companyId,conversationId,deadline,maxSteps});
 running.set(key,operation);
 operation.finally(()=>{if(running.get(key)===operation)running.delete(key);}).catch(()=>{});
 return operation;
}
