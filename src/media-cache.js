// Process-local cache. Authorization must still run before every read.
export function createMediaCache({maxBytes=24*1024*1024,maxEntryBytes=2*1024*1024,ttl=300000,maxEntries=64,now=Date.now}={}){
 const entries=new Map();let bytes=0;
 function remove(key){const entry=entries.get(key);if(entry){bytes-=entry.buffer.length;entries.delete(key);}}
 function get(key){const entry=entries.get(key);if(!entry)return null;if(entry.until<=now()){remove(key);return null;}entries.delete(key);entries.set(key,entry);return new Response(entry.buffer,{headers:{'Content-Type':entry.mime,'Content-Length':String(entry.buffer.length)}});}
 function put(key,{buffer,mime}){if(!buffer.length||buffer.length>maxEntryBytes||buffer.length>maxBytes)return;remove(key);entries.set(key,{buffer:Buffer.from(buffer),mime,until:now()+ttl});bytes+=buffer.length;for(const [id,entry] of entries)if(entry.until<=now())remove(id);while(bytes>maxBytes||entries.size>maxEntries)remove(entries.keys().next().value);}
 return {get,put,maxEntryBytes};
}
