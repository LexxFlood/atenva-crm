// Keep all work for one tenant in the request's existing background lifetime.
// Durable queues, rather than another unbounded timer, recover later retries.
export function createIntelligenceDispatcher({process,hasPending,registerBackgroundTask,onError=()=>{},delayMs=250,budgetMs=75_000,maxJobs=20,now=Date.now,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 if(typeof process!=='function'||typeof hasPending!=='function'||typeof registerBackgroundTask!=='function')throw new TypeError('Intelligence dispatch requires a worker, a pending-work check and a background registrar.');
 const runs=new Map(),budget=Math.max(1,Math.min(75_000,Number(budgetMs)||75_000)),maximum=Math.max(1,Math.min(20,Math.trunc(Number(maxJobs)||20))),delay=Math.max(0,Math.min(1000,Number(delayMs)||0));
 function schedule(companyId){
  if(!Number.isSafeInteger(companyId)||companyId<=0)return null;
  const prior=runs.get(companyId);if(prior){prior.dirty=true;return prior.promise;}
  const state={dirty:true,promise:null};runs.set(companyId,state);
  // Defer execution until state.promise exists, even when delayMs is zero.
  const task=Promise.resolve().then(async()=>{
   const deadline=now()+budget;let processed=0,passes=0;
   try{
    if(delay)await wait(delay);
    while(processed<maximum&&passes<maximum&&now()<deadline){
     state.dirty=false;passes++;
     const result=await process({companyId,deadline,limit:maximum-processed});
     const count=Number(result?.attempted??result?.processed);processed+=Number.isFinite(count)?Math.max(0,Math.trunc(count)):0;
     if(processed>=maximum||now()>=deadline)break;
     // Check after each pass: arrivals while inference was pending belong to
     // this same durable drain even when their notifications were coalesced.
     const pending=await hasPending(companyId);
     if(!state.dirty&&!pending)break;
     if(!count&&!state.dirty)break;
    }
    return {processed,passes};
   }catch(error){try{onError(error,companyId);}catch{/* Logging cannot strand the tenant's dispatcher. */}return {processed,passes,failed:true};}
   finally{if(runs.get(companyId)===state)runs.delete(companyId);}
  });
  state.promise=task;
  try{registerBackgroundTask(()=>task);}catch(error){try{onError(error,companyId);}catch{/* The durable queue remains recoverable. */}}
  return task;
 }
 return {schedule,isRunning:companyId=>runs.has(companyId)};
}
