export function filterInboxConversations(items,{query='',unread=false,tag='',tags=[],folder='inbox',origin=''}={}){
 items=items.filter(item=>{const p=item.inbox_preferences||{},hidden=Boolean(p.deleted_before&&(Number(item.last_message_id)||0)<=Math.max(0,p.deleted_before));return folder==='hidden'?hidden:!hidden&&(folder==='archived'?p.archived:folder==='favorites'?p.favorite:!p.archived);});
 const needle=String(query).toLocaleLowerCase('pt-BR'),[kind,id]=String(tag).split(':');
 return items.filter(item=>`${item.name||''} ${item.company||''} ${item.last_message||''} ${item.lead_source?.name||''} ${(item.tags||[]).join(' ')}`.toLocaleLowerCase('pt-BR').includes(needle)&&(!origin||(origin==='none'?!item.lead_source_id:String(item.lead_source_id)===String(origin)))&&(!unread||Number(item.unread_count)>0)&&(!tags.length||tags.some(tag=>(item.tags||[]).includes(tag)))&&(!tag||(kind==='tag'&&(item.tags||[]).includes(String(tag).slice(4)))||(kind==='stage'&&(Array.isArray(item.funnel_positions)?item.funnel_positions:[item]).some(position=>String(position.stage_id)===id))||(kind==='pipeline'&&(Array.isArray(item.funnel_positions)?item.funnel_positions:[item]).some(position=>String(position.pipeline_id)===id))));
}
export function inboxFunnelGroups(conversations,stages=[]){
 const groups=new Map();
 for(const item of stages.map(s=>({pipeline_id:s.pipeline_id,pipeline_name:s.pipeline_name,stage_id:s.id,stage_name:s.name}))){
  if(item.pipeline_id==null||item.stage_id==null)continue;
  const key=String(item.pipeline_id);if(!groups.has(key))groups.set(key,{id:key,name:item.pipeline_name||'Funil',stages:[]});
  const group=groups.get(key);if(!group.stages.some(s=>s.id===String(item.stage_id)))group.stages.push({id:String(item.stage_id),name:item.stage_name||'Etapa'});
 }
 return [...groups.values()];
}
