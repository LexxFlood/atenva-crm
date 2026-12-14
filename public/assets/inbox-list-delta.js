import {sortInboundActivity} from './inbound-order.js';

// A delta is meaningful only relative to the exact list version captured by its
// request. Scope/navigation guards remain with the caller before this merge.
export function mergeInboxListUpdate(current,currentVersion,result,requestVersion=currentVersion){
 if(requestVersion!==currentVersion)return {conversations:current,version:'',changed:false,valid:false};
 const version=typeof result.list_version==='string'?result.list_version:'';
 if(Array.isArray(result.conversations))return {conversations:sortInboundActivity([...new Map(result.conversations.map(row=>[row.id,row])).values()]),version,changed:true,valid:true};
 const delta=result.list_delta;
 if(!delta)return {conversations:current,version,changed:false,valid:true};
 if(!currentVersion||delta.base_version!==currentVersion||!version||!Array.isArray(delta.upserts)||!Array.isArray(delta.removed))return {conversations:current,version:'',changed:false,valid:false};
 const validId=value=>Number.isSafeInteger(value)&&value>0;
 if(delta.upserts.some(row=>!row||!validId(row.id))||delta.removed.some(id=>!validId(id)))return {conversations:current,version:'',changed:false,valid:false};
 const rows=new Map(current.map(row=>[row.id,row]));let changed=false;
 for(const id of delta.removed)changed=rows.delete(id)||changed;
 for(const row of delta.upserts){rows.set(row.id,row);changed=true;}
 return {conversations:changed?sortInboundActivity([...rows.values()]):current,version,changed,valid:true};
}
