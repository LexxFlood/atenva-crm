// Group confirmed changes into a fresh read of the visible report.
export function createReportSync({isVisible,canRefresh=()=>true,refresh,onError=()=>{},setTimer=setTimeout,clearTimer=clearTimeout,delay=100,deferDelay=500,pollInterval=0}){
 let revision=0,rendered=-1,timer=null;
 const stop=()=>{if(timer!==null)clearTimer(timer);timer=null;};
 const schedule=(wait=delay)=>{
  stop();if(!isVisible())return;
  timer=setTimer(async()=>{timer=null;if(!isVisible())return;if(!canRefresh()){schedule(deferDelay);return;}try{await refresh();}catch(error){if(isVisible())onError(error);}},wait);
 };
 return {revision:()=>revision,isCurrent:value=>value===revision,isFresh:()=>rendered===revision,commit(value){if(value!==revision)return false;rendered=value;if(pollInterval>0)schedule(pollInterval);return true;},changed(){revision++;schedule();return revision;},schedule,stop,reset(){revision++;rendered=-1;stop();}};
}

// Only a company identifier crosses tabs. Each receiver reloads through its own
// authenticated API and current filters; no business data is broadcast.
export function createReportChangeChannel({getCompanyId,onChange,target=globalThis}){
 const company=()=>{const id=Number(getCompanyId());return Number.isSafeInteger(id)&&id>0?id:null;};
 let channel=null;
 const receive=value=>{const id=company();if(id&&value?.type==='crm-changed'&&value.companyId===id)onChange();};
 try{if(typeof target.BroadcastChannel==='function'){channel=new target.BroadcastChannel('atenva-report-changes');channel.onmessage=event=>receive(event.data);}}catch{}
 const storage=event=>{if(event.key!==`atenva:report-change:${company()}`||!event.newValue)return;try{receive(JSON.parse(event.newValue));}catch{}};
 target.addEventListener?.('storage',storage);
 return {publish(){const id=company();if(!id)return;const value={type:'crm-changed',companyId:id};try{if(channel){channel.postMessage(value);return;}}catch{}try{target.localStorage?.setItem(`atenva:report-change:${id}`,JSON.stringify({...value,nonce:`${Date.now()}:${Math.random()}`}));}catch{}},close(){channel?.close();target.removeEventListener?.('storage',storage);}};
}
