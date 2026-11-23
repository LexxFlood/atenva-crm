import {createHash} from 'node:crypto';

// Snapshots contain only identifiers and fingerprints. Every request still reads
// the current tenant data; an unavailable baseline always returns the full list.
export function createInboxListDelta({clock=Date.now,ttlMs=120_000,maxSnapshots=64,maxPerScope=4,maxRows=30_000,maxListRows=10_000}={}){
 const snapshots=new Map();let retainedRows=0;
 const drop=key=>{const entry=snapshots.get(key);if(entry){retainedRows-=entry.rows.size;snapshots.delete(key);}};
 const prune=time=>{for(const [key,entry]of snapshots)if(time-entry.createdAt>=ttlMs)drop(key);};
 const scopeFor=context=>{
  const user=context?.user||{},permissions=user.permissions&&typeof user.permissions==='object'?Object.entries(user.permissions).sort(([a],[b])=>a.localeCompare(b)):null;
  return createHash('sha256').update(JSON.stringify([user.companyId,user.id,context?.sessionId??context?.csrfToken??null,user.role,user.companyRole,Boolean(user.isMaster),Boolean(user.isGeneralAdmin),permissions])).digest('hex');
 };
 return (conversations,context,{enabled=false,previousVersion='',bootstrap=false}={})=>{
  const time=clock();prune(time);
  const hash=createHash('sha256'),serializedRows=enabled&&conversations.length<=maxListRows?[]:null;
  let fullBytes=2;hash.update('[');
  for(let index=0;index<conversations.length;index++){
   const item=conversations[index],serialized=JSON.stringify(item);
   if(index){hash.update(',');fullBytes++;}hash.update(serialized);fullBytes+=Buffer.byteLength(serialized);
   if(serializedRows)serializedRows.push(serialized);
  }
  hash.update(']');const version=hash.digest('hex'),scope=enabled?scopeFor(context):'',baseline=enabled&&previousVersion?snapshots.get(`${scope}:${previousVersion}`):null;
  // The live full-list digest proves an existing same-scope fingerprint map is
  // still exact. Avoid hashing every unchanged row again on normal heartbeats.
  const rows=serializedRows?(snapshots.get(`${scope}:${version}`)?.rows||new Map(conversations.map((item,index)=>[item.id,createHash('sha256').update(serializedRows[index]).digest('hex')]))):null;
  const response={conversations:!bootstrap&&previousVersion===version&&(!enabled||baseline)?null:conversations,list_version:version};
  if(enabled&&!bootstrap&&response.conversations&&baseline&&rows){
   const delta={base_version:previousVersion,upserts:conversations.filter(item=>baseline.rows.get(item.id)!==rows.get(item.id)),removed:[...baseline.rows.keys()].filter(id=>!rows.has(id))};
   // Full replacement is also cheaper when most rows changed at once.
   if(Buffer.byteLength(JSON.stringify(delta))+32<fullBytes)Object.assign(response,{conversations:null,list_delta:delta});
  }
  if(rows&&rows.size===conversations.length&&rows.size<=maxRows){
   const key=`${scope}:${version}`;drop(key);
   const scopedKeys=[...snapshots].filter(([,entry])=>entry.scope===scope).map(([oldKey])=>oldKey);
   while(scopedKeys.length>=maxPerScope&&scopedKeys.length)drop(scopedKeys.shift());
   while(snapshots.size&&(snapshots.size>=maxSnapshots||retainedRows+rows.size>maxRows))drop(snapshots.keys().next().value);
   if(maxSnapshots>0&&maxPerScope>0){snapshots.set(key,{scope,rows,createdAt:time});retainedRows+=rows.size;}
  }
  return response;
 };
}

export const inboxListDelta=createInboxListDelta();
