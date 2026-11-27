export function createReadCache({ttl=30000,maxEntries=100,clock=Date.now}={}){
 const entries=new Map(),pending=new Map();
 function get(key){const item=entries.get(key);if(!item)return;if(clock()>=item.expires){entries.delete(key);return;}entries.delete(key);entries.set(key,item);return item.value;}
 function put(key,value){entries.delete(key);entries.set(key,{value,expires:clock()+ttl});while(entries.size>maxEntries)entries.delete(entries.keys().next().value);return value;}
 function clear(key){if(key===undefined){entries.clear();pending.clear();}else{entries.delete(key);pending.delete(key);}}
 function invalidatePrefix(prefix){for(const key of new Set([...entries.keys(),...pending.keys()]))if(key.startsWith(prefix))clear(key);}
 function load(key,loader,{force=false,joinPending=false}={}){
  if(!force){const value=get(key);if(value!==undefined)return Promise.resolve(value);}
  if((!force||joinPending)&&pending.has(key))return pending.get(key).promise;
  const record={};record.promise=Promise.resolve().then(loader).then(value=>{if(pending.get(key)===record)put(key,value);return value;}).finally(()=>{if(pending.get(key)===record)pending.delete(key);});pending.set(key,record);return record.promise;
 }
 return {get,put,load,clear,invalidatePrefix};
}

