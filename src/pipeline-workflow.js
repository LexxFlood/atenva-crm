import {createHash,randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {all,get,run,now,asJson,transaction} from './db.js';
import {workflowPipeline,workflowStage,workflowEnabled,workflowFail} from './pipeline-workflow-policy.js';
import {workflowEventLabels,workflowCriticalEvents} from '../public/assets/pipeline-workflow-policy.js';
import {contactProfile} from './lead-profile.js';
import {leadScore} from './lead-scoring.js';
import {resolveLossReason,recordLossNote} from './loss-reasons.js';
import {recordAttribution,stopCadencesForContact} from './relationships.js';
import {recalculateContactQualification,qualificationAdvancementCandidate} from './qualification.js';
import {registerBeforeSnapshot} from './persistence-hooks.js';
import {recordRevenueJourney,flushRevenueDomainEvents} from './revenue-ledger.js';
import {sealRevenue,openRevenue} from './revenue-privacy.js';
import {revenueConfig} from './revenue-config.js';
import {runStageAutomations} from './pipeline-automation.js';
import {recordContactSale,assertContactPipeline} from './contact-classification.js';
import {commercialContactSql} from './contact-lifecycle-policy.js';
import {commercialDealSql} from './contact-reporting-policy.js';
import {companyOwnerCandidate,companyOwnerCandidates} from './company-owners.js';
import {pipelineReportSelection,pipelineDealFilter} from './report-pipeline-scope.js';
import {reportDateRange,reportDateSql} from './dashboard-customization.js';
import {enqueueWorkflowContextEvent,validateWorkflowContextSnapshot,readWorkflowContextMessage,latestWorkflowContextMessageId,workflowCompanyActive} from './workflow-context-queue.js';
import {validateWorkflowContextDecision} from './workflow-context-model.js';
import {validTaskType} from './task-types.js';
import {summaryIntelligence} from './platform-intelligence.js';
import {conversationAgentChannel,readChannelAgentConfig} from './agent-channel-scope.js';
import {inboundWhatsAppStage} from './whatsapp-number-routing.js';

function workflowConversationAgent(companyId,conversationId){
 if(!conversationId)return null;
 try{const phoneNumberId=conversationAgentChannel(companyId,conversationId),config=readChannelAgentConfig(companyId,phoneNumberId);return config?{...config,phone_number_id:phoneNumberId}:null;}catch{return null;}
}

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=workflowFail;
const safeText=(value,max=1000)=>String(value??'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,max);
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const isCritical=stage=>stage?.policy.critical||['WON','LOST','ARCHIVED'].includes(stage?.policy.stage_type);
const stamp=value=>Date.parse(String(value||'').includes('T')?value:String(value||'').replace(' ','T')+'Z');
let outcomeHandler=null;
export function registerWorkflowOutcomeHandler(handler){outcomeHandler=handler;}
let summaryHandler=null;
export function registerWorkflowSummaryHandler(handler){summaryHandler=typeof handler==='function'?handler:null;}

export function workflowDeal(companyId,id){
 const deal=get('SELECT d.*,s.pipeline_id FROM deals d JOIN contacts c ON c.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=c.company_id WHERE d.id=? AND c.company_id=?',[Number(id),companyId]);
 if(!deal)throw fail('Negócio não encontrado nesta empresa.',404);
 return deal;
}
export const workflowEtag=deal=>`${deal.workflow_uuid}:${deal.workflow_version}`;
export function checkWorkflowVersion(deal,expected){if(String(expected||'').replace(/^"|"$/g,'')!==workflowEtag(deal))throw fail('O negócio mudou. Atualize os dados antes de continuar.',409,'WORKFLOW_VERSION_CONFLICT');}
export function workflowIdempotent(companyId,route,key,input,contactId,action){
 if(!uuid.test(key||''))throw fail('Esta ação precisa de uma chave Idempotency-Key UUID.');
 return transaction(()=>{const signature=hash(input),prior=get('SELECT * FROM workflow_idempotency WHERE company_id=? AND route=? AND key=?',[companyId,route,key]);if(prior){if(prior.payload_hash!==signature)throw fail('Esta chave já foi usada com outros dados.',409);return openRevenue(companyId,'workflow-idempotency',prior.response);}const result=action();run('INSERT INTO workflow_idempotency(company_id,key,route,payload_hash,response,contact_id) VALUES(?,?,?,?,?,?)',[companyId,key,route,signature,sealRevenue(companyId,'workflow-idempotency',result),contactId]);return result;});
}
export function bindWorkflowDeal(companyId,conversationId,dealId,actorId=null){return transaction(()=>{
 const conversation=get('SELECT c.id,c.contact_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);if(!conversation)throw fail('Conversa não encontrada.',404);
 const deal=workflowDeal(companyId,dealId);if(!get(`SELECT 1 FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=? JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=s.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=s.company_id WHERE d.id=? AND d.status='open' AND d.admission_status='approved' AND p.archived_at IS NULL AND COALESCE(ps.is_visible,1)=1`,[companyId,dealId]))throw fail('Este negócio não está disponível no funil ativo.',409);if(deal.contact_id!==conversation.contact_id)throw fail('O negócio deve pertencer ao contato desta conversa.');
 run('UPDATE workflow_conversation_deals SET is_primary=0 WHERE company_id=? AND conversation_id=?',[companyId,conversationId]);
 run('INSERT INTO workflow_conversation_deals(company_id,conversation_id,deal_id,is_primary,selected_by) VALUES(?,?,?,1,?) ON CONFLICT(company_id,conversation_id,deal_id) DO UPDATE SET is_primary=1,selected_by=excluded.selected_by',[companyId,conversationId,dealId,actorId]);
 if(actorId)run("INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description) VALUES(?,?,'human',?,'workflow_binding','Negócio selecionado para os próximos eventos desta conversa.')",[deal.contact_id,deal.id,actorId]);
 return deal;
});}
export function resolveWorkflowDeal(companyId,contactId,conversationId=null){
 if(!Number.isSafeInteger(companyId)||!Number.isSafeInteger(contactId))return null;
 let entryPipeline=null;
 if(conversationId){
  if(!get('SELECT 1 FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.id=? AND ct.company_id=?',[conversationId,contactId,companyId]))return null;
  const binding=get(`SELECT d.id FROM workflow_conversation_deals b JOIN approved_deals d ON d.id=b.deal_id JOIN contacts c ON c.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=c.company_id JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=c.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=c.company_id WHERE b.company_id=? AND b.conversation_id=? AND b.is_primary=1 AND c.company_id=? AND c.id=? AND d.status='open' AND d.admission_status='approved' AND p.archived_at IS NULL AND COALESCE(ps.is_visible,1)=1`,[companyId,conversationId,companyId,contactId]);if(binding)return workflowDeal(companyId,binding.id);
  if(get(`SELECT 1 FROM contacts ct WHERE ct.id=? AND ct.company_id=? AND ${commercialContactSql('ct')}`,[contactId,companyId])){
   let phone;try{phone=conversationAgentChannel(companyId,conversationId);}catch{return null;}
   if(phone!==null){const route=inboundWhatsAppStage(companyId,phone);if(!route)return null;entryPipeline=route.pipeline_id;}
  }
 }
 const candidates=all("SELECT d.id FROM approved_deals d JOIN contacts c ON c.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=c.company_id JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=c.company_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=c.company_id WHERE c.company_id=? AND c.id=? AND p.archived_at IS NULL AND (? IS NULL OR s.pipeline_id=?) AND d.status='open' AND d.admission_status='approved' AND COALESCE(ps.is_visible,1)=1 ORDER BY d.id LIMIT 2",[companyId,contactId,entryPipeline,entryPipeline]);
 return candidates.length===1?workflowDeal(companyId,candidates[0].id):null;
}
function dealConversation(deal){
 const bound=get('SELECT b.conversation_id FROM workflow_conversation_deals b JOIN conversations c ON c.id=b.conversation_id WHERE b.company_id=(SELECT company_id FROM contacts WHERE id=?) AND b.deal_id=? AND b.is_primary=1 AND c.status!=\'closed\' ORDER BY b.created_at DESC LIMIT 1',[deal.contact_id,deal.id]);if(bound)return bound.conversation_id;
 const companyId=get('SELECT company_id FROM contacts WHERE id=?',[deal.contact_id]).company_id,conversation=get("SELECT id FROM conversations WHERE contact_id=? AND status!='closed' ORDER BY id DESC LIMIT 1",[deal.contact_id]);return conversation&&resolveWorkflowDeal(companyId,deal.contact_id,conversation.id)?.id===deal.id?conversation.id:null;
}
export function workflowAgentPolicy(companyId,contactId,conversationId){const deal=resolveWorkflowDeal(companyId,contactId,conversationId);if(!deal||!workflowEnabled(companyId,deal.stage_id))return {deal,enabled:false};const stage=workflowStage(companyId,deal.stage_id);return {deal,enabled:true,policy:stage.policy,etag:workflowEtag(deal)};}

function priority(source,type){return source==='INTEGRATION'&&type==='PAYMENT_CONFIRMED'?1000:source==='INTEGRATION'&&type==='CONTRACT_SIGNED'?900:source==='INTEGRATION'?800:source==='HUMAN'?700:['CRM','TASK','CALENDAR'].includes(source)?600:source==='AI'?100:200;}
export function recordWorkflowEvent(input){return transaction(()=>{
 const {companyId,eventType,source='CRM',sourceEventId,actorId=null}=input;if(!Object.hasOwn(workflowEventLabels,eventType)||!['CRM','TASK','CALENDAR','WHATSAPP','HUMAN','AI','INTEGRATION'].includes(source))throw fail('Evento comercial inválido.');
 if(eventType==='CONTEXT_MATCHED'&&source!=='AI')throw fail('Um contexto só pode ser confirmado pela análise da regra configurada.');
 const evidence=input.evidence&&typeof input.evidence==='object'&&!Array.isArray(input.evidence)?input.evidence:{};
 if(JSON.stringify(evidence).length>16000)throw fail('Use evidências com até 16 KB.');if(!sourceEventId||String(sourceEventId).length>200)throw fail('Informe um identificador único para o evento.');
 let contactId=Number(input.contactId)||null,deal=input.dealId?workflowDeal(companyId,input.dealId):null;
 if(deal){if(contactId&&contactId!==deal.contact_id)throw fail('Contato e negócio não correspondem.');contactId=deal.contact_id;}
 if(!contactId||!get('SELECT id FROM contacts WHERE id=? AND company_id=?',[contactId,companyId]))throw fail('Contato não encontrado.',404);
 const conversationId=Number(input.conversationId)||null;if(conversationId&&!get('SELECT id FROM conversations WHERE id=? AND contact_id=?',[conversationId,contactId]))throw fail('Conversa não corresponde ao contato.',404);
 if(!deal)deal=resolveWorkflowDeal(companyId,contactId,conversationId);
 const occurredAt=input.occurredAt||now();if(!Number.isFinite(stamp(occurredAt))||stamp(occurredAt)>Date.now()+60000)throw fail('Data do evento inválida.');
 const confidence=input.confidence??1;if(typeof confidence!=='number'||!Number.isFinite(confidence)||confidence<0||confidence>1)throw fail('Confiança inválida.');
 const payload={contactId,dealId:deal?.id||null,conversationId,eventType,evidence,confidence,occurredAt:input.occurredAt||null};const signature=hash(payload),prior=get('SELECT * FROM workflow_events WHERE company_id=? AND source=? AND event_type=? AND source_event_id=?',[companyId,source,eventType,String(sourceEventId)]);
 if(prior){if(prior.payload_hash!==signature)throw fail('Este evento já foi recebido com dados diferentes.',409);return {...prior,duplicate:true};}
 if(source==='INTEGRATION'&&eventType==='PAYMENT_CONFIRMED'&&evidence.transaction_id){const payment=get("SELECT id,deal_id FROM workflow_events WHERE company_id=? AND source='INTEGRATION' AND event_type='PAYMENT_CONFIRMED' AND json_extract(evidence,'$.transaction_id')=?",[companyId,String(evidence.transaction_id)]);if(payment)throw fail('Esta transação já foi vinculada a um evento comercial.',409);}
 if(source==='AI'&&eventType==='CONTEXT_MATCHED'){
  const job=get("SELECT * FROM workflow_context_jobs WHERE id=? AND company_id=? AND status='processing' AND claim_token=?",[Number(evidence.context_job_id),companyId,input.contextClaimToken||'']);
  if(!job||!deal||job.deal_id!==deal.id||job.deal_uuid!==deal.workflow_uuid||job.expected_version!==deal.workflow_version||job.expected_stage_id!==deal.stage_id||job.conversation_id!==conversationId)throw fail('A análise não corresponde ao trabalho ativo deste negócio.',409);
  const pipeline=workflowPipeline(companyId,deal.pipeline_id),rule=pipeline.rules.find(item=>item.id===Number(evidence.rule_id));
  if(!pipeline.enabled||pipeline.config.context_analysis_enabled!==true||pipeline.revision!==job.pipeline_revision||evidence.pipeline_revision!==pipeline.revision||!rule||rule.event_type!=='CONTEXT_MATCHED'||rule.from_stage_id!==deal.stage_id||!rule.natural_context?.trim())throw fail('A regra de contexto foi alterada ou desativada.',409);
 }else if(source==='AI'){
  const message=get("SELECT * FROM messages WHERE id=? AND conversation_id=? AND direction='inbound' AND sender_type='contact'",[Number(evidence.message_id),conversationId]),quote=safeText(evidence.quote,2000);
  if(!deal||!message||quote.length<4||!String(message.content).toLocaleLowerCase().includes(quote.toLocaleLowerCase()))throw fail('A interpretação precisa citar uma mensagem real desta conversa.');
 }
 const result=run('INSERT INTO workflow_events(company_id,contact_id,deal_id,conversation_id,event_type,source,source_event_id,priority,confidence,evidence,payload_hash,deal_uuid,expected_version,expected_stage_id,actor_id,occurred_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[companyId,contactId,deal?.id||null,conversationId,eventType,source,String(sourceEventId),priority(source,eventType),confidence,JSON.stringify(evidence),signature,deal?.workflow_uuid||null,input.expectedVersion??deal?.workflow_version??null,deal?.stage_id||null,actorId,occurredAt]);
 const saved=get('SELECT * FROM workflow_events WHERE id=?',[Number(result.lastInsertRowid)]);enqueueWorkflowContextEvent(saved);return saved;
});}

function fieldValue(object,path){let value=object;for(const part of path.split('.')){if(['__proto__','prototype','constructor'].includes(part)||value===null||typeof value!=='object'||!Object.hasOwn(value,part))return undefined;value=value[part];}return value;}
function conditionsPass(conditions,facts){return conditions.every(item=>{const value=fieldValue(facts,item.field),expected=item.compare_to?fieldValue(facts,item.compare_to):item.value;switch(item.operator){case'exists':return value!==undefined&&value!==null&&value!=='';case'eq':return value===expected;case'neq':return value!==expected;case'gte':return typeof value==='number'&&typeof expected==='number'&&value>=expected;case'lte':return typeof value==='number'&&typeof expected==='number'&&value<=expected;case'contains':return typeof value==='string'&&typeof expected==='string'&&expected.length>0&&value.toLocaleLowerCase().includes(expected.toLocaleLowerCase());default:return false;}});}
function requiredProof(keys,evidence){return keys.every(key=>Object.hasOwn(evidence,key)&&evidence[key]!==null&&evidence[key]!==''&&evidence[key]!==false);}
function activeHold(deal,source){const control=get('SELECT * FROM workflow_deal_controls WHERE deal_id=?',[deal.id]);return control&&(control.hold_policy==='permanent'||control.hold_policy==='timed'&&stamp(control.hold_until)>Date.now()||control.hold_policy==='deterministic'&&source==='AI');}
function stageFacts(companyId,deal,evidence){const contact=get('SELECT * FROM contacts WHERE id=? AND company_id=?',[deal.contact_id,companyId]);return {deal,contact,profile:contactProfile(contact),evidence};}
function trustedCritical(event,to,evidence){
 if(event.source==='HUMAN')return true;
 if(event.source!=='INTEGRATION')return false;
 const reference=value=>typeof value==='string'&&value.trim().length>0&&value.length<=200,confirmedDate=value=>typeof value==='string'&&Number.isFinite(stamp(value))&&stamp(value)<=Date.now()+60000;
 if(event.event_type==='PAYMENT_CONFIRMED')return Boolean(reference(evidence.transaction_id)&&Number.isSafeInteger(evidence.value_cents)&&evidence.value_cents>=0&&/^[A-Z]{3}$/.test(evidence.currency||''));
 if(event.event_type==='CONTRACT_SIGNED')return Boolean(reference(evidence.document_id)&&confirmedDate(evidence.signed_at));
 if(event.event_type==='PROPOSAL_ACCEPTED')return Boolean(reference(evidence.proposal_id)&&confirmedDate(evidence.accepted_at));
 return !isCritical(to)&&!workflowCriticalEvents.includes(event.event_type);
}
function ruleFailure(companyId,deal,from,to,rule,event,{human=false,override=false}={}){
 if(!human&&!workflowCompanyActive(companyId))return 'As automações estão indisponíveis para esta organização.';
 const evidence=asJson(event.evidence,{}),facts=stageFacts(companyId,deal,evidence);
 if(event.source==='CRM'&&evidence.qualification_advance){
  const candidate=evidence.qualification_advance,current=qualificationAdvancementCandidate(companyId,deal.contact_id,deal.id);
  if(!current||!sameQualificationCandidate(candidate,current)||candidate.company_id!==companyId||candidate.deal_id!==deal.id||candidate.target_stage_id!==to?.id||rule?.id!==evidence.rule_id||from.workflow.revision!==evidence.pipeline_revision)return 'Os critérios ou a transição de qualificação mudaram. Aguarde uma nova avaliação.';
 }
 const contextual=event.event_type==='CONTEXT_MATCHED';
 if(contextual){
  if(event.source!=='AI'||!rule||rule.id!==evidence.rule_id||rule.event_type!=='CONTEXT_MATCHED'||!rule.natural_context?.trim()||!from.workflow.enabled||from.workflow.config.context_analysis_enabled!==true||from.workflow.revision!==evidence.pipeline_revision)return 'O contexto ou a regra foi alterado. Aguarde uma nova análise.';
  if(activeHold(deal,'AI'))return 'A automação deste negócio está pausada por uma pessoa.';
  if(!to||to.local_position<=from.local_position||deal.status!=='open')return 'O contexto permite apenas avançar um negócio aberto.';
  const latest=latestWorkflowContextMessageId(event.conversation_id);if(Number(latest||0)!==Number(evidence.last_message_id||0))return 'Uma mensagem mais recente exige uma nova análise.';
 }
 if(!to||!to.is_visible||from.pipeline_id!==to.pipeline_id)return 'Etapa de destino indisponível neste funil.';
 if(!override&&!rule)return 'Não há uma transição autorizada entre estas etapas.';
 if(!override&&to.local_position>from.local_position+1&&!rule.allow_skip)return 'Salto de etapas não autorizado.';
 if(!override&&deal.status!=='open'&&!rule.allow_reopen)return 'Use uma transição de reabertura autorizada.';
 if(!override&&(!conditionsPass(from.policy.exit_conditions,facts)||!conditionsPass(to.policy.entry_conditions,facts)||!conditionsPass(rule.conditions||[],facts)))return 'Os critérios de entrada ou saída ainda não foram atendidos.';
 if(!override&&!requiredProof([...(to.policy.required_evidence||[]),...(rule.required_evidence||[])],evidence))return 'Faltam evidências obrigatórias para esta transição.';
 if(!human&&(!from.policy.automatic_transition_enabled||!to.policy.automatic_transition_enabled))return 'O avanço automático está desativado nesta etapa.';
 if(!human&&activeHold(deal,event.source)&&!rule.allow_hold_override)return 'A automação deste negócio está pausada por uma pessoa.';
 if(event.source==='INTEGRATION'&&event.event_type==='PAYMENT_CONFIRMED'&&(evidence.currency!==deal.currency||!Number.isSafeInteger(evidence.value_cents)||evidence.value_cents<deal.value_cents))return 'O pagamento confirmado não cobre o valor do negócio na mesma moeda.';
 if(event.source==='AI'&&!contextual){
  const agent=workflowConversationAgent(companyId,event.conversation_id);
  if(!agent||agent.enabled===0||agent.autonomy_level===0||!from.policy.ai_enabled||!from.policy.ai_can_classify)return 'A análise por IA está desativada.';
  const conversation=get('SELECT status FROM conversations WHERE id=?',[event.conversation_id]);if(!conversation||conversation.status==='closed')return 'Conversa encerrada.';
  if(event.confidence<from.policy.suggestion_threshold)return 'Confiança insuficiente para sugerir uma mudança.';
 }
 if(contextual&&event.confidence<from.policy.suggestion_threshold)return 'Confiança insuficiente para sugerir uma mudança.';
 return null;
}
function addAlert(companyId,deal,historyId,kind,title,description='',severity='warning',ownerId=deal.owner_id){run('INSERT OR IGNORE INTO workflow_alerts(company_id,contact_id,deal_id,history_id,assigned_to,kind,severity,title,description) VALUES(?,?,?,?,?,?,?,?,?)',[companyId,deal.contact_id,deal.id,historyId,ownerId,kind,severity,title,description]);}
function assignStageOwner(companyId,deal,stage,action){const strategy=action?.strategy||stage.policy.assignment_strategy;let ownerId=action?.owner_id||stage.policy.default_owner_id;if(strategy==='round_robin'){
 const candidates=companyOwnerCandidates(companyId).filter(user=>!stage.policy.eligible_owner_ids.length||stage.policy.eligible_owner_ids.includes(user.id)).sort((left,right)=>left.id-right.id);
 if(!candidates.length)return null;const key=`workflow-round-robin:${companyId}:${stage.id}`,last=Number(get('SELECT value FROM settings WHERE key=?',[key])?.value)||0;ownerId=candidates.find(user=>user.id>last)?.id||candidates[0].id;run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,String(ownerId)]);
 }if(ownerId&&companyOwnerCandidate(companyId,ownerId)){run('UPDATE deals SET owner_id=?,updated_at=? WHERE id=?',[ownerId,now(),deal.id]);return ownerId;}return null;
}
const excludedAutomationReason='O negócio foi retirado do funil pela classificação do contato.';
function automationEligible(companyId,deal){return workflowCompanyActive(companyId)&&Boolean(get('SELECT 1 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.id=? AND d.workflow_uuid=? AND ct.company_id=? AND EXISTS(SELECT 1 FROM pipeline_stages active_stage JOIN pipelines active_pipeline ON active_pipeline.id=active_stage.pipeline_id AND active_pipeline.company_id=ct.company_id WHERE active_stage.id=d.stage_id AND active_pipeline.archived_at IS NULL)',[deal.id,deal.workflow_uuid,companyId]));}
function runAction(companyId,deal,stage,history,action){
 if(!automationEligible(companyId,deal))return {skipped:excludedAutomationReason};
 const conversationId=dealConversation(deal);
 switch(action.action){
 case 'ASSIGN_OWNER':return {owner_id:assignStageOwner(companyId,deal,stage,action)};
 case 'CREATE_TASK':{if(!validTaskType(companyId,action.type))return {skipped:'O tipo de tarefa não está mais disponível nesta empresa.'};const inheritedOwner=get('SELECT owner_id FROM deals WHERE id=?',[deal.id]).owner_id,owner=inheritedOwner&&companyOwnerCandidate(companyId,inheritedOwner)?inheritedOwner:null;return {task_id:Number(run("INSERT INTO tasks(company_id,contact_id,deal_id,conversation_id,assigned_to,title,description,due_at,type,created_by) VALUES(?,?,?,?,?,?,?,?,?,'system')",[companyId,deal.contact_id,deal.id,conversationId,owner,action.title,`Etapa ${stage.name}; histórico ${history.id}.`,new Date(Date.now()+action.due_in_minutes*60000).toISOString(),action.type]).lastInsertRowid)};}
 case 'SEND_NOTIFICATION':addAlert(companyId,deal,history.id,'stage_action',action.title);return {notified:true};
 case 'DISABLE_AI_REPLIES':if(conversationId)run("UPDATE conversations SET mode='human',updated_at=? WHERE id=?",[now(),conversationId]);return {conversation_id:conversationId};
 case 'ENABLE_AI_REPLIES':{const control=get('SELECT * FROM workflow_deal_controls WHERE deal_id=?',[deal.id]);if(conversationId&&stage.policy.ai_enabled&&stage.policy.ai_can_reply&&!activeHold(deal,'AI')&&!control?.updated_by&&workflowConversationAgent(companyId,conversationId)?.enabled===1)run("UPDATE conversations SET mode='autopilot',updated_at=? WHERE id=? AND mode!='human'",[now(),conversationId]);return {human_handoff_preserved:true};}
 case 'GENERATE_CONVERSATION_SUMMARY':{
  if(!conversationId)return {skipped:'Não há uma conversa vinculada para resumir.'};
  if(!summaryIntelligence(companyId).enabled)return {skipped:'O Resumo do Atenva está desativado nas Configurações de Inteligência.'};
  if(!summaryHandler)return {skipped:'O executor do Resumo do Atenva não está disponível.'};
  const queued=summaryHandler(companyId,conversationId,{force:true});
  if(queued&&typeof queued.then==='function')throw fail('A preparação do resumo deve apenas enfileirar a análise.');
  return queued?{queued:true,conversation_id:conversationId}:{skipped:'Não foi possível enfileirar uma análise desta conversa.'};
 }
 case 'UPDATE_SCORE':run('UPDATE deals SET score=?,updated_at=? WHERE id=?',[leadScore(get('SELECT * FROM contacts WHERE id=?',[deal.contact_id])),now(),deal.id]);return {updated:true};
 case 'SEND_MESSAGE':{const contact=get('SELECT consent_status FROM contacts WHERE id=?',[deal.contact_id]),agent=workflowConversationAgent(companyId,conversationId),conversation=get('SELECT mode FROM conversations WHERE id=?',[conversationId]);if(!conversationId||contact.consent_status!=='granted'||agent?.enabled!==1||conversation?.mode!=='autopilot'||!stage.policy.ai_enabled||!stage.policy.ai_can_reply)return {skipped:'Consentimento, agente e atendimento automático são necessários.'};const template=get("SELECT * FROM message_templates WHERE id=? AND company_id=? AND status='approved' AND source='meta'",[action.template_id,companyId]);if(!template)throw fail('Modelo aprovado indisponível.');return {scheduled_message_id:Number(run('INSERT INTO scheduled_messages(conversation_id,template_id,send_at,payload) VALUES(?,?,?,?)',[conversationId,template.id,new Date(Date.now()+action.delay_minutes*60000).toISOString(),JSON.stringify({content:template.body,phone_number_id:agent.phone_number_id,automatic:true,kind:'workflow',workflow_history_id:history.id,deal_id:deal.id,deal_uuid:deal.workflow_uuid,deal_version:deal.workflow_version})]).lastInsertRowid)};}
 case 'RECORD_CONVERSION':{if(revenueConfig(companyId).stage_events[stage.id]===action.event_name)return {handled_by_journey:true};const already=get('SELECT id FROM revenue_journey_events WHERE company_id=? AND deal_id=? AND stage_id=? AND event_name=? AND cancelled_at IS NULL',[companyId,deal.id,stage.id,action.event_name]);if(already)return {journey_event_id:already.id};const event=recordRevenueJourney({companyId,contactId:deal.contact_id,dealId:deal.id,conversationId,stageId:stage.id,eventName:action.event_name,dedupKey:`workflow:${history.id}:${action.event_name}`,source:'workflow'});return {journey_event_id:event.id};}
 default:throw fail('Ação indisponível.');
 }
}
function enterStage(companyId,deal,stage,history,{preserveOwner=false}={}){
 const eligible=automationEligible(companyId,deal);
 run("INSERT OR IGNORE INTO workflow_action_runs(company_id,history_id,action_key,status,result,completed_at) VALUES(?,?,'stage_initialized',?,?,?)",[companyId,history.id,eligible?'completed':'skipped',eligible?null:JSON.stringify({skipped:excludedAutomationReason}),now()]);
 if(!eligible)return;
 if(!stage.policy.ai_enabled||!stage.policy.ai_can_reply){const conversationId=dealConversation(deal);if(conversationId){run("UPDATE conversations SET mode='human',updated_at=? WHERE id=?",[now(),conversationId]);run("UPDATE scheduled_messages SET status='cancelled' WHERE conversation_id=? AND status='scheduled' AND claimed_at IS NULL AND json_extract(payload,'$.automatic')=1",[conversationId]);}}
 const p=stage.policy;run('INSERT INTO workflow_deal_controls(deal_id,company_id,waiting_for,waiting_since,next_action_at,responsible_party,follow_up_policy,squad,solution,segment) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(deal_id) DO UPDATE SET waiting_for=excluded.waiting_for,waiting_since=excluded.waiting_since,next_action_at=excluded.next_action_at,responsible_party=excluded.responsible_party,follow_up_policy=excluded.follow_up_policy,squad=excluded.squad,updated_at=CURRENT_TIMESTAMP',[deal.id,companyId,p.waiting_for,p.waiting_for?now():null,p.next_action_minutes?new Date(Date.now()+p.next_action_minutes*60000).toISOString():null,p.responsible_party,p.follow_up_policy,p.squad,stage.workflow.config.solution,stage.workflow.config.segment]);
 const actions=[...(p.assignment_strategy!=='none'?[{action:'ASSIGN_OWNER',strategy:p.assignment_strategy,owner_id:p.default_owner_id}]:[]),...p.on_enter].filter(action=>!preserveOwner||action.action!=='ASSIGN_OWNER');
 for(const [index,action] of actions.entries()){const key=`stage:${index}:${action.action}`,inserted=run('INSERT OR IGNORE INTO workflow_action_runs(company_id,history_id,action_key) VALUES(?,?,?)',[companyId,history.id,key]);if(!inserted.changes)continue;
  try{transaction(()=>{const result=runAction(companyId,workflowDeal(companyId,deal.id),stage,history,action);run("UPDATE workflow_action_runs SET status=?,attempts=attempts+1,result=?,completed_at=? WHERE company_id=? AND history_id=? AND action_key=?",[result.skipped?'skipped':'completed',JSON.stringify(result),now(),companyId,history.id,key]);});}catch(error){run("UPDATE workflow_action_runs SET status='failed',attempts=attempts+1,last_error=? WHERE company_id=? AND history_id=? AND action_key=?",[safeText(error.message),companyId,history.id,key]);addAlert(companyId,deal,history.id,`action:${index}`,'Uma ação da etapa precisa de revisão',safeText(error.message));}
 }
 runStageAutomations(deal.id,stage.id,companyId,history.initiated_by_id||null);
}
export function setWorkflowControl(companyId,id,actorId,input){return transaction(()=>{
 const deal=workflowDeal(companyId,id);checkWorkflowVersion(deal,input.expected_version);if(!['none','timed','permanent','deterministic'].includes(input.hold_policy))throw fail('Selecione uma opção válida de pausa.');const reason=safeText(input.reason);if(reason.length<4)throw fail('Informe o motivo da alteração.');const minutes=Number(input.minutes??60);if(input.hold_policy==='timed'&&(!Number.isSafeInteger(minutes)||minutes<1||minutes>525600))throw fail('Use um prazo de pausa válido.');
 run('INSERT INTO workflow_deal_controls(deal_id,company_id,hold_policy,hold_until,updated_by) VALUES(?,?,?,?,?) ON CONFLICT(deal_id) DO UPDATE SET hold_policy=excluded.hold_policy,hold_until=excluded.hold_until,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP',[id,companyId,input.hold_policy,input.hold_policy==='timed'?new Date(Date.now()+minutes*60000).toISOString():null,actorId]);
 run('UPDATE deals SET workflow_version=workflow_version+1 WHERE id=?',[id]);run("UPDATE workflow_suggestions SET status='stale',reviewed_at=? WHERE company_id=? AND deal_id=? AND status='pending'",[now(),companyId,id]);
 recalculateContactQualification(deal.contact_id);
 run("INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description,metadata) VALUES(?,?,'human',?,'workflow_control',?,?)",[deal.contact_id,id,actorId,reason,JSON.stringify({hold_policy:input.hold_policy,minutes})]);return workflowDetail(companyId,id);
});}
export function moveWorkflowDeal(companyId,id,actorId,input,{event=null,rule=null,override=false,human=true,statusOnly=false}={}){human=human===true;return transaction(()=>{
 if(!get('SELECT 1 FROM approved_deals WHERE id=?',[id]))throw fail('Este negócio foi retirado do funil pela classificação do contato.',409);
 const deal=workflowDeal(companyId,id);checkWorkflowVersion(deal,input.expected_version);const from=workflowStage(companyId,deal.stage_id),to=workflowStage(companyId,Number(input.to_stage_id));if(!to||!to.is_visible||to.workflow.pipeline.company_id!==companyId)throw fail('Etapa não encontrada.',404);if(to.workflow.pipeline.archived_at&&to.id!==deal.stage_id)throw fail('Este funil foi excluído. Escolha um funil ativo.',409,'PIPELINE_ARCHIVED');const crossPipeline=from.pipeline_id!==to.pipeline_id;if(crossPipeline&&!human)throw fail('Uma regra automática só pode mover etapas do próprio funil.');if(input.pipeline_id!==undefined&&(!Number.isSafeInteger(Number(input.pipeline_id))||Number(input.pipeline_id)!==to.pipeline_id))throw fail('A etapa selecionada não pertence ao funil de destino.');if(crossPipeline)assertContactPipeline(companyId,deal.contact_id,to.id,{creating:false,existingDealId:id});
 const reason=safeText(input.reason);if(!human&&reason.length<4)throw fail('Informe o motivo da movimentação.');const policy=crossPipeline?to.workflow:from.workflow;
 const evidence=input.evidence&&typeof input.evidence==='object'?input.evidence:{},manualEvent=human&&!event;event||={source:'HUMAN',event_type:input.reopen?'DEAL_REOPENED':'MANUAL_MOVE',confidence:1,evidence:JSON.stringify(evidence)};
 if(!human){const blocked=ruleFailure(companyId,deal,from,to,rule,event,{human,override});if(blocked)throw fail(blocked,409,'WORKFLOW_CRITERIA');}
 const targetStatus=human&&statusOnly===true&&['won','lost'].includes(input.status)?input.status:to.policy.stage_type==='WON'?'won':['LOST','ARCHIVED'].includes(to.policy.stage_type)?'lost':input.status==='won'?'won':input.status==='lost'?'lost':'open';
 if(manualEvent)event.event_type=deal.status!=='open'&&targetStatus==='open'?'DEAL_REOPENED':'MANUAL_MOVE';
 if(deal.stage_id===to.id&&deal.status===targetStatus)throw fail('O negócio já está nesta etapa.',409);
 if(!human&&deal.status!=='open'&&targetStatus==='open'&&!input.reopen)throw fail('Use a opção Reabrir para um negócio encerrado.',409);
 if(!human&&(isCritical(to)||workflowCriticalEvents.includes(event.event_type)||targetStatus!=='open')&&!trustedCritical(event,to,asJson(event.evidence,{})))throw fail('Esta decisão exige confirmação humana ou evidência de uma integração autenticada.',409);
 const lossInput={...asJson(event.evidence,{}),...input},keepLoss=human&&deal.status==='lost'&&targetStatus==='lost';
 let loss=null;if(targetStatus==='lost')loss=keepLoss&&lossInput.lost_reason_id===undefined&&lossInput.lost_reason===undefined&&lossInput.lost_reason_details===undefined?{id:deal.loss_reason_id,name:deal.lost_reason}:resolveLossReason(companyId,lossInput);
 const recovery=targetStatus==='lost'?(keepLoss&&input.recovery_strategy===undefined&&asJson(event.evidence,{}).recovery_strategy===undefined?deal.recovery_strategy||'arquivar':input.recovery_strategy||asJson(event.evidence,{}).recovery_strategy||'arquivar'):null;if(recovery&&!['retomada','remarketing','arquivar'].includes(recovery))throw fail('Tratamento da perda inválido.');
 if(targetStatus==='won'&&event.source==='INTEGRATION'&&event.event_type==='PAYMENT_CONFIRMED'&&deal.value_cents===0)run('UPDATE deals SET value_cents=? WHERE id=?',[asJson(event.evidence,{}).value_cents,id]);
 const context={event_id:event.id||null,...(manualEvent?{event_type:event.event_type}:{}),rule_id:rule?.id||null,initiated_by_type:human?'human':event.source==='AI'?'ai':event.source.toLowerCase(),actor_id:actorId,confidence:event.confidence,reason,observation:safeText(input.observation),evidence:asJson(event.evidence,{}),override,conversation_id:event.conversation_id||null,pipeline_revision:policy.revision};
 run('UPDATE deals SET stage_id=?,status=?,lost_reason=?,loss_reason_id=?,recovery_strategy=?,closed_at=?,transition_context=?,updated_at=? WHERE id=? AND workflow_version=?',[to.id,targetStatus,loss?.name||null,loss?.id||null,recovery,targetStatus==='open'?null:targetStatus===deal.status?deal.closed_at||now():now(),JSON.stringify(context),now(),id,deal.workflow_version]);
 if(targetStatus==='lost'&&deal.status!=='lost')recordLossNote(companyId,deal,loss,actorId,{actorType:human?'human':'system'});
 const moved=workflowDeal(companyId,id),history=get('SELECT * FROM workflow_stage_history WHERE company_id=? AND deal_uuid=? ORDER BY id DESC LIMIT 1',[companyId,moved.workflow_uuid]);
 if(targetStatus==='won')recordContactSale(companyId,actorId,deal.contact_id,{sourceDealId:id});
 else if(targetStatus==='lost'&&!get("SELECT 1 FROM deals WHERE contact_id=? AND status='won' AND id!=?",[deal.contact_id,id]))run("UPDATE contacts SET lifecycle='inactive',updated_at=? WHERE id=?",[now(),deal.contact_id]);
 if(targetStatus!=='open')stopCadencesForContact(companyId,deal.contact_id,`deal_${targetStatus}`,false,deal.id);
 if(targetStatus!=='open'&&targetStatus!==deal.status&&outcomeHandler)outcomeHandler({companyId,deal:moved,outcome:targetStatus,actorId});
 recordAttribution({companyId,contactId:deal.contact_id,dealId:id,eventType:targetStatus==='open'?'stage_change':'outcome',medium:'crm',destination:to.name,metadata:{pipeline_id:to.pipeline_id,stage_id:to.id,status:targetStatus,workflow_history_id:history.id}});
 run("INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description,metadata) VALUES(?,?,?,?,?,?,?)",[deal.contact_id,id,human?'human':'system',actorId,'workflow_transition',`${from.name} → ${to.name}${reason?`: ${reason}`:''}`,JSON.stringify({history_id:history.id,event_id:event.id||null,rule_id:rule?.id||null})]);
 run("UPDATE workflow_suggestions SET status='stale',reviewed_at=? WHERE company_id=? AND deal_id=? AND status='pending' AND expected_version!=?",[now(),companyId,id,moved.workflow_version]);
 run("UPDATE workflow_alerts SET status='resolved' WHERE company_id=? AND deal_id=? AND status='open'",[companyId,id]);
 run("UPDATE scheduled_messages SET status='cancelled' WHERE status='scheduled' AND claimed_at IS NULL AND json_extract(payload,'$.deal_id')=? AND json_extract(payload,'$.kind')='workflow'",[id]);
 if(crossPipeline)run('DELETE FROM workflow_deal_controls WHERE company_id=? AND deal_id=?',[companyId,id]);
 if(human&&policy.config.manual_policy!=='none')run('INSERT INTO workflow_deal_controls(deal_id,company_id,hold_policy,hold_until,updated_by) VALUES(?,?,?,?,?) ON CONFLICT(deal_id) DO UPDATE SET hold_policy=excluded.hold_policy,hold_until=excluded.hold_until,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP',[id,companyId,policy.config.manual_policy,policy.config.manual_policy==='timed'?new Date(Date.now()+policy.config.manual_hold_minutes*60000).toISOString():null,actorId]);
 if(policy.enabled)enterStage(companyId,moved,to,history,{preserveOwner:crossPipeline});recalculateContactQualification(deal.contact_id);
 const current=workflowDeal(companyId,id);return {deal:current,history_id:history.id,etag:workflowEtag(current)};
});}

function processEvent(event){
 if(!workflowCompanyActive(event.company_id))return {status:'ignored',reason:'As automações estão indisponíveis para esta organização.'};
 if(!event.deal_id)return {status:'unbound',reason:'Há mais de um negócio ou nenhum negócio aberto. Selecione o negócio na conversa.'};
 if(!get('SELECT 1 FROM approved_deals WHERE id=?',[event.deal_id]))return {status:'ignored',reason:'Negócio retirado do funil pela classificação do contato.'};
 const deal=workflowDeal(event.company_id,event.deal_id);if(event.deal_uuid!==deal.workflow_uuid||event.expected_version!==deal.workflow_version||event.expected_stage_id!==deal.stage_id)return {status:'stale',reason:'O estado do negócio mudou após o evento.'};
 const from=workflowStage(event.company_id,deal.stage_id),pipeline=from.workflow;if(!pipeline.enabled)return {status:'recorded',reason:'Avanço por eventos desativado neste funil.'};
 const proof=asJson(event.evidence,{}),selectedQualificationRule=event.source==='CRM'&&proof.qualification_advance?Number(proof.rule_id):null;
 const rules=pipeline.rules.filter(rule=>rule.from_stage_id===deal.stage_id&&rule.event_type===event.event_type&&rule.mode!=='manual'&&(event.event_type!=='CONTEXT_MATCHED'||rule.id===Number(proof.rule_id))&&(selectedQualificationRule===null||rule.id===selectedQualificationRule));let blocked='Nenhuma transição corresponde a este evento.';
 for(const rule of rules){const to=workflowStage(event.company_id,rule.to_stage_id),reason=ruleFailure(event.company_id,deal,from,to,rule,event);if(reason){blocked=reason;continue;}
  const suggestion=rule.mode==='suggest'||event.source==='AI'&&(event.event_type==='CONTEXT_MATCHED'?event.confidence<from.policy.confidence_threshold:!from.policy.ai_can_move_deal||event.confidence<from.policy.confidence_threshold||['MEETING_SCHEDULED','MEETING_COMPLETED','PROPOSAL_CREATED','PROPOSAL_SENT','CONTRACT_SENT','PAYMENT_CREATED'].includes(event.event_type))||((isCritical(to)||workflowCriticalEvents.includes(event.event_type))&&!trustedCritical(event,to,asJson(event.evidence,{})));
  const explanation=`${workflowEventLabels[event.event_type]}: ${safeText(asJson(event.evidence,{}).reason||asJson(event.evidence,{}).quote||`critérios da regra ${rule.id} atendidos`,500)}`;
  if(suggestion){run('INSERT OR IGNORE INTO workflow_suggestions(company_id,contact_id,deal_id,event_id,rule_id,rule_revision,from_stage_id,to_stage_id,expected_version,confidence,reason) VALUES(?,?,?,?,?,?,?,?,?,?,?)',[event.company_id,deal.contact_id,deal.id,event.id,rule.id,pipeline.revision,deal.stage_id,to.id,deal.workflow_version,event.confidence,explanation]);return {status:'suggested',reason:explanation};}
  moveWorkflowDeal(event.company_id,deal.id,event.actor_id,{to_stage_id:to.id,expected_version:workflowEtag(deal),reason:explanation,evidence:asJson(event.evidence,{})},{event,rule,human:false});return {status:'applied',reason:explanation};
 }
 return {status:'ignored',reason:blocked};
}
const qualificationCandidateFields=['company_id','contact_id','deal_id','deal_uuid','expected_version','from_stage_id','pipeline_id','target_stage_id','qualification','config_version','profile_version','score','required_fields','matched_fields'];
function sameQualificationCandidate(left,right){return Boolean(left&&right&&qualificationCandidateFields.every(field=>Object.hasOwn(left,field)&&Object.hasOwn(right,field)&&isDeepStrictEqual(left[field],right[field])));}
// Qualification may request a transition, but cannot manufacture workflow
// permission. Only an enabled, already configured transition can execute it.
export function applyQualificationWorkflowTransition(candidate){return transaction(()=>{
 if(!candidate||!Number.isSafeInteger(candidate.company_id)||!Number.isSafeInteger(candidate.contact_id)||!Number.isSafeInteger(candidate.deal_id))return {status:'blocked',reason:'invalid_candidate',reason_code:'qualification_policy_blocked'};
 if(!workflowCompanyActive(candidate.company_id))return {status:'blocked',reason:'company_inactive',reason_code:'company_inactive'};
 const current=qualificationAdvancementCandidate(candidate.company_id,candidate.contact_id,candidate.deal_id);
 if(!sameQualificationCandidate(candidate,current))return {status:'stale',reason:'qualification_changed',reason_code:'qualification_stale'};
 const deal=workflowDeal(candidate.company_id,candidate.deal_id),pipeline=workflowPipeline(candidate.company_id,deal.pipeline_id);
 if(!pipeline.enabled)return {status:'blocked',reason:'workflow_disabled',reason_code:'workflow_disabled'};
 const candidates=pipeline.rules.filter(rule=>rule.from_stage_id===deal.stage_id&&rule.to_stage_id===candidate.target_stage_id&&['LEAD_QUALIFIED','QUALIFICATION_COMPLETED'].includes(rule.event_type)&&['automatic','suggest'].includes(rule.mode));
 if(!candidates.length)return {status:'blocked',reason:'qualification_transition_not_configured',reason_code:'no_eligible_rules'};
 const from=pipeline.stages.find(stage=>stage.id===deal.stage_id),to=pipeline.stages.find(stage=>stage.id===candidate.target_stage_id),facts={qualification:current.qualification,score:current.score,required_fields:current.required_fields,matched_fields:current.matched_fields};
 const evidenceFor=rule=>({qualification_advance:current,...facts,rule_id:rule.id,pipeline_revision:pipeline.revision,reason:`Critérios de qualificação ${current.qualification.toUpperCase()} atendidos pela pontuação e pelos dados obrigatórios cadastrados.`});
 const rule=candidates.find(rule=>!ruleFailure(candidate.company_id,deal,{...from,workflow:pipeline},to,rule,{source:'CRM',event_type:rule.event_type,confidence:1,evidence:JSON.stringify(evidenceFor(rule))}))||candidates[0];
 const proofVersion=hash({config:candidate.config_version,profile:candidate.profile_version,revision:pipeline.revision,rule_id:rule.id,held:Boolean(activeHold(deal,'CRM'))});
 const event=recordWorkflowEvent({companyId:candidate.company_id,contactId:candidate.contact_id,dealId:deal.id,eventType:rule.event_type,source:'CRM',sourceEventId:`qualification:${deal.workflow_uuid}:${deal.workflow_version}:${proofVersion}`,expectedVersion:candidate.expected_version,evidence:evidenceFor(rule)});
 flushWorkflowEvents({companyId:candidate.company_id});
 const saved=get('SELECT status,last_error FROM workflow_events WHERE id=? AND company_id=?',[event.id,candidate.company_id]);
 const suggestion=saved.status==='suggested'?get("SELECT id FROM workflow_suggestions WHERE company_id=? AND event_id=? AND rule_id=? AND status='pending'",[candidate.company_id,event.id,rule.id]):null;
 const status=saved.status==='applied'?'completed':saved.status==='suggested'?'suggested':saved.status==='stale'?'stale':saved.status==='pending'?'pending':'blocked';
 return {status,reason:saved.last_error||null,reason_code:status==='stale'?'qualification_stale':status==='blocked'?(activeHold(deal,'CRM')&&!rule.allow_hold_override?'qualification_paused':'qualification_policy_blocked'):null,event_id:event.id,...(suggestion?{suggestion_id:suggestion.id}:{})};
});}
export function applyWorkflowContextDecision(prepared,input){return transaction(()=>{
 const snapshot=validateWorkflowContextSnapshot(prepared);if(!snapshot.valid)return {status:'stale',reason:snapshot.reason};
 let decision;try{decision=validateWorkflowContextDecision(input);}catch{return {status:'invalid_evidence',reason:'A análise não retornou uma decisão válida.'};}
 if(decision.rule_id===null)return {status:'no_match',reason:decision.reason};
 const rule=prepared.rules.find(item=>item.id===decision.rule_id);
 if(!rule||rule.event_type!=='CONTEXT_MATCHED'||rule.mode==='manual')return {status:'invalid_evidence',reason:'A decisão não corresponde a uma das regras analisadas.'};
 const companyId=prepared.job.company_id,conversationId=prepared.job.conversation_id;
 const history=new Map(prepared.history.map(message=>[message.id,message]));
 for(const citation of decision.evidence){
  const supplied=history.get(citation.message_id),actual=readWorkflowContextMessage(citation.message_id,conversationId);
  const speaker=actual?.direction==='inbound'&&actual.sender_type==='contact'?'contact':actual?.direction==='outbound'&&['human','ai'].includes(actual.sender_type)&&['sent','delivered','read'].includes(actual.status)?'team':null;
  if(!supplied||!actual||speaker!==citation.speaker||actual.content!==supplied.content||!String(actual.content||'').includes(citation.quote)||actual.status==='failed'||['reaction','internal','system','unsupported'].includes(actual.type)||asJson(actual.metadata,{}).audio_pending===true)return {status:'invalid_evidence',reason:'O trecho citado não corresponde à mensagem e ao autor da conversa.'};
 }
 const eventProof=decision.event_id!==null&&decision.event_id===prepared.event.id&&!['MESSAGE_RECEIVED','MESSAGE_SENT'].includes(prepared.event.event_type);
 if(decision.event_id!==null&&!eventProof||!decision.evidence.length&&!eventProof)return {status:'invalid_evidence',reason:'A análise precisa citar mensagens reais ou o evento confirmado desta avaliação.'};
 const evidence={context_job_id:prepared.job.id,rule_id:rule.id,pipeline_revision:prepared.pipeline.revision,last_message_id:prepared.last_message_id||0,citations:decision.evidence,supporting_event_id:eventProof?prepared.event.id:null,reason:decision.reason};
 const event=recordWorkflowEvent({companyId,contactId:prepared.deal.contact_id,dealId:prepared.deal.id,conversationId,eventType:'CONTEXT_MATCHED',source:'AI',sourceEventId:`context:${prepared.job.id}:rule:${rule.id}:revision:${prepared.pipeline.revision}`,confidence:decision.confidence,evidence,expectedVersion:prepared.job.expected_version,contextClaimToken:prepared.job.claim_token});
 flushWorkflowEvents({companyId});const saved=get('SELECT status,last_error FROM workflow_events WHERE id=? AND company_id=?',[event.id,companyId]);
 return {status:saved.status,reason:saved.last_error||decision.reason,event_id:event.id,rule_id:rule.id};
});}
export function recordWorkflowAnalysis(companyId,conversationId,message,analysis,expectedEtag){
 const conversation=get('SELECT contact_id FROM conversations WHERE id=?',[conversationId]);if(!conversation)return null;const context=workflowAgentPolicy(companyId,conversation.contact_id,conversationId);if(!context.enabled||!context.policy.ai_enabled||!context.policy.ai_can_classify||!analysis?.stage_id)return null;
 if(context.etag!==expectedEtag)return {status:'stale'};
 if(get("SELECT 1 FROM workflow_events WHERE company_id=? AND conversation_id=? AND deal_uuid=? AND source='AI' AND json_extract(evidence,'$.message_id')=?",[companyId,conversationId,context.deal.workflow_uuid,message.id]))return {status:'already_analyzed'};
 const pipeline=workflowPipeline(companyId,context.deal.pipeline_id),rule=pipeline.rules.find(rule=>rule.from_stage_id===context.deal.stage_id&&rule.to_stage_id===Number(analysis.stage_id)&&rule.mode!=='manual'&&rule.event_type!=='CONTEXT_MATCHED');if(!rule)return null;
 try{const event=recordWorkflowEvent({companyId,contactId:context.deal.contact_id,dealId:context.deal.id,conversationId,eventType:rule.event_type,source:'AI',sourceEventId:`message:${message.id}:rule:${rule.id}`,confidence:analysis.confidence,evidence:{message_id:message.id,quote:analysis.stage_evidence,reason:'Interpretação da mensagem recebida; fatos externos exigem confirmação.'}});flushWorkflowEvents({companyId});return {id:event.id,status:get('SELECT status FROM workflow_events WHERE id=?',[event.id]).status};}catch(error){if(error.statusCode&&error.statusCode<500)return {status:'invalid_evidence'};throw error;}
}
let processing=false;
export function flushWorkflowEvents({companyId=null,limit=100}={}){
 if(processing)return {processed:0};processing=true;let processed=0;
 try{
  for(const entry of all(`SELECT h.id,h.company_id,h.deal_id FROM workflow_stage_history h JOIN deals d ON d.workflow_uuid=h.deal_uuid JOIN contacts queued_contact ON queued_contact.id=d.contact_id AND queued_contact.company_id=h.company_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=h.company_id JOIN workflow_pipeline_policies w ON w.pipeline_id=s.pipeline_id AND w.company_id=h.company_id AND w.enabled=1 WHERE h.initial=0 AND datetime(h.occurred_at)>=datetime(w.enabled_at) AND json_extract(h.context,'$.created')=1 AND NOT EXISTS(SELECT 1 FROM workflow_action_runs a WHERE a.history_id=h.id AND a.action_key='stage_initialized') AND h.to_stage_id=d.stage_id ${companyId?'AND h.company_id=?':''} ORDER BY h.id LIMIT ?`,[...(companyId?[companyId]:[]),limit]))transaction(()=>{const deal=workflowDeal(entry.company_id,entry.deal_id);enterStage(entry.company_id,deal,workflowStage(entry.company_id,deal.stage_id),get('SELECT * FROM workflow_stage_history WHERE id=?',[entry.id]));});
  for(const native of all(`SELECT * FROM workflow_native_outbox ${companyId?'WHERE company_id=?':''} ORDER BY id LIMIT ?`,[...(companyId?[companyId]:[]),limit]))transaction(()=>{
   // Disabled funnels retain their existing behavior without growing a second message ledger.
   if(!get('SELECT 1 FROM workflow_pipeline_policies WHERE company_id=? AND enabled=1 LIMIT 1',[native.company_id])){run('DELETE FROM workflow_native_outbox WHERE id=?',[native.id]);return;}
   try{recordWorkflowEvent({companyId:native.company_id,contactId:native.contact_id,dealId:native.deal_id,conversationId:native.conversation_id,eventType:native.event_type,source:native.source,sourceEventId:native.source_event_id,evidence:{...asJson(native.evidence,{}),source_outbox_id:native.id},occurredAt:native.occurred_at});}catch(error){if(!error.statusCode||error.statusCode>=500)throw error;if(error.statusCode!==404)run("INSERT OR IGNORE INTO workflow_events(company_id,contact_id,event_type,source,source_event_id,evidence,status,last_error,processed_at) VALUES(?,?,?,?,?,?,'rejected',?,?)",[native.company_id,native.contact_id,native.event_type,native.source,native.source_event_id,native.evidence,safeText(error.message),now()]);}run('DELETE FROM workflow_native_outbox WHERE id=?',[native.id]);
  });
  for(const event of all(`SELECT * FROM workflow_events WHERE status='pending' AND datetime(available_at)<=datetime('now') ${companyId?'AND company_id=?':''} ORDER BY priority DESC,id LIMIT ?`,[...(companyId?[companyId]:[]),limit])){
   try{transaction(()=>{const outcome=processEvent(event);run('UPDATE workflow_events SET status=?,last_error=?,attempts=attempts+1,processed_at=? WHERE id=?',[outcome.status,outcome.reason,now(),event.id]);});}catch(error){const attempts=event.attempts+1,permanent=error.statusCode&&error.statusCode<500;run('UPDATE workflow_events SET status=?,attempts=?,last_error=?,available_at=?,processed_at=? WHERE id=?',[permanent?'rejected':attempts>=5?'dead':'pending',attempts,safeText(error.message),new Date(Date.now()+Math.min(3600000,30000*2**attempts)).toISOString(),permanent||attempts>=5?now():null,event.id]);}processed++;
  }
  return {processed};
 }finally{processing=false;}
}
export function reviewWorkflowSuggestion(companyId,id,actorId,input,{override=false}={}){return transaction(()=>{
 const suggestion=get('SELECT * FROM workflow_suggestions WHERE id=? AND company_id=?',[id,companyId]);if(!suggestion)throw fail('Sugestão não encontrada.',404);if(suggestion.status!=='pending')throw fail('Esta sugestão já foi revisada ou ficou desatualizada.',409);const deal=workflowDeal(companyId,suggestion.deal_id);checkWorkflowVersion(deal,input.expected_version);const reason=safeText(input.reason);if(!['approve','reject'].includes(input.action)||input.action==='reject'&&reason.length<4)throw fail('Informe a decisão e uma justificativa.');
 if(input.action==='approve'){const pipeline=workflowPipeline(companyId,deal.pipeline_id),rule=pipeline.rules.find(item=>item.id===suggestion.rule_id);if(!rule||pipeline.revision!==suggestion.rule_revision||deal.workflow_version!==suggestion.expected_version||deal.stage_id!==suggestion.from_stage_id)throw fail('O negócio ou as regras mudaram. Gere uma nova sugestão.',409);const event=get('SELECT * FROM workflow_events WHERE id=? AND company_id=?',[suggestion.event_id,companyId]);moveWorkflowDeal(companyId,deal.id,actorId,{...input,to_stage_id:suggestion.to_stage_id,reason, evidence:asJson(event.evidence,{})},{event:{...event,source:'HUMAN',actor_id:actorId},rule,override,human:true});}
 run('UPDATE workflow_suggestions SET status=?,reviewed_by=?,review_reason=?,reviewed_at=? WHERE id=? AND company_id=?',[input.action==='approve'?'approved':'rejected',actorId,reason,now(),id,companyId]);return workflowDetail(companyId,deal.id);
});}
export function workflowDetail(companyId,id){const deal=workflowDeal(companyId,id),stage=workflowStage(companyId,deal.stage_id);return {deal,etag:workflowEtag(deal),enabled:stage.workflow.enabled,pipeline_revision:stage.workflow.revision,stage_policy:stage.policy,stages:stage.workflow.stages.filter(s=>s.is_visible).map(s=>({id:s.id,name:s.name,type:s.policy.stage_type})),control:get('SELECT * FROM workflow_deal_controls WHERE deal_id=? AND company_id=?',[id,companyId])||{hold_policy:'none'},history:all('SELECT h.*,u.name AS actor_name FROM workflow_stage_history h LEFT JOIN users u ON u.id=h.initiated_by_id WHERE h.company_id=? AND h.deal_uuid=? ORDER BY h.id DESC LIMIT 100',[companyId,deal.workflow_uuid]).map(row=>({...row,context:asJson(row.context,{})})),suggestions:all("SELECT s.*,st.name AS to_name FROM workflow_suggestions s JOIN pipeline_stages st ON st.id=s.to_stage_id WHERE s.company_id=? AND s.deal_id=? AND s.status='pending' ORDER BY s.id DESC",[companyId,id]),events:all('SELECT id,event_type,source,confidence,evidence,status,last_error,occurred_at FROM workflow_events WHERE company_id=? AND deal_id=? AND deal_uuid=? ORDER BY id DESC LIMIT 50',[companyId,id,deal.workflow_uuid]).map(e=>({...e,evidence:asJson(e.evidence,{})})),alerts:all("SELECT * FROM workflow_alerts WHERE company_id=? AND deal_id=? AND status='open' ORDER BY id DESC",[companyId,id]),actions:all('SELECT a.* FROM workflow_action_runs a JOIN workflow_stage_history h ON h.id=a.history_id WHERE a.company_id=? AND h.deal_uuid=? ORDER BY a.id DESC LIMIT 50',[companyId,deal.workflow_uuid])};}

export function retryWorkflowAction(companyId,id){return transaction(()=>{
 const action=get("SELECT a.* FROM workflow_action_runs a WHERE a.id=? AND a.company_id=? AND a.status='failed'",[id,companyId]);if(!action)throw fail('Ação sem falha para reprocessar.',404);if(action.attempts>=5)throw fail('Limite de tentativas atingido. Revise a configuração da etapa.',409);
 const history=get('SELECT * FROM workflow_stage_history WHERE id=? AND company_id=?',[action.history_id,companyId]),deal=workflowDeal(companyId,history.deal_id);if(deal.workflow_uuid!==history.deal_uuid||deal.stage_id!==history.to_stage_id||get('SELECT id FROM workflow_stage_history WHERE deal_uuid=? ORDER BY id DESC LIMIT 1',[deal.workflow_uuid]).id!==history.id)throw fail('O negócio já deixou esta etapa. A ação não será repetida.',409);
 if(!automationEligible(companyId,deal)){run("UPDATE workflow_action_runs SET status='skipped',result=?,completed_at=? WHERE id=? AND company_id=?",[JSON.stringify({...asJson(action.result,{}),skipped:excludedAutomationReason}),now(),id,companyId]);return workflowDetail(companyId,deal.id);}
 const snapshot=asJson(get('SELECT snapshot FROM workflow_pipeline_versions WHERE company_id=? AND pipeline_id=? AND revision=?',[companyId,history.pipeline_id,history.pipeline_revision])?.snapshot,{}),stage=snapshot.stages?.find(stage=>stage.id===history.to_stage_id);if(!stage)throw fail('Configuração histórica indisponível.',409);stage.workflow=snapshot;const definitions=[...(stage.policy.assignment_strategy!=='none'?[{action:'ASSIGN_OWNER',strategy:stage.policy.assignment_strategy,owner_id:stage.policy.default_owner_id}]:[]),...stage.policy.on_enter],definition=definitions[Number(action.action_key.split(':')[1])];if(!definition||action.action_key!==`stage:${action.action_key.split(':')[1]}:${definition.action}`)throw fail('Ação histórica inválida.',409);
 try{const result=transaction(()=>runAction(companyId,deal,stage,history,definition));run("UPDATE workflow_action_runs SET status=?,attempts=attempts+1,result=?,last_error=NULL,completed_at=? WHERE id=? AND company_id=?",[result.skipped?'skipped':'completed',JSON.stringify(result),now(),id,companyId]);}catch(error){run('UPDATE workflow_action_runs SET attempts=attempts+1,last_error=? WHERE id=? AND company_id=?',[safeText(error.message),id,companyId]);}
 return workflowDetail(companyId,deal.id);
});}

export function checkWorkflowSlas({companyId=null,limit=200}={}){let warnings=0,breaches=0;return transaction(()=>{
 for(const row of all(`SELECT d.id,c.company_id,w.enabled_at FROM approved_deals d JOIN contacts c ON c.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=c.company_id JOIN workflow_pipeline_policies w ON w.pipeline_id=s.pipeline_id AND w.company_id=c.company_id JOIN workflow_stage_policies sp ON sp.stage_id=s.id AND sp.company_id=c.company_id WHERE w.enabled=1 AND d.status='open' AND json_extract(sp.config,'$.sla_minutes')>0 AND (julianday('now')-MAX(julianday(d.stage_entered_at),julianday(w.enabled_at)))*1440>=json_extract(sp.config,'$.sla_minutes')*json_extract(sp.config,'$.sla_warning_ratio') AND NOT EXISTS(SELECT 1 FROM workflow_alerts a JOIN workflow_stage_history h ON h.id=a.history_id WHERE a.company_id=c.company_id AND h.deal_uuid=d.workflow_uuid AND h.id=(SELECT MAX(v.id) FROM workflow_stage_history v WHERE v.deal_uuid=d.workflow_uuid) AND a.kind=CASE WHEN (julianday('now')-MAX(julianday(d.stage_entered_at),julianday(w.enabled_at)))*1440>=json_extract(sp.config,'$.sla_minutes') THEN 'sla_breach' ELSE 'sla_warning' END) ${companyId?'AND c.company_id=?':''} ORDER BY d.stage_entered_at LIMIT ?`,[...(companyId?[companyId]:[]),limit])){
  if(!workflowCompanyActive(row.company_id))continue;
  const deal=workflowDeal(row.company_id,row.id),stage=workflowStage(row.company_id,deal.stage_id);if(!stage.policy.sla_minutes)continue;const elapsed=Date.now()-Math.max(stamp(deal.stage_entered_at),stamp(row.enabled_at)||0),duration=stage.policy.sla_minutes*60000;if(elapsed<duration*stage.policy.sla_warning_ratio)continue;
  const history=get('SELECT * FROM workflow_stage_history WHERE company_id=? AND deal_uuid=? ORDER BY id DESC LIMIT 1',[row.company_id,deal.workflow_uuid]),kind=elapsed>=duration?'sla_breach':'sla_warning';if(get('SELECT 1 FROM workflow_alerts WHERE company_id=? AND history_id=? AND kind=?',[row.company_id,history.id,kind]))continue;
  const owner=kind==='sla_breach'?stage.policy.escalation_owner_id||deal.owner_id:deal.owner_id;addAlert(row.company_id,deal,history.id,kind,kind==='sla_breach'?'Prazo da etapa excedido':'Prazo da etapa se aproximando',`${deal.title} · ${stage.name}`,kind==='sla_breach'?'danger':'warning',owner);
  run("INSERT INTO tasks(company_id,contact_id,deal_id,conversation_id,assigned_to,title,description,due_at,type,priority,created_by) VALUES(?,?,?,?,?,?,?,?, 'followup','high','system')",[row.company_id,deal.contact_id,deal.id,dealConversation(deal),owner,kind==='sla_breach'?`SLA vencido: ${deal.title}`:`Verificar prazo: ${deal.title}`,`Etapa ${stage.name}; alerta ${kind}; histórico ${history.id}.`,now()]);
  if(kind==='sla_breach'){breaches++;if(stage.policy.sla_reassign&&owner&&owner!==deal.owner_id)assignStageOwner(row.company_id,deal,stage,{strategy:'fixed',owner_id:owner});}else warnings++;
 }
 return {warnings,breaches};
});}
export function workflowAnalytics(companyId,url){
 const {start,end}=reportDateRange(url||new URL('http://report.local')),pipelineId=pipelineReportSelection(companyId,url).pipeline,owner=Number(url?.searchParams.get('owner'))||null;
 const where=['h.company_id=?','h.initial=0','(h.from_stage_id IS NULL OR h.from_stage_id IS NOT h.to_stage_id)','EXISTS(SELECT 1 FROM pipelines report_history_pipeline WHERE report_history_pipeline.id=h.pipeline_id AND report_history_pipeline.company_id=h.company_id)'],params=[companyId];
 if(pipelineId===null)where.push(commercialContactSql('ct'),"NOT EXISTS(SELECT 1 FROM pipelines report_pipeline WHERE report_pipeline.id=h.pipeline_id AND report_pipeline.kind='customers')");
 else{
  where.push('(h.pipeline_id=? OR previous.pipeline_id=?)',
   'EXISTS(SELECT 1 FROM approved_deals report_history_deal WHERE report_history_deal.workflow_uuid=h.deal_uuid AND report_history_deal.contact_id=h.contact_id)');params.push(pipelineId,pipelineId);
 }
 where.push(`${reportDateSql('h.occurred_at')} BETWEEN ? AND ?`);params.push(start,end);if(owner){where.push('d.owner_id=?');params.push(owner);}
 // Read only reported transitions, then seek their immediate predecessor by
 // the immutable id order. This retains entries before the selected period and
 // cross-pipeline residence without windowing and returning the entire history.
 const rows=all(`SELECT h.id,h.from_stage_id,h.pipeline_id,h.to_stage_id,h.to_name,h.occurred_at,h.initiated_by_type,
 previous.occurred_at AS previous_at,previous.to_name AS previous_name,previous.to_stage_id AS previous_stage,previous.pipeline_id AS previous_pipeline
 FROM workflow_stage_history h JOIN contacts ct ON ct.id=h.contact_id AND ct.company_id=h.company_id
 LEFT JOIN deals d ON d.workflow_uuid=h.deal_uuid AND d.contact_id=h.contact_id
 LEFT JOIN workflow_stage_history previous ON previous.id=(SELECT before.id FROM workflow_stage_history before WHERE before.company_id=h.company_id AND before.deal_uuid=h.deal_uuid AND before.contact_id=h.contact_id AND before.original_deal_id=h.original_deal_id AND before.id<h.id AND (before.from_stage_id IS NULL OR before.from_stage_id IS NOT before.to_stage_id) AND EXISTS(SELECT 1 FROM pipelines before_pipeline WHERE before_pipeline.id=before.pipeline_id AND before_pipeline.company_id=before.company_id) ORDER BY before.id DESC LIMIT 1)
 WHERE ${where.join(' AND ')} ORDER BY h.id`,params),moves=rows.filter(row=>row.from_stage_id!==null&&(pipelineId===null||row.pipeline_id===pipelineId)),manual=moves.filter(r=>r.initiated_by_type==='human').length;
 const stages=new Map();for(const row of rows){if(pipelineId!==null&&row.pipeline_id!==pipelineId)continue;const key=`${row.pipeline_id}:${row.to_stage_id}:${row.to_name}`;if(!stages.has(key))stages.set(key,{stage:row.to_name,pipeline_id:row.pipeline_id,entered:0,exited:0,average_minutes:0,total_minutes:0});stages.get(key).entered++;}
 // Residence belongs to the pipeline in which the immutable entry occurred.
 const enteredAt=value=>stamp(String(value).length===10?value+'T03:00:00Z':value);
 for(const row of rows){if(!row.previous_at||(pipelineId!==null&&row.previous_pipeline!==pipelineId))continue;const key=`${row.previous_pipeline}:${row.previous_stage}:${row.previous_name}`;if(!stages.has(key))stages.set(key,{stage:row.previous_name,pipeline_id:row.previous_pipeline,entered:0,exited:0,total_minutes:0});const item=stages.get(key);item.exited++;item.total_minutes+=Math.max(0,(enteredAt(row.occurred_at)-enteredAt(row.previous_at))/60000);}
 const scoped=(alias,table,dateField,projection)=>{const terms=[`${alias}.company_id=?`,pipelineId===null?commercialDealSql('d','ct'):pipelineDealFilter(companyId,pipelineId,'d'),`${reportDateSql(`${alias}.${dateField}`)} BETWEEN ? AND ?`],values=[companyId,start,end];if(owner){terms.push('d.owner_id=?');values.push(owner);}return get(`SELECT ${projection} FROM ${table} ${alias} JOIN approved_deals d ON d.id=${alias}.deal_id JOIN contacts ct ON ct.id=d.contact_id AND ct.company_id=${alias}.company_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id WHERE ${terms.join(' AND ')}`,values);};
 const suggestions=scoped('a','workflow_suggestions','created_at',"COUNT(*) FILTER(WHERE a.status='pending') AS pending,COUNT(*) FILTER(WHERE a.status='approved') AS approved,COUNT(*) FILTER(WHERE a.status='rejected') AS rejected"),alerts=scoped('a','workflow_alerts','created_at',"COUNT(*) FILTER(WHERE a.kind='sla_warning') AS warnings,COUNT(*) FILTER(WHERE a.kind='sla_breach') AS breaches,COUNT(*) FILTER(WHERE a.status='open') AS open"),{approved,rejected}=suggestions;
 const deadWhere=['e.company_id=?',"e.status='dead'"],deadParams=[companyId];
 if(pipelineId===null)deadWhere.push(commercialContactSql('ct'));
 else{
  deadWhere.push(`EXISTS(SELECT 1 FROM approved_deals report_event_deal WHERE report_event_deal.id=e.deal_id AND report_event_deal.contact_id=e.contact_id)`,
   `CASE WHEN e.expected_stage_id IS NOT NULL THEN EXISTS(SELECT 1 FROM pipeline_stages report_event_stage JOIN pipelines report_event_pipeline ON report_event_pipeline.id=report_event_stage.pipeline_id WHERE report_event_stage.id=e.expected_stage_id AND report_event_stage.company_id=e.company_id AND report_event_pipeline.company_id=e.company_id AND report_event_pipeline.id=?) ELSE EXISTS(SELECT 1 FROM approved_deals report_event_deal WHERE report_event_deal.id=e.deal_id AND report_event_deal.contact_id=e.contact_id AND ${pipelineDealFilter(companyId,pipelineId,'report_event_deal')}) END`);deadParams.push(pipelineId);
 }
 deadWhere.push(`${reportDateSql('e.occurred_at')} BETWEEN ? AND ?`);deadParams.push(start,end);
 if(owner){deadWhere.push('EXISTS(SELECT 1 FROM deals report_event_owner WHERE report_event_owner.id=e.deal_id AND report_event_owner.contact_id=e.contact_id AND (e.deal_uuid IS NULL OR report_event_owner.workflow_uuid=e.deal_uuid) AND report_event_owner.owner_id=?)');deadParams.push(owner);}
 return {automatic_moves:moves.length-manual,manual_moves:manual,suggestions:{pending:suggestions.pending,approved,rejected,approval_rate:approved+rejected?approved/(approved+rejected):null},sla:{...alerts},stages:[...stages.values()].map(({total_minutes,...item})=>({...item,average_minutes:item.exited?Math.round(total_minutes/item.exited):null})),dead_events:get(`SELECT COUNT(*) AS n FROM workflow_events e JOIN contacts ct ON ct.id=e.contact_id AND ct.company_id=e.company_id WHERE ${deadWhere.join(' AND ')}`,deadParams).n,note:'Aprovação de sugestões é um indicador de revisão humana, não uma medição de precisão da IA.'};
}
export function pruneWorkflowData(){let removed=0;for(const company of all('SELECT id FROM company_profiles WHERE deleted_at IS NULL')){const cutoff=new Date(Date.now()-revenueConfig(company.id).retention_days*86400000).toISOString();removed+=Number(run("DELETE FROM workflow_events WHERE company_id=? AND status IN('recorded','ignored','stale','unbound','rejected') AND datetime(occurred_at)<datetime(?) AND NOT EXISTS(SELECT 1 FROM workflow_stage_history h WHERE h.event_id=workflow_events.id) AND NOT EXISTS(SELECT 1 FROM workflow_suggestions s WHERE s.event_id=workflow_events.id)",[company.id,cutoff]).changes);run('DELETE FROM workflow_idempotency WHERE company_id=? AND datetime(created_at)<datetime(?)',[company.id,cutoff]);}return {expired_events_removed:removed};}
registerBeforeSnapshot(()=>{flushWorkflowEvents({limit:100});flushRevenueDomainEvents();});
