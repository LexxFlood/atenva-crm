// Decoded images stay in memory only, with a shared pixel budget across chats.
export function createChatImageCache({ttl=120000,maxPixels=12000000,maxEntries=64,clock=Date.now}={}){
 const entries=new Map();let pixels=0;
 function remove(key){const entry=entries.get(key);if(entry){pixels-=entry.pixels;entries.delete(key);}}
 function prune(){for(const [key,entry] of entries)if(entry.until<=clock())remove(key);}
 function get(key){prune();const entry=entries.get(key);if(!entry)return;entries.delete(key);entries.set(key,entry);return entry.image;}
 function put(key,image){
  const size=image.naturalWidth*image.naturalHeight;
  if(!image.complete||!Number.isFinite(size)||size<=0||size>maxPixels)return;
  prune();remove(key);entries.set(key,{image,pixels:size,until:clock()+ttl});pixels+=size;
  while(pixels>maxPixels||entries.size>maxEntries)remove(entries.keys().next().value);
 }
 return {get,put,clear(){entries.clear();pixels=0;}};
}
