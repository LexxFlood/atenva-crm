// Reuse mounted chat nodes only for an identical, authorized conversation
// snapshot. Detached nodes are bounded independently from the data cache.
export function createConversationViewCache({limit=4,maxMessages=600}={}){
 const entries=new Map();
 return {put(key,signature,node,{messageCount=0,currentSignature=signature}={}){if(!node||currentSignature!==signature||messageCount>maxMessages||node.querySelector?.('[data-chat-media],[data-transcribe]'))return;entries.delete(key);entries.set(key,{signature,node});node.remove();while(entries.size>limit)entries.delete(entries.keys().next().value);},take(key,signature){const entry=entries.get(key);if(!entry)return null;entries.delete(key);return entry.signature===signature?entry.node:null;},clear(){entries.clear();}};
}
