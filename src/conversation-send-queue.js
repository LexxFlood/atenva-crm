export function createConversationSendQueue({ withSynchronizedDatabase, reloadDatabaseFromSnapshot, authenticateConversationSend }) {
 const queues = new Map();
 return async function withConversationSend(request,conversationId,prepare,callback,onTiming=()=>{}){
  const slot=await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot,onTiming},()=>{
   const auth=authenticateConversationSend(request),key=`${auth.user.companyId}:${conversationId}`,previous=queues.get(key);
   const input=previous?null:prepare(auth);
   const completion=Promise.withResolvers(),preparation=Promise.withResolvers(),history=Promise.withResolvers();
   const slot={auth,key,previous,input,completion,preparation,history,next:null};
   if(previous)previous.next=slot;
   queues.set(key,slot);
   return slot;
  });
  let ticketComplete=false, historyQueued=false;
  const clearFinishedSlot=()=>{
   if(ticketComplete&&historyQueued&&queues.get(slot.key)===slot)queues.delete(slot.key);
  };
  const completeTicket=()=>{
   ticketComplete=true;
   slot.completion.resolve();
   clearFinishedSlot();
  };
  const completeHistory=()=>{
   historyQueued=true;
   slot.history.resolve();
   clearFinishedSlot();
  };
  const handOffToNextSender=async()=>{
   completeTicket();
   // Let an already queued sender revalidate its session and conversation
   // before this send's snapshot write occupies the local database queue.
   const next=slot.next;
   slot.next=null;
   if(next)await next.preparation.promise;
  };
  const writeHistory=async write=>{
   const previous=slot.previous;
   slot.previous=null;
   if(previous)await previous.history.promise;
   try{return write();}finally{completeHistory();}
  };
  try{
   if(slot.previous){
    await slot.previous.completion.promise;
    const prepared=withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot,onTiming},()=>{
     const auth=authenticateConversationSend(request,slot.auth);
     return prepare(auth);
    });
    slot.preparation.resolve();
    slot.input=await prepared;
   }
   return await callback(slot.input,slot.auth,{completeTicket,handOffToNextSender,writeHistory});
  }finally{
   slot.preparation.resolve();
   completeHistory();
   completeTicket();
  }
 };
}
