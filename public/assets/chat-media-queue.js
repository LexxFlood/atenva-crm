// Keep speculative media from occupying every slot needed by visible messages.
export function createChatMediaQueue({load,priority,isCurrent,maxConcurrent=4}){
 const waiting=[],active=new Set();let scheduled=false,stopped=false;
 function drain(){
  if(scheduled||stopped)return;
  scheduled=true;
  queueMicrotask(()=>{
   scheduled=false;
   if(stopped||!isCurrent())return;
   waiting.sort((a,b)=>priority(a)-priority(b));
   while(active.size<maxConcurrent&&waiting.length){
    const next=waiting[0];
    if(priority(next)>0&&[...active].some(node=>priority(node)>0))break;
    waiting.shift();active.add(next);
    Promise.resolve().then(()=>{if(!stopped&&isCurrent())return load(next);}).catch(()=>{}).finally(()=>{active.delete(next);drain();});
   }
  });
 }
 return {enqueue(node){if(!waiting.includes(node)&&!active.has(node))waiting.push(node);drain();},drain,stop(){stopped=true;waiting.length=0;}};
}
