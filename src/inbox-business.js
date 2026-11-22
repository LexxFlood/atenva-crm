import {all,get,run,transaction,now} from './db.js';
import {setDealLeadFields} from './lead-sources.js';
import {bindWorkflowDeal,workflowDeal} from './pipeline-workflow.js';
import {requirePermission} from './role-permissions.js';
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
export function updateConversationBusiness(context,conversationId,input){return transaction(()=>{
 const companyId=context.user.companyId;requirePermission(context,'deals.edit');
 const conversation=get('SELECT c.id,c.contact_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);if(!conversation)throw fail('Conversa não encontrada.',404);
 const deal=workflowDeal(companyId,Number(input.deal_id));if(deal.contact_id!==conversation.contact_id)throw fail('Escolha um negócio deste contato.');
 if(input.expected_deal_uuid!==deal.workflow_uuid)throw fail('O negócio mudou. Reabra os dados antes de salvar.',409);
 const binding=get('SELECT deal_id FROM workflow_conversation_deals WHERE conversation_id=? AND company_id=? AND is_primary=1',[conversationId,companyId]);if(binding?.deal_id!==deal.id){requirePermission(context,'conversations.edit');bindWorkflowDeal(companyId,conversationId,deal.id,context.user.id);}
 setDealLeadFields(companyId,deal.id,{lead_source_id:input.lead_source_id,lead_temperature:input.lead_temperature,attribution_actor_id:context.user.id});run('UPDATE deals SET updated_at=? WHERE id=?',[now(),deal.id]);
 return attachConversationBusinesses(companyId,[conversation])[0];
});}
