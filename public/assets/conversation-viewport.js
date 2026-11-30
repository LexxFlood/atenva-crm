const nearBottom=scroll=>scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<100;
const clamp=(scroll,top)=>Math.max(0,Math.min(top,Math.max(0,scroll.scrollHeight-scroll.clientHeight)));

export function captureConversationPosition(scroll){
 if(!scroll)return null;
 const top=scroll.getBoundingClientRect().top,nodes=scroll.querySelectorAll('[data-message-id]');
 let left=0,right=nodes.length;
 while(left<right){const middle=(left+right)>>1;if(nodes[middle].getBoundingClientRect().bottom<=top)left=middle+1;else right=middle;}
 const anchor=nodes[left];
 return {top:scroll.scrollTop,atBottom:nearBottom(scroll),anchorId:anchor?.dataset.messageId||null,offset:anchor?anchor.getBoundingClientRect().top-top:0};
}
export function restoreConversationPosition(scroll,position){
 if(!position||position.atBottom){scroll.scrollTop=scroll.scrollHeight;return;}
 const anchor=position.anchorId?[...scroll.querySelectorAll('[data-message-id]')].find(node=>node.dataset.messageId===position.anchorId):null;
 scroll.scrollTop=anchor?clamp(scroll,scroll.scrollTop+anchor.getBoundingClientRect().top-scroll.getBoundingClientRect().top-position.offset):clamp(scroll,position.top);
}
export function createConversationViewportMemory({limit=32}={}){
 const entries=new Map();
 return {get(key){return entries.get(key);},set(key,value){if(!key||!value)return;entries.delete(key);entries.set(key,value);while(entries.size>limit)entries.delete(entries.keys().next().value);},clear(){entries.clear();}};
}

// Positions contain no message text. One controller belongs to one scoped chat.
export function bindConversationViewport({scroll,key,memory,isCurrent,hasOlder=()=>false,loadOlder=async()=>{},schedule=callback=>requestAnimationFrame(callback),cancel=handle=>cancelAnimationFrame(handle)}){
 const document=scroll.ownerDocument,controller=new AbortController(),signal=controller.signal;
 let disposed=false,frame=null,loading=false,automaticPages=0,pending=0,position=memory.get(key)||null;
 const current=()=>!disposed&&scroll.isConnected&&isCurrent();
 const button=document.createElement('button');button.type='button';button.className='conversation-jump-latest';button.hidden=true;button.setAttribute('aria-label','Ir para as mensagens mais recentes');button.setAttribute('aria-live','polite');scroll.parentElement.append(button);
 const save=()=>{position=captureConversationPosition(scroll);memory.set(key,position);};
 const paint=()=>{if(!current())return;const bottom=nearBottom(scroll);if(bottom)pending=0;button.hidden=bottom;button.textContent=pending?`${pending} nova${pending===1?' mensagem':'s mensagens'} ↓`:'Ir para o fim ↓';const composer=scroll.parentElement.querySelector('.chat-composer');button.style.bottom=`${(composer?.offsetHeight||80)+14}px`;};
 const refresh=()=>{if(!current())return;save();paint();};
 const queue=()=>{if(frame!==null)return;frame=schedule(()=>{frame=null;refresh();});};
 const jump=()=>{if(!current())return;pending=0;scroll.scrollTop=scroll.scrollHeight;save();paint();};
 const onScroll=()=>{
  queue();
  // A user scroll loads one page at a time, at most three automatically per visit.
  // The existing button remains available for older history and retries.
  if(scroll.scrollTop>100||loading||automaticPages>=3||!current()||!hasOlder())return;
  loading=true;automaticPages++;
  Promise.resolve().then(()=>current()?loadOlder():null).catch(()=>{}).finally(()=>{loading=false;if(current())refresh();});
 };
 const preserve=()=>{if(!current())return;restoreConversationPosition(scroll,position);paint();};
 scroll.addEventListener('scroll',onScroll,{passive:true,signal});
 scroll.addEventListener('load',preserve,{capture:true,signal});
 scroll.addEventListener('loadedmetadata',preserve,{capture:true,signal});
 button.addEventListener('click',jump,{signal});
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(preserve):null;
 observer?.observe(scroll);const composer=scroll.parentElement.querySelector('.chat-composer');if(composer)observer?.observe(composer);
 restoreConversationPosition(scroll,position);save();paint();
 return {capture:save,refresh,jump,notify(count=1,{atBottom=position?.atBottom??true}={}){if(!current())return;if(atBottom)scroll.scrollTop=scroll.scrollHeight;else pending+=count;save();paint();},restore(snapshot){if(!current())return;restoreConversationPosition(scroll,snapshot);save();paint();},destroy(){if(disposed)return;if(scroll.isConnected)save();disposed=true;controller.abort();observer?.disconnect();if(frame!==null)cancel(frame);button.remove();}};
}
