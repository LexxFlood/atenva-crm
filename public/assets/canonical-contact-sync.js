import {contactName} from './contact-name.js';
const own=(record,key)=>Object.hasOwn(record,key);
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;
const same=(left,right)=>positive(left)&&Number(left)===Number(right);
const fields=['name','display_name','whatsapp_profile_name','phone','email','social','address','job_title','profile_picture_url','company','organization_id','company_record','custom_fields','notes','segment','location','source','commercial_type','lifecycle','qualification','consent_status','related_businesses','related_deal_ids'];
const select=(record,keys)=>Object.fromEntries(keys.filter(key=>own(record,key)).map(key=>[key,record[key]]));

// Apply a canonical person to existing projections only. Opportunity identity,
// title, stage, owner, value and message ordering stay owned by their records.
export function applyCanonicalContactToState(state,person){
 const companyId=state?.user?.companyId;if(!state||!positive(person?.id)||person.company_id!==undefined&&companyId!==undefined&&!same(person.company_id,companyId))return {contactId:null,dealIds:[],conversationIds:[]};
 const contactId=Number(person.id),values=select(person,fields),display=contactName(person),dealIds=new Set((person.related_deal_ids||[]).filter(positive).map(Number)),conversationIds=new Set(),visited=new Set();
 const allowed=record=>record&&(!own(record,'company_id')||companyId===undefined||same(record.company_id,companyId));
 const previous=(state.contacts||[]).find(record=>allowed(record)&&same(record.id,contactId))||(state.conversations||[]).find(record=>allowed(record)&&same(record.contact_id,contactId));
 const previousOrganization=previous?.organization_id;
 function updatePerson(record){if(!allowed(record)||!same(record.id,contactId))return;Object.assign(record,values);if(own(person,'updated_at'))record.updated_at=person.updated_at;}
 function updateDeal(record){
  if(!allowed(record)||visited.has(record))return;visited.add(record);
  const primary=same(record.contact_id,contactId),oldPerson=record.person?.id?record.person:(record.people||[]).find(item=>same(item.id,record.contact_id)),oldOrganization=previous&&own(previous,'organization_id')?previousOrganization:oldPerson?.organization_id;
  if(primary){
   Object.assign(record,select(person,['whatsapp_profile_name','phone','email','social','address','job_title','profile_picture_url','custom_fields','segment','location','source','commercial_type','lifecycle','qualification','consent_status']));
   if(own(person,'name'))record.contact_name=person.name;if(display)record.contact_display_name=display;if(own(person,'notes'))record.sdr_notes=person.notes;
   const sameCompany=own(person,'organization_id')&&same(record.organization_id,person.organization_id),followsPerson=record.status==='open'&&(record.organization_id==null||oldOrganization!==undefined&&Number(record.organization_id)===Number(oldOrganization));
   if(sameCompany||followsPerson)Object.assign(record,select(person,['company','organization_id','company_record']));
  }
  let linked=false;for(const item of record.people||[])if(same(item.id,contactId)){updatePerson(item);linked=true;}if(same(record.person?.id,contactId)){updatePerson(record.person);linked=true;}
  if(primary||linked){if(positive(record.id))dealIds.add(Number(record.id));record.record_version=null;if(own(person,'updated_at'))record.contact_updated_at=person.updated_at;}
 }
 function updateConversation(record){
  if(!allowed(record))return;if(same(record.contact_id,contactId)){Object.assign(record,values);if(record.channel==='instagram'&&own(person,'name'))record.display_name=person.name;if(own(person,'updated_at'))record.contact_updated_at=person.updated_at;if(positive(record.id))conversationIds.add(Number(record.id));}
  if(record.business)updateDeal(record.business);
 }
 function updateLabel(record){
  if(!allowed(record)||!same(record.contact_id,contactId))return;if(display)record.contact_name=display;if(own(record,'contact_display_name')&&display)record.contact_display_name=display;
  for(const key of ['phone','email','company'])if(own(record,key)&&own(person,key))record[key]=person[key];
 }
 for(const record of state.contacts||[])updatePerson(record);
 for(const record of state.conversations||[])updateConversation(record);updateConversation(state.selectedConversation);
 for(const record of state.pipeline?.deals||[])updateDeal(record);updateDeal(state.selectedDeal);updateDeal(state.deal);
 for(const record of state.tasks||[])updateLabel(record);updateLabel(state.selectedTask);
 for(const record of state.dashboard?.tasks||[])updateLabel(record);for(const record of state.dashboard?.recentActivities||[])updateLabel(record);for(const record of state.dashboard?.conversations||[])updateConversation(record);
 for(const records of Object.values(state.dashboard?.metricDetails||{}))if(Array.isArray(records))for(const record of records)updateLabel(record);
 return {contactId,dealIds:[...dealIds],conversationIds:[...conversationIds]};
}
