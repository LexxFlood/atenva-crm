export function createTagAssignmentQueue({tags=[],save,onUpdate=()=>{},delay=120}){
 let confirmed=new Set(tags),pending=new Map(),inFlight=new Map(),running=null,timer=null,error=null,catalog=null;
 const listeners=new Set();
 const state=()=>{const selected=new Set(confirmed);for(const operations of [inFlight,pending])for(const [tag,change] of operations)change.enabled?selected.add(tag):selected.delete(tag);return {tags:[...selected],pending:Boolean(running||pending.size||inFlight.size),pendingTags:[...new Set([...inFlight.keys(),...pending.keys()])],error,catalog};};
 const emit=()=>{const value=state();onUpdate(value);for(const listener of listeners)listener(value);};
 async function flush(){
  clearTimeout(timer);timer=null;
  if(running){await running;if(pending.size)return flush();return;}
  if(!pending.size)return;
  const batch=pending;pending=new Map();inFlight=batch;error=null;catalog=null;
  running=Promise.resolve().then(()=>save([...batch].map(([tag,change])=>({tag,...change})))).then(result=>{
   confirmed=new Set(result.tags);catalog=Array.isArray(result.catalog)?result.catalog:null;
  }).catch(reason=>{error=String(reason.message||'Não foi possível salvar. Selecione a tag para tentar novamente.');}).finally(()=>{
   inFlight=new Map();running=null;emit();if(pending.size)void flush();
  });
  emit();await running;
 }
 return {
  state,flush,
  toggle(tag,enabled,{create=false}={}){
   const selected=new Set(state().tags);if(enabled&&!selected.has(tag)&&selected.size>=30){error='O contato pode ter até 30 tags.';emit();return false;}
   error=null;catalog=null;if(!inFlight.has(tag)&&confirmed.has(tag)===enabled&&!create)pending.delete(tag);else pending.set(tag,{enabled,...(create?{create:true}:{})});emit();clearTimeout(timer);if(pending.size)timer=setTimeout(()=>void flush(),delay);return true;
  },
  reset(tags){if(state().pending)return false;confirmed=new Set(tags);error=null;catalog=null;emit();return true;},
  subscribe(listener){listeners.add(listener);listener(state());return()=>listeners.delete(listener);}
 };
}
