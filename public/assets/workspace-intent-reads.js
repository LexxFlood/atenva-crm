// A pointer/focus read can satisfy one ensuing navigation. Ordinary refreshes
// never consult this store; writes and session changes discard every entry.
export function createWorkspaceIntentReads({clock=Date.now,maxEntries=12}={}){
 const entries=new Map();let generation=0;
 const stale=()=>Object.assign(new Error('O ambiente foi alterado.'),{staleRequest:true});
 const copy=value=>structuredClone(value);
 function current(key){const entry=entries.get(key);if(entry&&clock()<entry.expires)return entry;if(entry)entries.delete(key);}
 const deliver=entry=>entry.promise.then(value=>{if(entry.generation!==generation)throw stale();return copy(value);});
 return {
  warm(key,load,{maxAge=0}={}){
   if(maxAge<=0||maxEntries<1)return Promise.resolve(undefined);
   const existing=current(key);if(existing)return deliver(existing);
   const entry={expires:clock()+maxAge,generation};
   entry.promise=Promise.resolve().then(()=>{if(entry.generation!==generation)throw stale();return load();}).then(value=>{if(entry.generation!==generation)throw stale();return copy(value);},error=>{if(entry.generation!==generation)throw stale();throw error;});
   entries.set(key,entry);while(entries.size>maxEntries)entries.delete(entries.keys().next().value);
   entry.promise.catch(()=>{if(entries.get(key)===entry)entries.delete(key);});
   return deliver(entry);
  },
  consume(key){const entry=current(key);if(!entry)return;entries.delete(key);return deliver(entry);},
  discard(key){entries.delete(key);},
  clear(){generation++;entries.clear();}
 };
}
