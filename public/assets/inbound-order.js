import {dateFromUtc} from '../date-utils.js';
export function inboundSortTime(item){
 if(item.inbound_sort_ms!==null&&item.inbound_sort_ms!==undefined&&Number.isFinite(Number(item.inbound_sort_ms)))return Number(item.inbound_sort_ms);
 const value=item.last_inbound_at||item.created_at,time=value?dateFromUtc(value).getTime():0;return Number.isFinite(time)?time:0;
}
export function compareInboundActivity(a,b){return inboundSortTime(b)-inboundSortTime(a)||(Number(b.last_inbound_id)||0)-(Number(a.last_inbound_id)||0)||(Number(b.id)||0)-(Number(a.id)||0)||(Number(b.deleted_archive_id)||0)-(Number(a.deleted_archive_id)||0);}
export function sortInboundActivity(items){return [...items].sort(compareInboundActivity);}
export function createScopedWrites(){const pending=new Map();return {pending:scope=>pending.get(scope)||0,start(scope){pending.set(scope,(pending.get(scope)||0)+1);let done=false;return ()=>{if(done)return;done=true;const count=(pending.get(scope)||0)-1;if(count>0)pending.set(scope,count);else pending.delete(scope);};}};}
export function mergeInboundOrder(items,order,hydrated=[]){
 const known=new Map(items.map(item=>[Number(item.id),item]));for(const item of hydrated)known.set(Number(item.id),{...known.get(Number(item.id)),...item});
 return sortInboundActivity(order.flatMap(row=>{const item=known.get(Number(row.id));return item?[{...item,...row}]:[];}));
}
// Reposition existing nodes instead of rebuilding cards, preserving their listeners.
export function placeOrderedNodes(parent,items,{nodes,attribute,create,tail=null}){
 const wanted=new Set(items.map(item=>String(item.id)));let cursor=[...parent.children].find(node=>node.hasAttribute(attribute))||tail;
 for(const item of items){const id=String(item.id);let node=nodes.get(id);if(!node){node=create(item);nodes.set(id,node);}if(node!==cursor)parent.insertBefore(node,cursor);cursor=node.nextElementSibling||tail;}
 for(const node of [...parent.children])if(node.hasAttribute(attribute)&&!wanted.has(node.getAttribute(attribute)))node.remove();
}
