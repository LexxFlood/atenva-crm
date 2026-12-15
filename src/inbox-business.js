import {decorateDealScores} from './lead-scoring.js';
import {db,all,get,run,transaction,now} from './db.js';
import {setDealLeadFields,validateDealLeadFields} from './lead-sources.js';
import {bindWorkflowDeal,workflowDeal,workflowEtag,checkWorkflowVersion,workflowIdempotent,moveWorkflowDeal} from './pipeline-workflow.js';
import {workflowStage} from './pipeline-workflow-policy.js';
import {defaultWorkflowStage} from '../public/assets/pipeline-workflow-policy.js';
import {runStageAutomations} from './pipeline-automation.js';
import {requirePermission} from './role-permissions.js';
import {classifyContact,contactType} from './contact-classification.js';
import {canonicalContactType} from '../public/assets/contact-type-policy.js';
import {validContactType} from './contact-types.js';
import {uniqueBusinessChoices} from '../public/assets/business-choices.js';
import {withInboxFunnelPositions} from './inbox-funnel.js';
import {preferredDealTitle} from './deal-title.js';
import {contactNameSql} from './contact-details.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
// Historical assignment is shown only when the owner belongs to this company;
// visiting another active workspace never changes the assigned person's name.
const ownerJoin='LEFT JOIN users owner ON owner.id=d.owner_id AND EXISTS(SELECT 1 FROM user_company_memberships membership WHERE membership.user_id=owner.id AND membership.company_id=ct.company_id)';
const editableBusinessSql="d.status='open' AND d.admission_status='approved' AND p.archived_at IS NULL AND COALESCE(ps.is_visible,1)=1";
// One batched lookup for the inbox. Never choose the latest of several deals.
export function attachConversationBusinesses(companyId,conversations){
 if(!conversations.length)return conversations;
 const contacts=JSON.stringify([...new Set(conversations.map(c=>c.contact_id))]);
 const deals=uniqueBusinessChoices(decorateDealScores(companyId,all(`SELECT d.id,d.contact_id,d.title,d.status,d.lead_source_id,d.lead_temperature,d.workflow_uuid,d.workflow_version,d.updated_at,d.owner_id,owner.name AS owner_name,owner.avatar AS owner_avatar,d.currency,d.value_cents,d.score,d.stage_id,s.pipeline_id,COALESCE(ps.display_name,s.display_name,s.name) AS stage_name,p.name AS pipeline_name,p.kind AS pipeline_kind FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id ${ownerJoin} WHERE ct.company_id=? AND ${editableBusinessSql} AND ct.id IN(SELECT value FROM json_each(?)) ORDER BY d.id DESC`,[companyId,contacts])));
 const byContact=new Map(),byId=new Map(deals.map(d=>[d.id,d]));for(const d of deals){if(!byContact.has(d.contact_id))byContact.set(d.contact_id,[]);byContact.get(d.contact_id).push(d);}
 const bindings=new Map(all('SELECT conversation_id,deal_id FROM workflow_conversation_deals INDEXED BY idx_workflow_primary_deal WHERE company_id=? AND is_primary=1 AND conversation_id IN(SELECT value FROM json_each(?))',[companyId,JSON.stringify(conversations.map(c=>c.id))]).map(b=>[b.conversation_id,b.deal_id]));
 const sources=new Map(all('SELECT id,name,color,icon,is_active FROM company_lead_sources WHERE company_id=?',[companyId]).map(s=>[s.id,s]));
 return conversations.map(c=>{const choices=byContact.get(c.contact_id)||[],open=choices.filter(d=>d.status==='open'),bound=byId.get(bindings.get(c.id)),business=bound?.contact_id===c.contact_id?bound:open.length===1?open[0]:choices.length===1?choices[0]:null;return {...c,business_deal_id:business?.id||null,business_deal_uuid:business?.workflow_uuid||null,business_count:choices.length,business,lead_source_id:business?.lead_source_id||null,lead_temperature:business?.lead_temperature||null,lead_source:sources.get(business?.lead_source_id)||null};});
}
function conversationContact(companyId,conversationId){
 const row=get(`SELECT c.id,c.contact_id,ct.name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS display_name,ct.phone,ct.whatsapp_id,ct.profile_picture_url,ct.custom_fields,ct.updated_at AS contact_updated_at,ct.commercial_type,ct.lifecycle,ct.qualification FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?`,[conversationId,companyId]);
 if(!row)throw fail('Conversa não encontrada.',404);return row;
}
export function conversationBusinessFields(companyId,conversationId){
 const contact=conversationContact(companyId,conversationId),{custom_fields,...row}=contact;row.commercial_type=contactType(row);row.preferred_deal_title=preferredDealTitle(contact);
 return attachConversationBusinesses(companyId,withInboxFunnelPositions(companyId,[row]))[0];
}
export function conversationBusinessContext(companyId,conversationId){
 const row=conversationBusinessFields(companyId,conversationId);
 const deals=uniqueBusinessChoices(all(`SELECT d.id,d.contact_id,d.title,d.status,d.workflow_uuid,d.workflow_version,d.updated_at,d.stage_id,s.pipeline_id,d.lead_source_id,d.lead_temperature,d.owner_id,owner.name AS owner_name,
 COALESCE(ps.display_name,s.display_name,s.name) AS stage_name,p.name AS pipeline_name,p.kind AS pipeline_kind
 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id
 JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=ct.company_id ${ownerJoin}
 WHERE d.contact_id=? AND ct.company_id=? AND ${editableBusinessSql} ORDER BY d.id DESC`,[row.contact_id,companyId]));
 const pipelines=[...new Set(deals.map(deal=>deal.pipeline_id))];
 const stages=pipelines.length?all(`SELECT s.id,s.pipeline_id,p.name AS pipeline_name,COALESCE(ps.display_name,s.display_name,s.name) AS name,s.is_closed,s.probability,COALESCE(ps.local_position,s.local_position,s.position) AS local_position,w.config FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=s.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=s.company_id LEFT JOIN workflow_stage_policies w ON w.stage_id=s.id AND w.company_id=s.company_id WHERE s.company_id=? AND p.archived_at IS NULL AND s.pipeline_id IN(${pipelines.map(()=>'?').join(',')}) AND COALESCE(ps.is_visible,1)=1 ORDER BY p.id,local_position,s.id`,[companyId,...pipelines]).map(({config,...stage})=>{let policy={};try{policy=JSON.parse(config||'{}');}catch{}return {...stage,type:policy?.stage_type||defaultWorkflowStage(stage).stage_type};}):[];
 return {selected_deal_id:row.business_deal_id,deals,stages,contact:{id:row.contact_id,name:row.name,whatsapp_profile_name:row.whatsapp_profile_name,display_name:row.display_name,phone:row.phone,preferred_deal_title:row.preferred_deal_title,updated_at:row.contact_updated_at,commercial_type:row.commercial_type,lifecycle:row.lifecycle,qualification:row.qualification}};
}
const positiveId=(value,label)=>{if(!['number','string'].includes(typeof value)||!/^\d+$/.test(String(value))||!Number.isSafeInteger(Number(value))||Number(value)<1)throw fail(`${label} inválido.`);return Number(value);};
export function updateConversationBusiness(context,conversationId,input){
 requirePermission(context,'deals.edit');const conversation=conversationContact(context.user.companyId,conversationId),execute=()=>updateConversationBusinessTransaction(context,conversationId,input);
 return context.workflowIdempotencyKey?workflowIdempotent(context.user.companyId,`PATCH:/api/conversations/${conversationId}/business-fields`,context.workflowIdempotencyKey,input,conversation.contact_id,execute):execute();
}
function updateConversationBusinessTransaction(context,conversationId,input){return transaction(()=>{
 const companyId=context.user.companyId;requirePermission(context,'deals.edit');
 if(!input||typeof input!=='object'||Array.isArray(input))throw fail('Informe os dados que deseja atualizar.');
 const conversation=conversationContact(companyId,conversationId),hasType=input.commercial_type!==undefined,hasTitle=input.deal_title!==undefined,hasFields=input.lead_source_id!==undefined||input.lead_temperature!==undefined,hasStage=input.stage_id!==undefined,hasDeal=input.deal_id!==undefined&&input.deal_id!==null;
 if(hasTitle&&(typeof input.deal_title!=='string'||!input.deal_title.trim()||input.deal_title.trim().length>180))throw fail('Informe um nome de negócio com até 180 caracteres.');
 if(hasType&&!validContactType(db,companyId,input.commercial_type,{currentType:conversation}))throw fail('Selecione um tipo de contato válido.');
 if(input.expected_contact_type!==undefined){if(!validContactType(db,companyId,input.expected_contact_type,{currentType:conversation}))throw fail('Tipo de contato anterior inválido.');if(canonicalContactType(input.expected_contact_type)!==contactType(conversation))throw fail('O tipo de contato mudou. Reabra os dados antes de salvar.',409);}
 if(input.expected_contact_updated_at!==undefined&&(typeof input.expected_contact_updated_at!=='string'||input.expected_contact_updated_at!==conversation.contact_updated_at))throw fail('Os dados do contato mudaram. Reabra o formulário antes de salvar.',409);
 if(!hasDeal&&(hasFields||hasStage||!hasType&&!hasTitle))throw fail('Escolha um negócio para atualizar os dados.');
 if(!hasDeal&&hasTitle&&conversationBusinessContext(companyId,conversationId).deals.length)throw fail('Selecione um negócio deste contato antes de alterar o nome.',409);
 let deal=null,fields=null,target=null;
 if(hasDeal){
  deal=workflowDeal(companyId,positiveId(input.deal_id,'Negócio'));if(deal.contact_id!==conversation.contact_id)throw fail('Escolha um negócio deste contato.');
  if(input.expected_deal_uuid!==deal.workflow_uuid)throw fail('O negócio mudou. Reabra os dados antes de salvar.',409);
  if(input.expected_deal_updated_at!==undefined&&(typeof input.expected_deal_updated_at!=='string'||input.expected_deal_updated_at!==deal.updated_at))throw fail('Os dados do negócio mudaram. Reabra o formulário antes de salvar.',409);
  if(!get(`SELECT 1 FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=? JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=s.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=s.company_id WHERE d.id=? AND d.contact_id=? AND ${editableBusinessSql}`,[companyId,deal.id,conversation.contact_id]))throw fail('Este negócio não está disponível no funil ativo. Reabra os dados do contato.',409);
  if(hasStage){
   const stageId=positiveId(input.stage_id,'Etapa');
   if(stageId!==deal.stage_id){
    checkWorkflowVersion(deal,input.expected_version);if(context.workflowExpectedVersion)checkWorkflowVersion(deal,context.workflowExpectedVersion);
    if(hasType&&input.commercial_type!==contactType(conversation))throw fail('Salve o tipo do contato antes de alterar a etapa.');
    target=workflowStage(companyId,stageId);
    if(!target||!target.is_visible)throw fail('Selecione uma etapa disponível nesta empresa.',404);
    if(target.pipeline_id!==deal.pipeline_id)throw fail('Selecione uma etapa do mesmo funil.');
   }
  }
  const source=input.lead_source_id;
  fields={...(source!==undefined?{lead_source_id:source===null||source===''?null:positiveId(source,'Origem')}:{}) ,...(input.lead_temperature!==undefined?{lead_temperature:input.lead_temperature}:{})};
  validateDealLeadFields(companyId,fields,{existingSourceId:deal.lead_source_id});
 }
 if(deal){
  const current=attachConversationBusinesses(companyId,[conversation])[0];
  if(current.business_deal_id!==deal.id){requirePermission(context,'conversations.edit');bindWorkflowDeal(companyId,conversationId,deal.id,context.user.id);}
  if(hasFields)setDealLeadFields(companyId,deal.id,{...fields,attribution_actor_id:context.user.id});
  if(hasTitle)run('UPDATE deals SET title=? WHERE id=?',[input.deal_title.trim(),deal.id]);
  if(hasFields||hasTitle)run('UPDATE deals SET updated_at=? WHERE id=?',[now(),deal.id]);
  if(target){
   const enabled=target.workflow.enabled;
   const moved=moveWorkflowDeal(companyId,deal.id,context.user.id,{to_stage_id:target.id,expected_version:workflowEtag(deal),reason:input.workflow_reason,observation:input.observation,lost_reason_id:input.lost_reason_id,lost_reason_details:input.lost_reason_details,recovery_strategy:input.recovery_strategy});
   if(!enabled&&moved.deal.status==='open')runStageAutomations(deal.id,target.id,companyId,context.user.id);
  }
 }
 if(!deal&&hasTitle){
  const stamp=String(conversation.contact_updated_at||'').replace(' ','T'),previous=Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(stamp)?stamp:stamp+'Z')||0;
  const timestamp=new Date(Math.max(Date.now(),previous+1)).toISOString();
  run("UPDATE contacts SET custom_fields=json_set(CASE WHEN json_valid(custom_fields) AND json_type(custom_fields)='object' THEN custom_fields ELSE '{}' END,'$.preferred_deal_title',?),updated_at=? WHERE id=? AND company_id=?",[input.deal_title.trim(),timestamp,conversation.contact_id,companyId]);
 }
 if(hasType&&input.commercial_type!==contactType(conversation))classifyContact(companyId,context.user.id,conversation.contact_id,input.commercial_type,{sourceDealId:deal?.id||null});
 if(deal&&(hasFields||hasTitle))run('UPDATE deals SET workflow_version=workflow_version+1 WHERE id=? AND workflow_version=?',[deal.id,deal.workflow_version]);
 return conversationBusinessFields(companyId,conversationId);
});}
