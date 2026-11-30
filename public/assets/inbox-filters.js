const searches=new WeakMap(),normalize=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR'),digits=value=>String(value??'').replace(/\D/g,'');
function searchable(item){
 // Object keys are scoped to their loaded inbox and disappear with it. Compare
 // the actual fields, including nested edits, before reusing normalized text.
 const fields=[item.name,item.company,item.last_message,item.lead_source?.name,item.phone,item.whatsapp_id,item.whatsapp_profile_name,(item.tags||[]).join(' ')],prior=searches.get(item);
 if(prior&&fields.every((value,index)=>value===prior.fields[index]))return prior;
 const next={fields,text:normalize(fields.map(value=>value||'').join(' ')),phones:[digits(item.phone),digits(item.whatsapp_id)]};searches.set(item,next);return next;
}
export function filterInboxConversations(items,{query='',unread=false,tag='',tags=[],folder='inbox',origin=''}={}){
 const needle=normalize(query).trim(),phoneNeedle=/^\+?[\d\s().-]+$/.test(String(query).trim())?digits(query):'',[kind,id]=String(tag).split(':'),selectedTag=kind==='tag'?String(tag).slice(4):'';
 return items.filter(item=>{
  const p=item.inbox_preferences||{},hidden=Boolean(p.deleted_before&&(Number(item.last_message_id)||0)<=Math.max(0,p.deleted_before));
  if(!(folder==='hidden'?hidden:!hidden&&(folder==='archived'?p.archived:folder==='favorites'?p.favorite:!p.archived)))return false;
  if(origin&&(origin==='none'?item.lead_source_id:String(item.lead_source_id)!==String(origin)))return false;
  if(unread&&!(Number(item.unread_count)>0))return false;
  const itemTags=item.tags||[];if(tags.length&&!tags.some(value=>itemTags.includes(value)))return false;
  if(tag){if(kind==='tag'){if(!itemTags.includes(selectedTag))return false;}else if(!['stage','pipeline'].includes(kind)||(Array.isArray(item.funnel_positions)?item.funnel_positions:[item]).every(position=>String(position[kind+'_id'])!==id))return false;}
  if(!needle)return true;
  const search=searchable(item);return Boolean(phoneNeedle&&search.phones.some(phone=>phone.includes(phoneNeedle)))||search.text.includes(needle);
 });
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
