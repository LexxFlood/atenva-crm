import {all,get,run,transaction,now} from './db.js';
import {setDealLeadFields,validateDealLeadFields} from './lead-sources.js';
import {bindWorkflowDeal,workflowDeal} from './pipeline-workflow.js';
import {requirePermission} from './role-permissions.js';
import {classifyContact,contactType} from './contact-classification.js';
import {contactTypes} from '../public/assets/contact-type-policy.js';
import {withInboxFunnelPositions} from './inbox-funnel.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
// One batched lookup for the inbox. Never choose the latest of several deals.
export function attachConversationBusinesses(companyId,conversations){
 if(!conversations.length)return conversations;
 const contacts=[...new Set(conversations.map(c=>c.contact_id))],limited=contacts.length<=500;
 const deals=all(`SELECT d.id,d.contact_id,d.title,d.status,d.lead_source_id,d.lead_temperature,d.workflow_uuid,d.owner_id,d.currency,d.value_cents,d.score,s.pipeline_id,COALESCE(ps.display_name,s.display_name,s.name) AS stage_name,p.name AS pipeline_name FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id WHERE ct.company_id=? AND d.admission_status='approved' ${limited?`AND ct.id IN(${contacts.map(()=>'?').join(',')})`:''}`,[companyId,...(limited?contacts:[])]);
 const byContact=new Map(),byId=new Map(deals.map(d=>[d.id,d]));for(const d of deals){if(!byContact.has(d.contact_id))byContact.set(d.contact_id,[]);byContact.get(d.contact_id).push(d);}
 const bindings=new Map(all('SELECT conversation_id,deal_id FROM workflow_conversation_deals WHERE company_id=? AND is_primary=1',[companyId]).map(b=>[b.conversation_id,b.deal_id]));
 const sources=new Map(all('SELECT id,name,color,icon,is_active FROM company_lead_sources WHERE company_id=?',[companyId]).map(s=>[s.id,s]));
 return conversations.map(c=>{const choices=byContact.get(c.contact_id)||[],open=choices.filter(d=>d.status==='open'),bound=byId.get(bindings.get(c.id)),business=bound?.contact_id===c.contact_id?bound:open.length===1?open[0]:choices.length===1?choices[0]:null;return {...c,business_deal_id:business?.id||null,business_deal_uuid:business?.workflow_uuid||null,business_count:choices.length,business,lead_source_id:business?.lead_source_id||null,lead_temperature:business?.lead_temperature||null,lead_source:sources.get(business?.lead_source_id)||null};});
}
function conversationContact(companyId,conversationId){
 const row=get('SELECT c.id,c.contact_id,ct.name,ct.commercial_type,ct.lifecycle,ct.qualification FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);
 if(!row)throw fail('Conversa não encontrada.',404);return row;
}
function conversationBusinessFields(companyId,conversationId){
 const row=conversationContact(companyId,conversationId);row.commercial_type=contactType(row);
 return attachConversationBusinesses(companyId,withInboxFunnelPositions(companyId,[row]))[0];
}
export function conversationBusinessContext(companyId,conversationId){
 const row=conversationBusinessFields(companyId,conversationId);
 const deals=all(`SELECT d.id,d.title,d.status,d.workflow_uuid,d.workflow_version,d.lead_source_id,d.lead_temperature,
 COALESCE(ps.display_name,s.display_name,s.name) AS stage_name,p.name AS pipeline_name,p.kind AS pipeline_kind
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id
 JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id
 WHERE d.contact_id=? AND ct.company_id=? ORDER BY d.id DESC`,[row.contact_id,companyId]);
 return {selected_deal_id:row.business_deal_id,deals,contact:{id:row.contact_id,name:row.name,commercial_type:row.commercial_type,lifecycle:row.lifecycle,qualification:row.qualification}};
}
const positiveId=(value,label)=>{if(!['number','string'].includes(typeof value)||!/^\d+$/.test(String(value))||!Number.isSafeInteger(Number(value))||Number(value)<1)throw fail(`${label} inválido.`);return Number(value);};
export function updateConversationBusiness(context,conversationId,input){return transaction(()=>{
 const companyId=context.user.companyId;requirePermission(context,'deals.edit');
 if(!input||typeof input!=='object'||Array.isArray(input))throw fail('Informe os dados que deseja atualizar.');
 const conversation=conversationContact(companyId,conversationId),hasType=input.commercial_type!==undefined,hasFields=input.lead_source_id!==undefined||input.lead_temperature!==undefined,hasDeal=input.deal_id!==undefined&&input.deal_id!==null;
 if(hasType&&!contactTypes.some(([type])=>type===input.commercial_type))throw fail('Selecione um tipo de contato válido.');
 if(input.expected_contact_type!==undefined){if(!contactTypes.some(([type])=>type===input.expected_contact_type))throw fail('Tipo de contato anterior inválido.');if(input.expected_contact_type!==contactType(conversation))throw fail('O tipo de contato mudou. Reabra os dados antes de salvar.',409);}
 if(!hasDeal&&(hasFields||!hasType))throw fail('Escolha um negócio para atualizar a origem e a intenção.');
 let deal=null,fields=null;
 if(hasDeal){
  deal=workflowDeal(companyId,positiveId(input.deal_id,'Negócio'));if(deal.contact_id!==conversation.contact_id)throw fail('Escolha um negócio deste contato.');
  if(input.expected_deal_uuid!==deal.workflow_uuid)throw fail('O negócio mudou. Reabra os dados antes de salvar.',409);
  if(!get('SELECT 1 FROM approved_deals WHERE id=? AND contact_id=?',[deal.id,conversation.contact_id]))throw fail('Este negócio foi retirado do funil. Reabra os dados do contato.',409);
  const source=input.lead_source_id;
  fields={...(source!==undefined?{lead_source_id:source===null||source===''?null:positiveId(source,'Origem')}:{}) ,...(input.lead_temperature!==undefined?{lead_temperature:input.lead_temperature}:{})};
  validateDealLeadFields(companyId,fields,{existingSourceId:deal.lead_source_id});
 }else if(hasType&&input.commercial_type==='customer'&&contactType(conversation)!=='customer'&&conversationBusinessContext(companyId,conversationId).deals.length>1)throw fail('Selecione o negócio de origem antes de classificar como cliente.',409);
 if(deal){
  const current=attachConversationBusinesses(companyId,[conversation])[0];
  if(current.business_deal_id!==deal.id){requirePermission(context,'conversations.edit');bindWorkflowDeal(companyId,conversationId,deal.id,context.user.id);}
  if(hasFields){setDealLeadFields(companyId,deal.id,{...fields,attribution_actor_id:context.user.id});run('UPDATE deals SET updated_at=? WHERE id=?',[now(),deal.id]);}
 }
 if(hasType&&input.commercial_type!==contactType(conversation))classifyContact(companyId,context.user.id,conversation.contact_id,input.commercial_type,{sourceDealId:deal?.id||null});
 return conversationBusinessFields(companyId,conversationId);
});}
