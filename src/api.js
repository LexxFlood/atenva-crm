import {platformIntelligenceRuntime} from './intelligence-status.js';
import {pipelineDeletionMetadata,requirePipelineDeleteAdmin,validatePipelineDeletionIdentity,archivePipeline} from './pipeline-deletion.js';
import {cancelConversationSummaryJobs,seedCompanyConversationSummaries,queueConversationSummary} from './conversation-summary-jobs.js';
import {flushIntelligenceEvidence,registerIntelligenceQualificationRefresh} from './intelligence-evidence.js';
import {refreshConversationQualification} from './conversation-qualification.js';
import {registerQualificationAdvancementHandler,flushQualificationAdvancement} from './qualification-advancement.js';
import {dealPeopleFields,mutateDealPerson,mutateDealCompany,attachContactBusinessLinks} from './deal-people.js';
import {organizationRecord,saveOrganizationRecord,contactCompanyRecord,attachContactCompanies} from './company-records.js';
import {salesAutomationApi,processSalesAutomation,distributeInboundLead} from './sales-automation.js';
import {chatbotApi,onChatbotInbound,conversationChatbotState,cancelConversationChatbot} from './chatbots.js';
import {listSupportTickets,createSupportTicket,getSupportTicket,getSupportAttachment,updateSupportTicket} from './support.js';
import {conversationLearningStatus,startConversationLearning} from './conversation-learning.js';
import {requireConversationLearningAccess} from './conversation-learning-worker.js';
import {taskIntentSql} from './task-intent.js';
import {dealActivity} from './deal-activity.js';
import {identifyNewDealActivities} from './activity-identity.js';
import {readAgentBehavior,validateAgentBehavior,saveAgentBehavior,agentBehaviorConfigured} from './agent-behavior.js';
import {recordAgentHumanIntervention,clearAgentHumanIntervention} from './agent-operating-policy.js';
import {decorateDealScores,refreshContactLeadScores,refreshCompanyLeadScores} from './lead-scoring.js';
import {pipelineWorkflowApi,isWorkflowPath} from './pipeline-workflow-api.js';
import {receivedMessageSql,receivedSortMsSql} from './received-message-policy.js';
import {reportMessageSql} from './report-message-policy.js';
import {withContactReceivedOrder} from './received-order.js';
import {savePipelineOutcomes,configuredOutcomeTarget,createOutcomeFollowup,pipelineOutcomeRules,availableOutcomeStages} from './pipeline-outcomes.js';
import {attachConversationBusinesses,updateConversationBusiness,conversationBusinessFields} from './inbox-business.js';
import {ensureLeadSources} from './lead-source-schema.js';
import {workflowEnabled,workflowStage,workflowReplyAllowed,snapshotWorkflowVersion,bumpWorkflowStructure,workflowPipeline} from './pipeline-workflow-policy.js';
import {flushWorkflowEvents,moveWorkflowDeal,workflowEtag,workflowDetail,resolveWorkflowDeal,bindWorkflowDeal,registerWorkflowOutcomeHandler,workflowIdempotent,applyQualificationWorkflowTransition,registerWorkflowSummaryHandler} from './pipeline-workflow.js';
import {revenueApi} from './revenue-api.js';
import {recordRevenueConversation,flushRevenueDomainEvents,revenueMetric} from './revenue-ledger.js';
import {captureLeadEvidence,trackingLinks,saveTrackingLink,archiveTrackingLink,editTrackingLink} from './lead-tracking.js';
import {leadSources,sourceByCode,editLeadSources,setDealLeadFields,validateDealLeadFields,decorateDealSources} from './lead-sources.js';
import { contentApprovalApi } from './content-approval.js';
import {createManualConversation} from './manual-conversations.js';
import {companyRolePermissions,saveCompanyRolePermissions,effectivePermissions,enforceActionPermissions,requirePermission} from './role-permissions.js';
import {lossReasons,resolveLossReason,recordLossNote,editLossReasons,lossReasonMetrics} from './loss-reasons.js';
import {ensureCompanyLossReasons} from './loss-reason-schema.js';
import {rememberInvitationUrl,invitationUrl,beginInvitationEmail,finishInvitationEmail} from './invitation-delivery.js';
import {padockApi} from './padock-operations.js';
import {guardPrivateRoute,privateCompanyAllowed,isPrivateCompany,isPrivateOwner} from './private-company.js';
import {internalTaskSql,taskSourceSql} from './task-origin.js';
import {taskRelationFilter,relatedTasks,attachDealTaskActivity} from './task-relations.js';
import {refreshConversationSummary,contactSummaryFields} from './conversation-summary.js';
import {taskTypes,validTaskType,editTaskType} from './task-types.js';
import {canProspectContact,canCreateInboundDeal,classifyContact,reconcileContactLifecycle,assertContactPipeline,contactType} from './contact-classification.js';
import {defaultDealTitle} from './deal-title.js';
import {updateContactDetails,contactNameSql,dealRecordVersionSql,withDealRecordVersion} from './contact-details.js';
import {intelligenceSettings,saveIntelligenceSettings} from './platform-intelligence.js';
import {queueChannelIntelligence,seedCompanyChannelIntelligence} from './channel-intelligence.js';
import {handleDealNotes} from './deal-notes.js';
import {contactTypeSql,commercialContactSql,inboundLeadSql} from './contact-lifecycle-policy.js';
import {commercialDealSql,historicalSalesSql} from './contact-reporting-policy.js';
import {overviewLayout,saveOverviewLayout,responseTrend,reportDateSql,reportDateRange} from './dashboard-customization.js';
import {persistWhatsAppReaction} from './whatsapp-reactions.js';
import {whatsappNumberRouting,saveWhatsAppNumberRoute,inboundWhatsAppStage} from './whatsapp-number-routing.js';
import {companyCreationAttempt} from './company-creation.js';
import {formsApi} from './forms.js';
import {inboxNotifications,notificationSummary} from './notification-summary.js';
import {normalizeSidebarOrder} from '../public/assets/sidebar-order-policy.js';
import {inboxFunnelStages,withInboxFunnelPositions,withStageType} from './inbox-funnel.js';
import {saveConversationSchedules} from './conversation-schedules.js';
import {decorateInbox,inboxPreference,conversationListAction,inboxTagColors,inboxTags,editInboxTags,setInboxContactTags,toggleInboxContactTag} from './inbox-actions.js';
import {prepareConversationAudioInput,deliverConversationAudio} from './outbound-audio.js';
import {bufferAudioReceipt} from './audio-receipts.js';
import {bufferTextReceipt,takeTextReceipt} from './text-receipts.js';
import {messagePreferences,messageAction,ownedMessage,replyContext} from './message-actions.js';
import {validateChatAttachment} from './chat-attachments.js';
import {messageForClient} from './message-for-client.js';
import {inboxListDelta} from './inbox-list-delta.js';
export {messageForClient} from './message-for-client.js';
import {mediaLimits,mediaError} from './media-stream.js';
import {prepareMetaMediaStream} from './whatsapp.js';
import {normalizeVoiceAudio} from './voice-audio.js';
import {insightsDashboard} from './insights-dashboard.js';
import { persistWhatsAppEcho } from './whatsapp-echo.js';
import {clientMetaAppStatus,clientMetaAppSetup} from './meta-client-app.js';
import {companyTeam,platformUsers,updatePlatformUser,deletePlatformUser,updateCompanyUserIdentity,createPlatformStaff,promotePlatformStaff} from './platform-administration.js';
import {assertCanManageAccess,isGeneralAdmin,requireGeneralAdmin,primaryAdminEmail,isPlatformAdmin,requirePlatformAdmin,requirePlatformOwner,requireCompanyAdmin} from './access-levels.js';
import {accountCapabilities,requireAccountCapability,companyWorkspace,platformWorkspace,assertCompanyUserChange,companyTeamFlags} from './platform-workspace.js';
import { integrationSummary } from './integration-summary.js';
import { deleteCompanyProfile, restoreCompanyProfile } from './company-lifecycle.js';
import { agendaNotices } from './agenda-notices.js';
import { contactBrowser, contactRecord, searchRecords, dealRecord, dealRecords, taskRecord } from './record-browser.js';
import {contactTransferApi} from './contact-transfer.js';
import {conversationTransferOptions,transferContactOwner} from './contact-ownership.js';
import {companyOwnerCandidates,companyOwnerCandidate,companyOwnerMembership,assertCompanyOwner} from './company-owners.js';
import {preparePlatformAccessEmail,validatePlatformAccessEmail,sendPlatformAccessEmail,finishPlatformAccessEmail} from './platform-access-delivery.js';
import {businessImportApi} from './business-import.js';
import {instagramStatus,instagramAccounts,connectInstagram,disconnectInstagram,instagramBinding,prepareInstagramTextDelivery,configureInstagramWebhook,processInstagramWebhook} from './instagram.js';
import { createHash, randomBytes } from 'node:crypto';
import { all, asJson, db, databasePath, ensureCompanyPipelines, get, now, run, transaction } from './db.js';
import { agentModelStatus, companyAgentConfig, ensureCompanyAgentConfig, prepareAgentCommand, completeAgentCommand, planAgentCommand, previewAgentResponse, processInboundMessage, processPendingInboundMessages, queueInboundMessage, explicitAgentRefinement } from './agent.js';
import {agentBehaviorVersion} from './agent-runtime.js';
import { customerWindowIsOpen, downloadWhatsAppMedia, extractWebhookEvents, prepareMetaMedia, sendWhatsAppAudio, sendWhatsAppTemplate, sendWhatsAppText, prepareWhatsAppTextDelivery, prepareWhatsAppMediaDelivery, whatsappDeliveryStatus } from './whatsapp.js';
import { inboundAudioText, transcribeAudio } from './audio-transcription.js';
import { persistDatabaseSnapshot } from './remote-snapshot.js';
import { validateAgentConfig } from './automation-policy.js';
import { runStageAutomations } from './pipeline-automation.js';
import { companyActivationSession, companyActivationUser, platformActivationSession, hashPassword, requireRole, verifyPassword } from './auth.js';
import { activateMetaLeadRetrieval, companyForMetaIdentifiers, companyForMetaPage, completeWhatsAppEmbeddedSignup, fetchMetaLead, metaAdAccounts, metaAdCampaigns, metaAdsInsights, metaAuthorizationUrl, metaBusinesses, metaIsConfigured, metaLeadForms, metaFormLeadIds, metaOauthStatus, saveOwnMetaApplication, disconnectOwnMetaApplication, metaPages, publicMetaConfig, saveMetaConfig, selectMetaBusiness, selectWhatsAppNumber, syncMetaAnalytics, syncMetaMarketing, testMetaConnection } from './integrations.js';
import { qualificationConfig, qualificationConfigVersion, qualificationTotals, recalculateContactQualification, recalculateQualifications, saveQualificationConfig } from './qualification.js';
import { approvedTemplates, campaignDetail, campaignList, cancelCampaign, importCampaign, startCampaign, syncApprovedTemplates, updateCampaignDelivery } from './campaigns.js';
import { sendInvitationEmail } from './email.js';
import { googleCalendarView, googleCalendarEditor, saveGoogleCalendarEvent, createGoogleTaskEvent, deleteGoogleTaskEvent, disconnectGoogle, gmailInbox, gmailMessage, googleAuthorizationUrl, googleCalendarEvents, googleCalendars, googleStatus, markGmailRead, saveGmailDraft, sendGmailMessage, syncGoogleCalendar, updateGoogleTaskEvent } from './google-calendar.js';
import { activationAccess, activationPipelines, activationSelection, archiveCadence, contactJourney, createCadenceForSelection, enrollCadenceSelection, listCadences, processCadences, recordAttribution, relationshipOverview, saveCadence, stopCadencesForContact } from './relationships.js';
import { appendHumanSignature, messageSignature, saveMessageSignature, existingLeadOwner, availableAttendants } from './team-routing.js';
import { connectWhatsAppDirect } from './integrations.js';

import {googleAdsStatus,googleAdsAuthorizationUrl,discoverGoogleAdsAccounts,selectGoogleAdsAccount,syncGoogleAds,disconnectGoogleAds,googleAdsWebhookConfig,importGoogleAdsLead} from './google-ads.js';

function synchronizeAgentTone(companyId,value){
 if(typeof value!=='string'||!agentBehaviorConfigured(companyId))return;
 const text=value.toLowerCase(),tone=/informal/.test(text)?'informal':/formal/.test(text)?'formal':/consultiv/.test(text)?'consultative':/acolhedor/.test(text)?'welcoming':/descontra/.test(text)?'relaxed':null;
 if(tone)saveAgentBehavior(companyId,{tone});
}

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw Object.assign(new Error('Identificador inválido'), { statusCode: 400 });
  return id;
}

// A chamada à IA acontece fora da reserva de escrita do snapshot. Estas duas
// etapas executam apenas enquanto o banco está sincronizado e protegido.
export function beginAgentCommandMessage({ sessionId, content, context }) {
  requireRole(context, ['admin', 'manager']);
  const companyId = context.user.companyId;
  const session = get('SELECT * FROM agent_command_sessions WHERE id=? AND company_id=?', [parseId(sessionId), companyId]);
  if (!session) throw Object.assign(new Error('Sessão não encontrada.'), { statusCode: 404 });
  const message = String(content || '').trim().slice(0, 5000);
  if (!message) throw Object.assign(new Error('Escreva uma mensagem.'), { statusCode: 400 });
  const userMessageId=Number(run("INSERT INTO agent_command_messages(session_id,role,content) VALUES (?,'user',?)", [session.id, message]).lastInsertRowid);
  const history = all('SELECT role,content FROM agent_command_messages WHERE session_id=? ORDER BY id DESC LIMIT 20', [session.id]).reverse();
  const prepared = prepareAgentCommand({ companyId, message, history });
  return { sessionId: session.id, companyId, userId: context.user.id, userMessageId, prepared };
}

export function refreshAgentCommandMessage({task,context}){
 requireRole(context,['admin','manager']);
 if(context.user.companyId!==task.companyId||context.user.id!==task.userId||!get('SELECT id FROM agent_command_sessions WHERE id=? AND company_id=?',[task.sessionId,task.companyId]))throw Object.assign(Error('Sessão alterada durante a solicitação.'),{statusCode:403});
 const history=all('SELECT role,content FROM agent_command_messages WHERE session_id=? AND id<=? ORDER BY id DESC LIMIT 20',[task.sessionId,task.userMessageId]).reverse();
 return {...task,prepared:prepareAgentCommand({companyId:task.companyId,message:task.prepared.prompt,history})};
}

export function finishAgentCommandMessage({ task, plan, context }) {
 return transaction(()=>{
  requireRole(context, ['admin', 'manager']);
  if (context.user.companyId !== task.companyId || context.user.id !== task.userId) {
    throw Object.assign(new Error('Sessão não autorizada para este usuário.'), { statusCode: 403 });
  }
  const session = get('SELECT * FROM agent_command_sessions WHERE id=? AND company_id=?', [task.sessionId, task.companyId]);
  if (!session) throw Object.assign(new Error('Sessão não encontrada.'), { statusCode: 404 });
  const existing=task.userMessageId&&get("SELECT * FROM agent_command_messages WHERE session_id=? AND role='assistant' AND json_extract(metadata,'$.user_message_id')=? ORDER BY id LIMIT 1",[session.id,task.userMessageId]);
  if(existing)return {message:{...existing,metadata:asJson(existing.metadata,{})},actions:all('SELECT * FROM agent_action_proposals WHERE message_id=? ORDER BY id',[existing.id]).map(action=>({...action,arguments:asJson(action.arguments,{})}))};
  if(task.prepared.behaviorVersion&&task.prepared.behaviorVersion!==agentBehaviorVersion(task.companyId))throw Object.assign(Error('As instruções do agente mudaram. A resposta anterior foi descartada.'),{statusCode:409,code:'AGENT_CONFIGURATION_CHANGED'});
  const requested=explicitAgentRefinement(task.prepared.prompt),proposedActions=Array.isArray(plan.actions)?plan.actions:[];
  // Persist the operator's deterministic instruction, never a model-invented
  // config/rule. Other model proposals retain their explicit confirmation.
  const actions=requested?[requested,...proposedActions.filter(action=>!['add_learning_rule','update_agent_config'].includes(action.type))]:proposedActions,automatic=requested?[requested]:[];
  const reply=automatic.length?`${automatic.length===actions.length?'Ajuste salvo. As orientações já valem para todas as conversas desta empresa.':plan.reply+'\n\nOs ajustes de comunicação foram salvos; as demais ações ainda precisam da sua confirmação.'}${plan.model?.error?' O modelo não respondeu; usei a interpretação local do comando.':''}`:plan.reply;
  const metadata = { model: plan.model, questions: plan.questions || [],user_message_id:task.userMessageId||null };
  const assistant = run("INSERT INTO agent_command_messages(session_id,role,content,metadata) VALUES (?,'assistant',?,?)", [session.id, reply, JSON.stringify(metadata)]);
  const messageId = Number(assistant.lastInsertRowid);
  const proposals = [];
  for (const proposed of actions) {
    const action=proposed,applyAutomatically=proposed===requested;
    const result = run(`INSERT INTO agent_action_proposals(session_id,message_id,company_id,action_type,label,arguments,created_by) VALUES (?,?,?,?,?,?,?)`, [session.id, messageId, task.companyId, action.type, action.label, JSON.stringify(action.arguments),context.user.id]);
    if(applyAutomatically){
      if(action.type==='update_agent_config'){
        const values=validateAgentConfig(action.arguments),entries=Object.entries(values);
        synchronizeAgentTone(task.companyId,values.tone);
        if(entries.length)run(`UPDATE company_agent_config SET ${entries.map(([key])=>`${key}=?`).join(',')},updated_at=? WHERE company_id=?`,[...entries.map(([,value])=>value),now(),task.companyId]);
      }else{
        const instruction=action.arguments.instruction.trim().slice(0,2000),appliesTo=String(action.arguments.applies_to||'Todas as conversas e respostas').trim().slice(0,160);
        if(!get("SELECT id FROM agent_learning_rules WHERE company_id=? AND instruction=? AND applies_to=? AND status='approved'",[task.companyId,instruction,appliesTo]))run("INSERT INTO agent_learning_rules(company_id,instruction,applies_to,source_type,status,created_by,approved_by,updated_at) VALUES(?,?,?,'manual','approved',?,?,?)",[task.companyId,instruction,appliesTo,context.user.id,context.user.id,now()]);
      }
      run("UPDATE agent_action_proposals SET status='applied',applied_by=?,applied_at=? WHERE id=?",[context.user.id,now(),Number(result.lastInsertRowid)]);
    }
    proposals.push({ ...get('SELECT * FROM agent_action_proposals WHERE id=?',[Number(result.lastInsertRowid)]), arguments: action.arguments });
  }
  const firstUserMessage = get("SELECT content FROM agent_command_messages WHERE session_id=? AND role='user' ORDER BY id LIMIT 1",[session.id])?.content;
  if (session.title === 'Nova sessão' && firstUserMessage) run('UPDATE agent_command_sessions SET title=?,updated_at=? WHERE id=?', [firstUserMessage.slice(0,58),now(),session.id]);
  else run('UPDATE agent_command_sessions SET updated_at=? WHERE id=?', [now(),session.id]);
  return { message: { id:messageId, session_id:session.id, role:'assistant', content:reply, metadata }, actions:proposals };
 });
}

function whatsappRecipient(contact) {
  if(contact?.channel==='instagram'||String(contact?.phone||'').startsWith('instagram:'))throw Object.assign(new Error('Esta conversa usa o Instagram. O envio pelo WhatsApp não se aplica.'),{statusCode:409});
  const whatsappId=String(contact?.whatsapp_id||'').trim();
  const value=/^\d{10,15}$/.test(whatsappId)?whatsappId:String(contact?.phone||'');
  return value.replace(/\D/g,'');
}

function inviteHash(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

function canAdminCompany(context) {
  const user = context?.user;
  return Boolean(user?.isMaster || (user?.companyRole ? ['owner', 'admin'].includes(user.companyRole) : user?.role === 'admin'));
}

function requireScopedCompany(context) {
  if(!Number.isSafeInteger(Number(context?.user?.companyId))||Number(context.user.companyId)<1)throw Object.assign(new Error('Selecione uma empresa para acessar este ambiente.'),{statusCode:403});
}

function accessibleCompanyProfiles(request,user) {
    if (isPlatformAdmin(user)) return all(`SELECT c.*,COALESCE(SUM(CASE WHEN u.is_master=0 THEN 1 ELSE 0 END),0) AS member_count FROM company_profiles c
      LEFT JOIN user_company_memberships m ON m.company_id=c.id AND m.is_active=1
      LEFT JOIN users u ON u.id=m.user_id WHERE c.deleted_at IS NULL GROUP BY c.id ORDER BY c.name`)
      .filter(company=>privateCompanyAllowed(company.id,user))
      .map(company => ({ ...company, access_url: companyAccessUrl(request, company) }));
    return all(`SELECT c.*, m.role AS membership_role FROM company_profiles c
      JOIN user_company_memberships m ON m.company_id=c.id WHERE m.user_id=? AND m.is_active=1 AND c.deleted_at IS NULL ORDER BY c.name`, [user.id])
      .filter(company=>privateCompanyAllowed(company.id,user))
      .map(company => ({ ...company, access_url: companyAccessUrl(request, company) }));
}

function activeCompanyProfile(companyId) {
  return get('SELECT id,name,slug,logo_url,primary_color,accent_color,theme_mode FROM company_profiles WHERE id=?',[companyId]);
}

function invitationEmailStatus() {
  return {configured:Boolean(process.env.RESEND_API_KEY),provider:'resend',from:process.env.EMAIL_FROM||'Atenva <convites@atenva.com.br>'};
}

function assertActiveWhatsAppCompany(companyId) {
  if(!get("SELECT id FROM company_profiles WHERE id=? AND (status='active' OR (status='trial' AND (trial_ends_at IS NULL OR trial_ends_at>?)))",[companyId,new Date().toISOString()]))throw Object.assign(new Error('Empresa Atenva não encontrada ou inativa.'),{statusCode:404});
}

function validateNewPassword(password) {
  if (password.length < 10 || password.length > 256 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    throw Object.assign(new Error('A senha precisa ter pelo menos 10 caracteres e no máximo 256, com letra maiúscula, minúscula e número.'), { statusCode: 400 });
  }
}

function companyUserLimit(value, fallback = 10) {
  if (value === undefined || value === null || value === '') return fallback;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw Object.assign(new Error('O limite de usuários deve ser um número inteiro entre 1 e 500.'), { statusCode: 400 });
  return limit;
}

function ensureCompanyCapacity(companyId, extraUsers = 1, replacementEmail = '') {
  const company = get('SELECT * FROM company_profiles WHERE id=?', [companyId]);
  const trialActive = company?.status === 'trial' && (!company.trial_ends_at || new Date(company.trial_ends_at) > new Date());
  if (!company || !(company.status === 'active' || trialActive)) throw Object.assign(new Error('Selecione uma empresa ativa para criar o acesso.'), { statusCode: 400 });
  const activeMembers = Number(get(`SELECT COUNT(*) AS count FROM user_company_memberships m JOIN users u ON u.id=m.user_id
    WHERE m.company_id=? AND m.is_active=1 AND u.is_active=1 AND u.is_master=0`, [companyId]).count);
  const pendingInvites = Number(get(`SELECT COUNT(*) AS count FROM user_invitations WHERE company_id=? AND role<>'master'
    AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>? AND lower(email)<>?`, [companyId, now(), replacementEmail]).count);
  if (activeMembers + pendingInvites + extraUsers > Number(company.max_users || 10)) throw Object.assign(new Error(`O plano desta empresa permite até ${company.max_users || 10} usuários.`), { statusCode: 409 });
  return company;
}

function previouslyReceived(event,companyId){
  const previous=get(`SELECT m.id,m.conversation_id,ct.company_id,json_extract(m.metadata,'$.phone_number_id') AS phone_number_id FROM messages m JOIN conversations c ON c.id=m.conversation_id
    JOIN contacts ct ON ct.id=c.contact_id WHERE m.whatsapp_message_id=?`,[event.externalId]);
  if(!previous)return false;
  if(previous.company_id!==companyId)throw Object.assign(new Error('Mensagem associada a outra empresa.'),{statusCode:409});
  if(previous.phone_number_id&&event.phoneNumberId&&String(previous.phone_number_id)!==String(event.phoneNumberId))throw Object.assign(new Error('Mensagem associada a outro número de WhatsApp.'),{statusCode:409});
  queueInboundMessage(previous.conversation_id,previous.id);
  return true;
}
function syncPlaybook(content, companyId = 1) {
  const text=String(content||''); const tone=text.match(/(?:tom de voz|tom)\s*[:\-]\s*([^\n.]{4,160})/i)?.[1]; const objective=text.match(/(?:objetivo principal|objetivo)\s*[:\-]\s*([^\n]{4,300})/i)?.[1]; const name=text.match(/(?:nome do agente|agente)\s*[:\-]\s*([\p{L} ]{2,40})/iu)?.[1]?.trim(); const mql=Number(text.match(/MQL[^\d]{0,30}(\d{1,3})/i)?.[1]); const sql=Number(text.match(/SQL[^\d]{0,30}(\d{1,3})/i)?.[1]);
  ensureCompanyAgentConfig(companyId);
  const updates=[]; const values=[]; if(name){updates.push('name=?');values.push(name);} if(tone){updates.push('tone=?');values.push(tone.trim());} if(objective){updates.push('objective=?');values.push(objective.trim());} if(updates.length)run(`UPDATE company_agent_config SET ${updates.join(',')},updated_at=? WHERE company_id=?`,[...values,now(),companyId]);
  if((mql>=0&&mql<=100)||(sql>=0&&sql<=100)){const current=qualificationConfig(companyId);saveQualificationConfig({...current,mql_min_score:mql>=0&&mql<=100?mql:current.mql_min_score,sql_min_score:sql>=0&&sql<=100?sql:current.sql_min_score},companyId);}
}

function invitationByToken(token) {
  if (!/^[A-Za-z0-9_-]{32,100}$/.test(String(token || ''))) return null;
  return get(`SELECT i.*, c.name AS company_name,c.status AS company_status,c.trial_ends_at AS company_trial_ends_at,u.name AS inviter_name
    FROM user_invitations i
    LEFT JOIN company_profiles c ON c.id=i.company_id
    JOIN users u ON u.id=i.invited_by
    WHERE i.token_hash=?`, [inviteHash(token)]);
}

function invitationIsUsable(invitation) {
  if(!invitation||invitation.revoked_at||invitation.accepted_at||new Date(invitation.expires_at)<=new Date())return false;
  if(invitation.role==='master')return isGeneralAdmin({user:{id:invitation.invited_by,isMaster:true}});
  if(!invitation.company_id||!get('SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL',[invitation.company_id]))return false;
  const active=invitation.company_status==='active'||invitation.company_status==='trial'&&(!invitation.company_trial_ends_at||new Date(invitation.company_trial_ends_at)>new Date());
  if(!active)return false;
  const inviter=get(`SELECT u.id,u.email,u.is_master,u.is_active,m.role AS company_role,m.is_active AS membership_active FROM users u LEFT JOIN user_company_memberships m ON m.user_id=u.id AND m.company_id=? WHERE u.id=?`,[invitation.company_id,invitation.invited_by]);
  if(!inviter?.is_active)return false;
  if(isPlatformAdmin({user:{id:inviter.id,isMaster:Boolean(inviter.is_master)}}))return true;
  if(!inviter.membership_active)return false;
  if(['owner','admin'].includes(inviter.company_role))return ['admin','manager','agent'].includes(invitation.role);
  return inviter.company_role==='manager'&&['manager','agent'].includes(invitation.role)&&effectivePermissions({id:inviter.id,companyId:invitation.company_id,role:'manager',companyRole:'manager'})['account.invite']===true;
}

function normalizedCompanySlug(name) {
  return String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100) || 'empresa';
}

const reservedCompanySlugs = new Set([
  'api', 'assets', 'favicon', 'login', 'logout', 'admin', 'administracao',
  'integracoes', 'convites', 'c', 'atenva'
]);

function uniqueCompanySlug(name) {
  const normalized = normalizedCompanySlug(name);
  const base = reservedCompanySlugs.has(normalized) ? `${normalized}-cliente` : normalized;
  let slug = base;
  let suffix = 1;
  while (get('SELECT id FROM company_profiles WHERE slug=?', [slug])||get('SELECT 1 FROM crm_form_links WHERE path=? OR path LIKE ?',['/'+slug,'/'+slug+'/%'])) slug = `${base}-${++suffix}`;
  return slug;
}

function requestBaseUrl(request) {
  const host=String(request?.headers?.['x-forwarded-host']||request?.headers?.host||'').split(',')[0].trim();
  const protocol=String(request?.headers?.['x-forwarded-proto']||'http').split(',')[0].trim();
  return String(host?`${protocol}://${host}`:process.env.PUBLIC_URL||'http://localhost:3210').trim().replace(/\/+$/, '');
}

function oauthCallbackBaseUrl(request) {
  const requested = requestBaseUrl(request);
  const configured = String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  const allowed = new Set([
    configured,
    'https://atenva-crm.vercel.app',
    'https://mais-tracao-atenva.vercel.app',
    process.env.NODE_ENV === 'production' ? '' : requested
  ].filter(Boolean));
  return allowed.has(requested) ? requested : (configured || 'https://atenva-crm.vercel.app');
}

function companyAccessUrl(request, company) {
  const canonical = process.env.NODE_ENV === 'production' ? String(process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '') : '';
  return `${canonical || requestBaseUrl(request)}/${encodeURIComponent(company.slug)}`;
}

function prepareInvitation({ request, email, role, companyId, inviterId, name }) {
  const existingUser=get('SELECT id,is_master FROM users WHERE lower(email)=?', [email]);
  if(existingUser?.is_master||existingUser&&role==='master')throw Object.assign(new Error('Este e-mail já possui acesso de administrador da plataforma à Atenva.'),{statusCode:409});
  if(existingUser&&get('SELECT 1 FROM user_company_memberships WHERE company_id=? AND user_id=? AND is_active=1',[companyId,existingUser.id]))throw Object.assign(new Error('Este e-mail já possui acesso a esta empresa.'),{statusCode:409});
  const company = companyId ? get('SELECT * FROM company_profiles WHERE id=?', [companyId]) : null;
  if (role !== 'master') {
    const trialActive=company?.status==='trial'&&(!company.trial_ends_at||new Date(company.trial_ends_at)>new Date());
    if (!company || !(company.status==='active'||trialActive)) throw Object.assign(new Error('Selecione uma empresa ativa para o convite.'), { statusCode: 400 });
    ensureCompanyCapacity(companyId, 1, email);
  }
  run(`UPDATE user_invitations SET revoked_at=? WHERE lower(email)=? AND company_id IS ? AND accepted_at IS NULL AND revoked_at IS NULL`, [now(), email, companyId || null]);
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
  const created = run(`INSERT INTO user_invitations (email,role,company_id,token_hash,invited_by,expires_at,invitation_name)
    VALUES (?,?,?,?,?,?,?)`, [email, role, companyId || null, inviteHash(token), inviterId, expiresAt, name||null]);
  const invitationId = Number(created.lastInsertRowid);
  const accessUrl = company ? companyAccessUrl(request, company) : requestBaseUrl(request);
  const inviteUrl = `${accessUrl}?invite=${encodeURIComponent(token)}`;
  rememberInvitationUrl(invitationId,inviteUrl);
  return { id: invitationId, name:name||null, email, role, company_id: companyId || null, expires_at: expiresAt, invite_url: inviteUrl };
}

async function deliverInvitation(invitation, inviterName) {
  const company = invitation.company_id ? get('SELECT name FROM company_profiles WHERE id=?', [invitation.company_id]) : null;
  const attempt=beginInvitationEmail(invitation.id);
  // Commit the invitation before handing its link to the mail provider.
  await persistDatabaseSnapshot(databasePath,db);
  let emailDelivery;
  try { emailDelivery = await sendInvitationEmail({ to: invitation.email, inviteUrl: invitation.invite_url, inviterName, companyName: company?.name || 'Atenva', role: invitation.role, invitationId: invitation.id,attempt }); }
  catch (error) { emailDelivery = { sent: false, reason: error.message }; }
  finishInvitationEmail(invitation.id,emailDelivery);
  const {id,email,role,company_id,expires_at,invite_url}=invitation;
  return {id,name:invitation.name||invitation.invitation_name||null,email,role,company_id,expires_at,invite_url,email_sent:emailDelivery.sent,email_error:emailDelivery.sent?null:emailDelivery.reason};
}

async function createInvitation(options) {
  const invitation = transaction(() => prepareInvitation(options));
  return deliverInvitation(invitation, options.inviterName);
}

function normalizedPhone(value = '') {
  const digits = String(value).replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) throw Object.assign(new Error('Telefone inválido'), { statusCode: 400 });
  return `+${digits}`;
}

function recoveryPipeline(companyId) {
  const savedId=Number(get('SELECT value FROM settings WHERE key=?',[`company:${companyId}:recovery_pipeline_id`])?.value);
  return get("SELECT p.id AS pipeline_id,s.id AS stage_id FROM pipelines p JOIN pipeline_stages s ON s.pipeline_id=p.id WHERE p.company_id=? AND p.archived_at IS NULL AND (p.id=? OR lower(p.name)='retomada') ORDER BY (p.id=?) DESC,s.local_position LIMIT 1", [companyId,savedId||0,savedId||0]);
}

function createRecoveryDeal(deal, strategy, reason, userId, companyId) {
  if (strategy !== 'retomada') return null;
  if(!canProspectContact(deal.contact_id,companyId)){run("INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description) VALUES(?,?,'system',?,'outcome_automation_skipped','Retomada não criada: o contato não participa da prospecção comercial.')",[deal.contact_id,deal.id,userId]);return null;}
  const target = recoveryPipeline(companyId);
  if (!target) return null;
  const existing = get("SELECT id FROM deals WHERE source_deal_id=? AND status='open'", [deal.id]);
  if (existing) return existing.id;
  const result = run(`INSERT INTO deals (contact_id,stage_id,owner_id,title,value_cents,currency,score,status,source_deal_id)
    VALUES (?,?,?,?,?,?,?,'open',?)`, [deal.contact_id,target.stage_id,deal.owner_id,`Retomada · ${deal.title}`,deal.value_cents,deal.currency,deal.score,deal.id]);
  const id = Number(result.lastInsertRowid);
  run('UPDATE deals SET lead_source_id=?,lead_temperature=?,lead_source_manual=? WHERE id=?',[deal.lead_source_id||null,deal.lead_temperature||null,deal.lead_source_manual||0,id]);
  run(`INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description,metadata)
    VALUES (?,?,'human',?,'recovery_created',?,?)`, [deal.contact_id,id,userId,reason?`Retomada criada após perda: ${reason}.`:'Retomada criada após perda.',JSON.stringify({source_deal_id:deal.id})]);
  return id;
}

function dateRange(url) {
  const end = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('end') || '') ? url.searchParams.get('end') : new Date().toISOString().slice(0, 10);
  const fallback = new Date(`${end}T12:00:00Z`); fallback.setUTCDate(fallback.getUTCDate() - 29);
  const start = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('start') || '') ? url.searchParams.get('start') : fallback.toISOString().slice(0, 10);
  return { start, end };
}

function conversationList(companyId, { id = null, limit = null, report = false, range = null } = {}) {
  const params = [companyId];
  if (id !== null) params.push(id);
  if(range)params.push(range.start,range.end,range.start,range.end);
  if (limit !== null) params.push(limit);
  return attachContactBusinessLinks(companyId,attachContactCompanies(companyId,attachConversationBusinesses(companyId,withInboxFunnelPositions(companyId,all(`SELECT
      c.id, c.assigned_to, c.status, c.mode, c.priority, c.intent, c.sentiment, c.summary, c.next_action,c.created_at,
      last_received.id AS last_inbound_id,last_received.created_at AS last_inbound_at,${receivedSortMsSql('last_received.created_at','c.created_at')} AS inbound_sort_ms,
      c.customer_window_until, c.unread_count, c.last_message_at, CASE WHEN ib.conversation_id IS NULL THEN 'whatsapp' ELSE 'instagram' END AS channel, ib.instagram_id,
      ct.id AS contact_id, ct.commercial_type,ct.lifecycle, ct.name, ct.phone, ct.whatsapp_id, ct.email,ct.social,ct.address,ct.job_title, COALESCE(o.name,ct.company) AS company, ct.organization_id, ct.segment, ct.location, ct.notes, ct.qualification, ct.profile_picture_url, ct.whatsapp_profile_name,CASE WHEN ib.conversation_id IS NULL THEN ${contactNameSql('ct')} ELSE ct.name END AS display_name,
      u.name AS assigned_name, u.avatar AS assigned_avatar,
      (SELECT json_group_array(tag) FROM contact_tags WHERE contact_id=ct.id) AS tag_names,
      (SELECT MAX(id) FROM messages WHERE conversation_id=c.id) AS last_message_id,
      substr(last_visible.content,1,300) AS last_message,last_visible.sender_type AS last_sender,last_visible.id AS last_preview_message_id
    FROM conversations c
    JOIN contacts ct ON ct.id = c.contact_id
    LEFT JOIN instagram_bindings ib ON ib.conversation_id=c.id AND ib.company_id=ct.company_id
    LEFT JOIN organizations o ON o.id = ct.organization_id
    LEFT JOIN users u ON u.id = c.assigned_to
    LEFT JOIN messages last_received ON last_received.id=(SELECT m.id FROM messages m WHERE m.conversation_id=c.id AND ${receivedMessageSql()} ORDER BY julianday(m.created_at) DESC,m.id DESC LIMIT 1)
    LEFT JOIN messages last_visible ON last_visible.id=(SELECT m.id FROM messages m WHERE m.conversation_id=c.id AND ${report?reportMessageSql():"COALESCE(m.type,'text')<>'reaction'"} ORDER BY julianday(m.created_at) DESC,m.id DESC LIMIT 1)
    WHERE ct.company_id = ? ${report?`AND ${commercialContactSql('ct')}`:''} ${id !== null ? 'AND c.id = ?' : ''} ${range?`AND c.status IN ('open','waiting') AND (${reportDateSql('c.created_at')} BETWEEN ? AND ? OR EXISTS(SELECT 1 FROM messages period_message WHERE period_message.conversation_id=c.id AND ${reportMessageSql('period_message')} AND ${reportDateSql('period_message.created_at')} BETWEEN ? AND ?))`:''}
    ORDER BY inbound_sort_ms DESC,COALESCE(last_received.id,0) DESC,c.id DESC ${limit !== null ? 'LIMIT ?' : ''}`, params)))),{contactIdKey:'contact_id'});
}

function companyPipelines(companyId){return all(`SELECT p.*,
    (SELECT COUNT(*) FROM pipeline_stages s JOIN approved_deals d ON d.stage_id=s.id JOIN contacts ct ON ct.id=d.contact_id WHERE s.pipeline_id=p.id AND ct.company_id=?) AS deal_count
    FROM pipelines p WHERE p.company_id=? AND p.archived_at IS NULL ORDER BY p.is_default DESC, p.id`, [companyId,companyId]);}

function dashboardPreferences(user){
 return {...asJson(get('SELECT value FROM settings WHERE key=?',[`dashboard:${user.id}`])?.value,{cards:['new_contacts','open_conversations','unanswered_conversations','response_minutes','pending_tasks']}),layout:overviewLayout(user.companyId,user.id)};
}

function dashboard(url, companyId) {
  const range = reportDateRange(url);
  const conversationPeriod=`(${reportDateSql('c.created_at')} BETWEEN :start AND :end OR EXISTS(SELECT 1 FROM messages period_message WHERE period_message.conversation_id=c.id AND ${reportMessageSql('period_message')} AND ${reportDateSql('period_message.created_at')} BETWEEN :start AND :end))`;
  const pendingTaskPeriod=`${reportDateSql('COALESCE(t.due_at,t.created_at)')} BETWEEN :start AND :end`;
  // Materialize the period check once per conversation for all conversation counts.
  const metrics = get(`WITH contact_metrics AS (
    SELECT
      COUNT(*) FILTER (WHERE commercial_class='lead' AND ${reportDateSql('created_at')} BETWEEN :start AND :end) AS new_contacts,
      COUNT(*) FILTER (WHERE commercial_class='lead' AND lifecycle='lead') AS active_leads,
      COUNT(*) FILTER (WHERE commercial_class='lead' AND qualification='lead') AS leads,
      COUNT(*) FILTER (WHERE commercial_class='lead' AND qualification='mql') AS mqls,
      COUNT(*) FILTER (WHERE commercial_class='lead' AND qualification='sql') AS sqls
    FROM (
      SELECT created_at,lifecycle,qualification,
        ${contactTypeSql('ct')} AS commercial_class
      FROM contacts ct WHERE company_id=:companyId
    )
  ), conversation_scope AS MATERIALIZED (
    SELECT c.id,c.status,c.mode,c.unread_count,${conversationPeriod} AS in_period
    FROM conversations c JOIN contacts ct ON ct.id=c.contact_id
    WHERE ct.company_id=:companyId AND ${commercialContactSql('ct')}
  ), conversation_metrics AS (
    SELECT
      COUNT(*) FILTER (WHERE c.status IN ('open','waiting') AND c.in_period) AS open_conversations,
      COUNT(*) FILTER (WHERE c.status IN ('open','waiting') AND c.in_period AND
        (SELECT m.direction FROM messages m WHERE m.conversation_id=c.id AND ${reportMessageSql()} ORDER BY julianday(m.created_at) DESC,m.id DESC LIMIT 1)='inbound') AS unanswered_conversations,
      COUNT(*) FILTER (WHERE c.unread_count>0) AS unread_conversations,
      COUNT(*) FILTER(WHERE c.mode='human' AND c.status!='closed' AND c.in_period) AS handoffs,
      COUNT(*) FILTER(WHERE c.mode='human' AND c.status IN ('open','waiting') AND c.in_period) AS human_conversations,
      COUNT(*) FILTER(WHERE c.mode IN ('autopilot','copilot') AND c.status IN ('open','waiting') AND c.in_period) AS ai_conversations,
      COUNT(*) FILTER(WHERE c.status='closed' AND c.in_period) AS closed_conversations,
      COUNT(*) FILTER(WHERE c.unread_count>0 AND c.status IN ('open','waiting') AND c.in_period) AS unread_in_period
    FROM conversation_scope c
  ), deal_metrics AS (
    SELECT
      COALESCE(SUM(d.value_cents) FILTER (WHERE d.status='open'),0) AS pipeline_value,
      COUNT(*) FILTER (WHERE d.status='won') AS won_deals,
      COALESCE(SUM(d.value_cents) FILTER (WHERE d.status='won' AND d.currency='BRL' AND ${reportDateSql('d.closed_at')} BETWEEN :start AND :end),0) AS sales_value_cents
    FROM deals d JOIN contacts ct ON ct.id=d.contact_id
    WHERE ct.company_id=:companyId AND d.status IN ('open','won') AND ${historicalSalesSql('d','ct')}
  ), run_metrics AS (
    SELECT COUNT(*) FILTER (WHERE r.status='completed') AS ai_resolutions, COUNT(*) AS total_runs
    FROM agent_runs r JOIN conversations c ON c.id=r.conversation_id JOIN contacts ct ON ct.id=c.contact_id
    WHERE ct.company_id=:companyId AND ${commercialContactSql('ct')}
  ), task_metrics AS (
    SELECT COUNT(*) FILTER(WHERE t.status='pending' AND ${pendingTaskPeriod}) AS pending_tasks,
      COUNT(*) FILTER(WHERE t.status='completed' AND ${reportDateSql('t.completed_at')} BETWEEN :start AND :end) AS completed_tasks,
      COUNT(*) FILTER(WHERE t.status='pending' AND julianday(t.due_at)<julianday('now') AND ${pendingTaskPeriod}) AS overdue_tasks,
      COUNT(*) FILTER(WHERE t.status='pending' AND t.due_at IS NULL AND ${reportDateSql('t.created_at')} BETWEEN :start AND :end) AS undated_tasks
    FROM tasks t LEFT JOIN contacts ct ON ct.id=t.contact_id AND ct.company_id=t.company_id
    WHERE t.company_id=:companyId AND ${internalTaskSql('t')} AND (t.contact_id IS NULL OR (ct.id IS NOT NULL AND ${commercialContactSql('ct')}))
  )
  SELECT * FROM contact_metrics CROSS JOIN conversation_metrics CROSS JOIN deal_metrics CROSS JOIN run_metrics CROSS JOIN task_metrics`,
  {companyId,start:range.start,end:range.end});

  const response=responseTrend(companyId,range);
  metrics.response_minutes=response.minutes;
  metrics.response_samples=response.responses;

  const stages = all(`SELECT s.id, COALESCE(s.display_name,s.name) AS name, s.local_position AS position, s.color, s.probability,
      COUNT(d.id) AS deal_count, COALESCE(SUM(d.value_cents),0) AS value_cents
    FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=? AND p.kind='sales'
    LEFT JOIN approved_deals d ON d.stage_id=s.id AND d.status='open' AND d.contact_id IN (SELECT ct.id FROM contacts ct WHERE company_id=? AND ${commercialContactSql('ct')})
    GROUP BY s.id ORDER BY s.local_position`, [companyId,companyId]);
  const recentActivities = all(`SELECT a.*, ct.name AS contact_name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS contact_display_name, ct.company, ct.phone, ct.profile_picture_url
    FROM activities a LEFT JOIN contacts ct ON ct.id=a.contact_id
    WHERE ct.company_id=? AND ${commercialContactSql('ct')} AND ${reportDateSql('a.created_at')} BETWEEN ? AND ? ORDER BY a.created_at DESC LIMIT 8`, [companyId,range.start,range.end]);
  const tasks = all(`SELECT t.*, ct.name AS contact_name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS contact_display_name, ct.company, u.name AS assigned_name
    FROM tasks t LEFT JOIN contacts ct ON ct.id=t.contact_id AND ct.company_id=t.company_id LEFT JOIN users u ON u.id=t.assigned_to
    WHERE t.company_id=? AND t.status='pending' AND ${internalTaskSql('t')} AND (t.contact_id IS NULL OR (ct.id IS NOT NULL AND ${commercialContactSql('ct')})) AND ${reportDateSql('COALESCE(t.due_at,t.created_at)')} BETWEEN ? AND ? ORDER BY t.due_at IS NULL,t.due_at,t.id LIMIT 8`, [companyId,range.start,range.end]);
  const trend = all(`WITH RECURSIVE dates(day) AS (
      SELECT date(:start) UNION ALL SELECT date(day,'+1 day') FROM dates WHERE day < date(:end)
    ), contact_totals AS (
      SELECT ${reportDateSql('created_at')} AS day, COUNT(*) AS total FROM contacts
      WHERE company_id=:companyId AND ${inboundLeadSql('contacts')} AND ${reportDateSql('created_at')} BETWEEN :start AND :end
      GROUP BY day
    ), message_totals AS (
      SELECT ${reportDateSql('m.created_at')} AS day,
        SUM(CASE WHEN m.direction='inbound' THEN 1 ELSE 0 END) AS inbound,
        SUM(CASE WHEN m.direction='outbound' THEN 1 ELSE 0 END) AS outbound
      FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id
      WHERE ct.company_id=:companyId AND ${commercialContactSql('ct')} AND ${reportDateSql('m.created_at')} BETWEEN :start AND :end AND ${reportMessageSql()}
      GROUP BY day
    ) SELECT dates.day, COALESCE(contact_totals.total,0) AS contacts,
      COALESCE(message_totals.inbound,0) AS inbound, COALESCE(message_totals.outbound,0) AS outbound
    FROM dates LEFT JOIN contact_totals USING(day) LEFT JOIN message_totals USING(day)
    ORDER BY dates.day`, {start:range.start,end:range.end,companyId});
  metrics.received_messages=trend.reduce((sum,item)=>sum+Number(item.inbound||0),0);
  metrics.sent_messages=trend.reduce((sum,item)=>sum+Number(item.outbound||0),0);
  metrics.active_days=trend.filter(item=>Number(item.inbound||0)+Number(item.outbound||0)>0).length;
  const lead_channels=all(`SELECT COALESCE(ls.name,CASE ct.source WHEN 'whatsapp' THEN 'WhatsApp' WHEN 'instagram' THEN 'Instagram' WHEN 'meta_ads' THEN 'Meta Ads' WHEN 'google_ads' THEN 'Google Ads' WHEN 'manual' THEN 'Cadastro manual' ELSE ct.source END,'Não informado') AS name,COUNT(*) AS count
    FROM contacts ct LEFT JOIN company_lead_sources ls ON ls.company_id=ct.company_id AND ls.id=(SELECT d.lead_source_id FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=ct.company_id WHERE d.contact_id=ct.id ORDER BY d.id DESC LIMIT 1)
    WHERE ct.company_id=? AND ${inboundLeadSql('ct')} AND ${reportDateSql('ct.created_at')} BETWEEN ? AND ? GROUP BY 1 ORDER BY 2 DESC,1`,[companyId,range.start,range.end]);
  const metricDetails = {
    sales_value_cents: all(`SELECT d.id,d.title,d.value_cents,d.closed_at,${contactNameSql('ct')} AS contact_name
      FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ct.company_id=? AND ${historicalSalesSql('d','ct')} AND d.status='won' AND d.currency='BRL' AND ${reportDateSql('d.closed_at')} BETWEEN ? AND ? ORDER BY d.closed_at DESC,d.id DESC LIMIT 20`,[companyId,range.start,range.end]),
    new_contacts: all(`SELECT id, name, company, source, created_at FROM contacts
      WHERE company_id=? AND ${inboundLeadSql('contacts')} AND ${reportDateSql('created_at')} BETWEEN ? AND ? ORDER BY created_at DESC LIMIT 6`, [companyId, range.start, range.end]),
    open_conversations: all(`SELECT c.id, ct.name, ct.company, c.last_message_at,
        (SELECT substr(m.content,1,300) FROM messages m WHERE m.conversation_id=c.id AND ${reportMessageSql()} ORDER BY julianday(m.created_at) DESC,m.id DESC LIMIT 1) AS last_message
      FROM conversations c JOIN contacts ct ON ct.id=c.contact_id
      WHERE ct.company_id=? AND ${commercialContactSql('ct')} AND c.status IN ('open','waiting') AND (${reportDateSql('c.created_at')} BETWEEN ? AND ? OR EXISTS(SELECT 1 FROM messages period_message WHERE period_message.conversation_id=c.id AND ${reportMessageSql('period_message')} AND ${reportDateSql('period_message.created_at')} BETWEEN ? AND ?)) ORDER BY c.last_message_at DESC LIMIT 6`, [companyId,range.start,range.end,range.start,range.end]),
    unanswered_conversations: all(`SELECT c.id, ct.name, ct.company, c.last_message_at,
        (SELECT substr(m.content,1,300) FROM messages m WHERE m.conversation_id=c.id AND ${reportMessageSql()} ORDER BY julianday(m.created_at) DESC,m.id DESC LIMIT 1) AS last_message
      FROM conversations c JOIN contacts ct ON ct.id=c.contact_id
      WHERE ct.company_id=? AND ${commercialContactSql('ct')} AND c.status IN ('open','waiting') AND
        (SELECT m.direction FROM messages m WHERE m.conversation_id=c.id AND ${reportMessageSql()} ORDER BY julianday(m.created_at) DESC,m.id DESC LIMIT 1)='inbound' AND (${reportDateSql('c.created_at')} BETWEEN ? AND ? OR EXISTS(SELECT 1 FROM messages period_message WHERE period_message.conversation_id=c.id AND ${reportMessageSql('period_message')} AND ${reportDateSql('period_message.created_at')} BETWEEN ? AND ?))
      ORDER BY c.last_message_at DESC LIMIT 6`, [companyId,range.start,range.end,range.start,range.end]),
    pending_tasks: tasks.slice(0,6),
    pipeline_value: all(`SELECT d.id, d.title, d.value_cents, d.created_at, ct.name AS contact_name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS contact_display_name,
        COALESCE(s.display_name,s.name) AS stage_name
      FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id
      WHERE ct.company_id=? AND ${commercialDealSql('d','ct')} AND d.status='open' ORDER BY d.created_at DESC LIMIT 6`, [companyId])
  };
  return { metrics, stages, recentActivities, tasks, conversations: conversationList(companyId, { limit: 5, report:true,range }), trend, range, metricDetails,lead_channels,loss_reasons:lossReasonMetrics(companyId,range) };
}

function conversationAgentAvailable(companyId){const config=get('SELECT enabled,autonomy_level FROM company_agent_config WHERE company_id=?',[companyId]);return Boolean(config&&config.enabled!==0&&config.autonomy_level>0);}

function getConversation(id, companyId, window = null, { includeSummary = true } = {}) {
  const conversation = conversationList(companyId, { id, limit: 1 })[0];
  if (!conversation) throw Object.assign(new Error('Conversa não encontrada'), { statusCode: 404 });
  const business=resolveWorkflowDeal(companyId,conversation.contact_id,id);conversation.workflow_deal_id=business?.id||null;if(business){const position=get('SELECT p.name AS pipeline_name,COALESCE(ps.display_name,s.display_name,s.name) AS stage_name FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=? WHERE s.id=?',[companyId,business.stage_id]);Object.assign(conversation,position,{deal_id:business.id,value_cents:business.value_cents,score:decorateDealScores(companyId,[business])[0].score});}
  const select=`SELECT m.*,u.name AS sender_name,u.avatar AS sender_avatar FROM messages m LEFT JOIN users u ON u.id=m.sender_id WHERE m.conversation_id=? AND COALESCE(m.type,'text')<>'reaction'`;
  const params=[id];if(window?.before){params.push(window.before);}
  const query=window?`SELECT * FROM (${select}${window.before?' AND m.id<?':''} ORDER BY m.id DESC LIMIT ?) ORDER BY datetime(created_at),id`:`${select} ORDER BY datetime(m.created_at),m.id`;
  if(window)params.push(window.limit);
  const messages=all(query,params).map(messageForClient);
  const oldest=messages.length?Math.min(...messages.map(m=>m.id)):null;
  const messagePage=window?{oldest_id:oldest,has_older:Boolean(oldest&&get("SELECT 1 FROM messages WHERE conversation_id=? AND id<? AND COALESCE(type,'text')<>'reaction' LIMIT 1",[id,oldest]))}:null;
  const tags = all('SELECT tag FROM contact_tags WHERE contact_id=? ORDER BY tag', [conversation.contact_id]).map(row => row.tag);
  const activities = all('SELECT * FROM activities WHERE conversation_id=? ORDER BY created_at DESC LIMIT 20', [id]);
  const schedules = all(`SELECT sm.* FROM scheduled_messages sm JOIN conversations c ON c.id=sm.conversation_id
    JOIN contacts ct ON ct.id=c.contact_id WHERE sm.conversation_id=? AND ct.company_id=? ORDER BY sm.send_at,sm.id`, [id,companyId])
    .map(item=>({...item,payload:asJson(item.payload,{})}));
  // The grounded summary already loads the same complete contact task list.
  // Reuse it instead of executing the relationship union a second time.
  return { ...conversation,...(includeSummary?contactSummaryFields(companyId,id):{}), chatbot_run:conversationChatbotState(companyId,id),agent_available:conversationAgentAvailable(companyId),rich_media_enabled:true, messages, tags, activities, schedules, ...(messagePage?{message_page:messagePage}:{}) };
}

export function readConversationPage(url, context) {
  guardPrivateRoute('GET',url.pathname,{},context);
  const conversationId=parseId(url.pathname.split('/').at(-1));
  if(url.searchParams.has('preview_message_id')){
    const id=parseId(url.searchParams.get('preview_message_id'));
    const {companyId,id:userId}=context.user;
    const row=get(`SELECT m.content,m.sender_type FROM conversations c JOIN contacts ct ON ct.id=c.contact_id
      JOIN messages m ON m.id=(SELECT recent.id FROM messages recent WHERE recent.conversation_id=c.id
        AND COALESCE(recent.type,'text')<>'reaction' ORDER BY julianday(recent.created_at) DESC,recent.id DESC LIMIT 1)
      WHERE c.id=? AND ct.company_id=? AND m.id=?`,[conversationId,companyId,id]);
    if(!row||id<=Number(inboxPreference(companyId,userId,conversationId).clear_before||0)||
        messagePreferences(companyId,userId,conversationId).hidden?.includes(id)){
      throw Object.assign(new Error('Mensagem não encontrada.'),{statusCode:404});
    }
    return row;
  }
  if(url.searchParams.get('contact_summary')==='1'){
    const companyId=context.user.companyId;
    if(!get('SELECT 1 FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId])){
      throw Object.assign(new Error('Conversa não encontrada.'),{statusCode:404});
    }
    return contactSummaryFields(companyId,conversationId);
  }
  let window=null;
  if(url.searchParams.has('message_limit')){
    const limit=Number(url.searchParams.get('message_limit'));
    if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw Object.assign(Error('Limite de mensagens inválido.'),{statusCode:400});
    window={limit,before:url.searchParams.has('before_id')?parseId(url.searchParams.get('before_id')):null};
  }
  return {...getConversation(conversationId,context.user.companyId,window,{includeSummary:url.searchParams.get('with_summary')!=='0'}),inbox_preferences:inboxPreference(context.user.companyId,context.user.id,conversationId),message_preferences:messagePreferences(context.user.companyId,context.user.id,conversationId)};
}

export function prepareConversationTextDelivery(companyId,user,conversationId,body){
  const conversation=get(`SELECT c.id,ct.phone,ct.whatsapp_id,EXISTS(SELECT 1 FROM instagram_bindings ib WHERE ib.conversation_id=c.id AND ib.company_id=ct.company_id) AS instagram
    FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?`,[conversationId,companyId]);
  if(!conversation)throw Object.assign(new Error('Conversa não encontrada'),{statusCode:404});
  if(typeof body?.content!=='string'||!body.content.trim())throw Object.assign(new Error('A mensagem não pode estar vazia'),{statusCode:400});
  if(body.content.length>4096)throw Object.assign(new Error('Use até 4.096 caracteres.'),{statusCode:400});
  const reply=replyContext(companyId,conversationId,body.reply_to_id);
  if(reply&&conversation.instagram)throw Object.assign(new Error('Resposta vinculada disponível no WhatsApp.'),{statusCode:409});
  const content=appendHumanSignature(companyId,user.id,body.content,conversationId);
  if(content.length>4096)throw Object.assign(new Error('A mensagem com assinatura deve ter até 4.096 caracteres.'),{statusCode:400});
  const send=conversation.instagram?prepareInstagramTextDelivery(companyId,conversationId,content):prepareWhatsAppTextDelivery(whatsappRecipient(conversation),content,companyId,{conversationId,replyTo:reply?.message_id});
  return {companyId,userId:user.id,senderAvatar:user.avatar,conversationId,content,reply,send};
}
export function finishConversationTextDelivery(input,sent){
  return transaction(()=>{
    const owned=get('SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[input.conversationId,input.companyId]);
    if(!owned)throw Object.assign(new Error('Envio aceito; a conversa não está mais disponível. Confira o WhatsApp antes de reenviar.'),{statusCode:409});
    const previous=get('SELECT * FROM messages WHERE whatsapp_message_id=?',[sent.id]);
    if(previous&&previous.conversation_id!==input.conversationId)throw Object.assign(new Error('Identificador de mensagem associado a outra conversa.'),{statusCode:409});
    const receipt=takeTextReceipt(input.companyId,sent.id),metadata={...asJson(previous?.metadata,{}),simulated:sent.simulated,provider:sent.provider||'whatsapp',...(input.reply?{reply:input.reply}:{}),...(receipt?.times?{delivery_times:receipt.times}:{}),...(receipt?.error?{delivery_error:receipt.error}:{})};
    const rank={queued:0,sent:1,delivered:2,read:3,failed:4},status=[sent.status,previous?.status,receipt?.status].filter(Boolean).sort((a,b)=>(rank[b]||0)-(rank[a]||0))[0];
    let id=previous?.id;
    if(id)run("UPDATE messages SET sender_type='human',sender_id=?,content=?,status=?,metadata=? WHERE id=?",[input.userId,input.content,status,JSON.stringify(metadata),id]);
    else id=Number(run(`INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,sender_id,content,status,metadata) VALUES (?,?,'outbound','human',?,?,?,?)`,[input.conversationId,sent.id,input.userId,input.content,status,JSON.stringify(metadata)]).lastInsertRowid);
    const mode=recordAgentHumanIntervention(input.companyId,input.conversationId);
    run("UPDATE conversations SET mode=?,unread_count=0,last_message_at=?,updated_at=? WHERE id=?",[mode,now(),now(),input.conversationId]);
    return {...sent,status,provider_message_id:sent.id,id,message:{...get('SELECT * FROM messages WHERE id=?',[id]),sender_avatar:input.senderAvatar,metadata}};
  });
}

export function prepareConversationAttachmentDelivery(companyId,user,conversationId,body){
  guardPrivateRoute('POST',`/api/conversations/${conversationId}/attachments`,body,{user});
  enforceActionPermissions('POST',`/api/conversations/${conversationId}/attachments`,body,{user});
  const conversation=get('SELECT c.id,ct.phone,ct.whatsapp_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,companyId]);
  if(!conversation)throw Object.assign(new Error('Conversa não encontrada'),{statusCode:404});
  const media=validateChatAttachment(body);
  return {companyId,userId:user.id,conversationId,media,send:prepareWhatsAppMediaDelivery(whatsappRecipient(conversation),media,companyId,{conversationId})};
}
export function finishConversationAttachmentDelivery(input,sent){
  return transaction(()=>{
    if(!get('SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[input.conversationId,input.companyId]))throw Object.assign(new Error('Envio aceito; a conversa não está mais disponível. Confira o WhatsApp antes de reenviar.'),{statusCode:409});
    const previous=get('SELECT * FROM messages WHERE whatsapp_message_id=?',[sent.id]);
    if(previous&&previous.conversation_id!==input.conversationId)throw Object.assign(new Error('Identificador de mensagem associado a outra conversa.'),{statusCode:409});
    const media=input.media,receipt=takeTextReceipt(input.companyId,sent.id),metadata={...asJson(previous?.metadata,{}),simulated:sent.simulated,attachment:{type:media.type,mime_type:media.mime,filename:media.filename,caption:media.caption,data:`data:${media.mime};base64,${media.base64}`},...(receipt?.times?{delivery_times:receipt.times}:{}),...(receipt?.error?{delivery_error:receipt.error}:{})};
    const rank={queued:0,sent:1,delivered:2,read:3,failed:4},status=[sent.status,previous?.status,receipt?.status].filter(Boolean).sort((a,b)=>(rank[b]||0)-(rank[a]||0))[0];
    let id=previous?.id;
    if(id)run("UPDATE messages SET sender_type='human',sender_id=?,type=?,content=?,status=?,metadata=? WHERE id=?",[input.userId,media.type,media.caption||media.filename,status,JSON.stringify(metadata),id]);
    else id=Number(run("INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,sender_id,type,content,status,metadata) VALUES (?,?,'outbound','human',?,?,?,?,?)",[input.conversationId,sent.id,input.userId,media.type,media.caption||media.filename,status,JSON.stringify(metadata)]).lastInsertRowid);
    const mode=recordAgentHumanIntervention(input.companyId,input.conversationId);
    run("UPDATE conversations SET mode=?,unread_count=0,last_message_at=?,updated_at=? WHERE id=?",[mode,now(),now(),input.conversationId]);
    const message=get('SELECT m.id,m.conversation_id,m.whatsapp_message_id,m.direction,m.sender_type,m.sender_id,m.type,m.content,m.status,m.created_at,u.name AS sender_name,u.avatar AS sender_avatar FROM messages m LEFT JOIN users u ON u.id=m.sender_id WHERE m.id=?',[id]);
    message.metadata=metadata;
    return {...sent,status,provider_message_id:sent.id,id,message:messageForClient(message)};
  });
}

export async function processScheduledMessages(companyId = null, { inboundResult = null, withDatabase = null, recordHealth = true } = {}) {
  const deadline=Date.now()+90_000;
  // Each phase owns a short database reservation. The provider request runs
  // between phases, so a slow WhatsApp API cannot block the whole CRM.
  const phase=withDatabase || (async callback=>{
    const result=await callback();
    await persistDatabaseSnapshot(databasePath,db);
    return result;
  });
  const {sales,due}=await phase(()=>{
    const sales=processSalesAutomation({companyId});
    run(`UPDATE scheduled_messages SET status='failed',last_error='Execução interrompida; confira o envio antes de tentar novamente.'
      WHERE status='scheduled' AND claimed_at IS NOT NULL AND datetime(claimed_at)<datetime('now','-10 minutes') AND conversation_id IN
      (SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE (? IS NULL OR ct.company_id=?))`,[companyId,companyId]);
    const companyFilter=companyId?'AND ct.company_id=?':'';
    const due=all(`SELECT sm.*,c.contact_id,ct.company_id,ct.phone,ct.whatsapp_id FROM scheduled_messages sm
      JOIN conversations c ON c.id=sm.conversation_id JOIN contacts ct ON ct.id=c.contact_id
      WHERE sm.status='scheduled' AND sm.claimed_at IS NULL AND datetime(sm.send_at)<=datetime('now') ${companyFilter}
      ORDER BY sm.send_at,sm.id LIMIT 50`,companyId?[companyId]:[]);
    return {sales,due};
  });
  const results=[];
  for(const item of due){
    if(Date.now()+25_000>deadline)break;
    const payload=asJson(item.payload,{});const content=String(payload.content||'').trim();
    const prepared=await phase(()=>{
      if(payload.kind==='workflow'&&!get(`SELECT 1 FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id AND s.company_id=ct.company_id JOIN workflow_stage_policies sp ON sp.stage_id=d.stage_id AND sp.company_id=ct.company_id JOIN workflow_pipeline_policies w ON w.pipeline_id=s.pipeline_id AND w.company_id=ct.company_id JOIN workflow_stage_history h ON h.id=? AND h.company_id=ct.company_id AND h.deal_uuid=d.workflow_uuid AND h.to_stage_id=d.stage_id WHERE d.id=? AND d.workflow_version=? AND d.contact_id=? AND ct.company_id=? AND (?='' OR d.workflow_uuid=?) AND w.enabled=1 AND json_extract(sp.config,'$.ai_enabled')=1 AND json_extract(sp.config,'$.ai_can_reply')=1`,[Number(payload.workflow_history_id)||0,Number(payload.deal_id)||0,Number(payload.deal_version)||0,item.contact_id,item.company_id,String(payload.deal_uuid||''),String(payload.deal_uuid||'')])){
        const reason='O negócio foi retirado do funil, alterado ou não permite mais esta automação.';
        const cancelled=run("UPDATE scheduled_messages SET status='cancelled',last_error=?,payload=? WHERE id=? AND status='scheduled' AND claimed_at IS NULL",[reason,JSON.stringify({...payload,cancel_reason:'workflow_ineligible',skipped_at:now()}),item.id]);
        if(cancelled.changes)run("UPDATE workflow_action_runs SET status='skipped',last_error=?,result=json_set(CASE WHEN json_valid(result) THEN result ELSE '{}' END,'$.dispatch_status','skipped','$.dispatch_reason',?),completed_at=? WHERE company_id=? AND history_id=? AND json_extract(CASE WHEN json_valid(result) THEN result ELSE '{}' END,'$.scheduled_message_id')=?",[reason,reason,now(),item.company_id,Number(payload.workflow_history_id)||0,item.id]);
        return null;
      }
      if(payload.automatic && (companyAgentConfig(item.company_id).enabled===0||get('SELECT mode FROM conversations WHERE id=?',[item.conversation_id])?.mode!=='autopilot'||!workflowReplyAllowed(item.company_id,item.conversation_id))){
        run("UPDATE scheduled_messages SET status='cancelled' WHERE id=? AND status='scheduled' AND claimed_at IS NULL",[item.id]);
        return null;
      }
      if(!content){run("UPDATE scheduled_messages SET status='failed' WHERE id=? AND status='scheduled'",[item.id]);return {invalid:true};}
      const claim=run("UPDATE scheduled_messages SET claimed_at=?,attempts=attempts+1 WHERE id=? AND status='scheduled' AND claimed_at IS NULL",[now(),item.id]);
      if(!claim.changes)return null;
      const signedContent=appendHumanSignature(item.company_id,payload.created_by,content,item.conversation_id);
      const template=item.template_id?get("SELECT * FROM message_templates WHERE id=? AND company_id=? AND source='meta' AND status='approved'",[item.template_id,item.company_id]):null;
      return {signedContent,template};
    });
    if(!prepared)continue;
    if(prepared.invalid){results.push({id:item.id,status:'failed'});continue;}
    try{
      let sent;
      if(item.template_id){
        const template=prepared.template;
        if(!template)throw Object.assign(new Error('Modelo aprovado não encontrado para esta empresa.'),{retryable:false});
        sent=await sendWhatsAppTemplate(whatsappRecipient(item),{name:template.provider_name||template.meta_name,language:template.language,variables:payload.variables||[]},item.company_id,{conversationId:item.conversation_id});
      }else sent=await sendWhatsAppText(whatsappRecipient(item),prepared.signedContent,item.company_id,{conversationId:item.conversation_id});
      const recorded=await phase(()=>{
      const claimed=run("UPDATE scheduled_messages SET status='sent' WHERE id=? AND status='scheduled'",[item.id]);
      if(!claimed.changes)return false;
      run(`INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,sender_id,content,status,metadata)
        VALUES (?,?,'outbound','system',?,?,?,?)`,[item.conversation_id,sent.id,payload.created_by||null,prepared.signedContent,sent.status,JSON.stringify({scheduled_message_id:item.id,kind:payload.kind||'followup',simulated:sent.simulated})]);
      run('UPDATE conversations SET last_message_at=?,updated_at=? WHERE id=?',[now(),now(),item.conversation_id]);
      return true;
      });
      results.push({id:item.id,status:recorded?(sent.simulated?'simulated':'sent'):'unconfirmed'});
    }catch(error){
      const retry=error.retryable===true && item.attempts+1<3;
      await phase(()=>{
      run("UPDATE scheduled_messages SET status=?,claimed_at=NULL,send_at=?,last_error=?,payload=? WHERE id=? AND status='scheduled'",
        [retry?'scheduled':'failed',retry?new Date(Date.now()+60_000*2**item.attempts).toISOString():item.send_at,String(error.message).slice(0,500),JSON.stringify({...payload,error:String(error.message||error).slice(0,300)}),item.id]);
      });
      results.push({id:item.id,status:retry?'retry_scheduled':'failed',error:error.message});
    }
  }
  // O executor HTTP pode processar a fila da IA em fases com reservas curtas.
  const inbound=inboundResult||await processPendingInboundMessages(companyId,null,deadline);
  const cadences=await processCadences(companyId,deadline,withDatabase);
  const result={sales,processed:results.length+cadences.processed+inbound.processed,sent:results.filter(item=>item.status==='sent').length+cadences.sent,simulated:results.filter(item=>item.status==='simulated').length,created:cadences.created,failed:results.filter(item=>item.status==='failed').length+cadences.failed+inbound.failed,results,cadences,inbound};
  if(companyId===null&&recordHealth)await phase(()=>run('INSERT INTO automation_health(id,last_run_at,result) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET last_run_at=excluded.last_run_at,result=excluded.result',[now(),JSON.stringify({processed:result.processed,failed:result.failed})]));
  return result;
}

function automationStatus(companyId) {
  const health=get('SELECT last_run_at FROM automation_health WHERE id=1');
  return {last_run_at:health?.last_run_at||null,healthy:Boolean(health?.last_run_at && Date.now()-new Date(health.last_run_at).getTime()<15*60_000),
    inbound:all(`SELECT j.status,COUNT(*) AS count FROM inbound_agent_jobs j JOIN conversations c ON c.id=j.conversation_id
      JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=? GROUP BY j.status`,[companyId]),
    scheduled:all(`SELECT sm.status,COUNT(*) AS count FROM scheduled_messages sm JOIN conversations c ON c.id=sm.conversation_id
      JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=? GROUP BY sm.status`,[companyId]),
    failures:all(`SELECT 'inbound' AS kind,j.message_id AS id,ct.name,j.error FROM inbound_agent_jobs j JOIN conversations c ON c.id=j.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=? AND j.status='failed'
      UNION ALL SELECT 'scheduled',sm.id,ct.name,sm.last_error FROM scheduled_messages sm JOIN conversations c ON c.id=sm.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=? AND sm.status='failed' LIMIT 20`,[companyId,companyId])};
}

function createInbound(input) {
  const started=performance.now();return transaction(()=>{const result=persistInbound(input);revenueMetric(input.companyId||1,'webhook_ingestion_latency',performance.now()-started);return result;});
}

function persistInbound({ phone, name, content, whatsappId, externalId, timestamp = now(), type = 'text', profilePictureUrl = null, audioData = null, audioMetadata = null, companyId = 1, phoneNumberId = '', referral = null }) {
  if (!phone || !content) throw Object.assign(new Error('Telefone e mensagem são obrigatórios'), { statusCode: 400 });
  const optedOut=/^(?:pare|parar|sair|stop|cancelar mensagens)$|n[aã]o (?:quero|desejo) (?:mais )?receber|pare de (?:me )?enviar/i.test(String(content).trim());
  phone = normalizedPhone(phone);
  const windowUntil=new Date(Math.min(Date.now(),new Date(timestamp).getTime())+24*3_600_000).toISOString();
  const phoneDigits = phone.replace(/\D/g, '');
  let contact = get(`SELECT * FROM contacts WHERE company_id=? AND (whatsapp_id=? OR replace(replace(replace(replace(replace(phone,'+',''),' ',''),'-',''),'(',''),')','')=?) LIMIT 1`, [companyId, whatsappId || phoneDigits, phoneDigits]);
  if (!contact) {
    const result = run(`INSERT INTO contacts (company_id, phone, whatsapp_id, name, consent_status, last_seen_at, profile_picture_url)
      VALUES (?, ?, ?, ?, 'unknown', ?, ?)`, [companyId, phone, whatsappId || phoneDigits, name || 'Novo contato', timestamp, profilePictureUrl]);
    contact = get('SELECT * FROM contacts WHERE id=?', [Number(result.lastInsertRowid)]);
  } else {
    run(`UPDATE contacts SET name=CASE WHEN name='Novo contato' THEN ? ELSE name END,
      whatsapp_id=COALESCE(whatsapp_id, ?), profile_picture_url=COALESCE(?,profile_picture_url), last_seen_at=?, updated_at=? WHERE id=?`,
    [name || contact.name, whatsappId || phoneDigits, profilePictureUrl, timestamp, now(), contact.id]);
  }
  const profileName=String(name||'').trim().slice(0,200);
  if(profileName&&profileName!=='Novo contato')run('UPDATE contacts SET whatsapp_profile_name=? WHERE id=? AND company_id=?',[profileName,contact.id,companyId]);
  if(optedOut)run("UPDATE contacts SET consent_status='revoked',updated_at=? WHERE id=?",[now(),contact.id]);

  let conversation = get(`SELECT * FROM conversations WHERE contact_id=? AND status!='closed' ORDER BY id DESC LIMIT 1`, [contact.id]);
  const isNewConversation=!conversation;
  if (!conversation) {
    const owner = existingLeadOwner(contact.id,companyId);
    const result = run(`INSERT INTO conversations
      (contact_id, assigned_to, status, mode, customer_window_until, unread_count, last_message_at)
      VALUES (?, ?, 'open', ?, ?, 1, ?)`, [contact.id, owner?.id||null, Number(companyAgentConfig(companyId).autonomy_level)===0?'human':'autopilot', windowUntil, timestamp]);
    conversation = get('SELECT * FROM conversations WHERE id=?', [Number(result.lastInsertRowid)]);
  }

  const duplicate = externalId ? get('SELECT id,conversation_id FROM messages WHERE whatsapp_message_id=?', [externalId]) : null;
  if (duplicate) {
    revenueMetric(companyId,'duplicate_events');
    if(duplicate.conversation_id!==conversation.id)throw Object.assign(new Error('Identificador de mensagem já associado a outra conversa.'),{statusCode:409});
    queueInboundMessage(conversation.id,duplicate.id);
    return { conversation, contact, messageId: duplicate.id, duplicate: true };
  }
  const result = run(`INSERT INTO messages
    (conversation_id, whatsapp_message_id, direction, sender_type, type, content, status, created_at)
    VALUES (?, ?, 'inbound', 'contact', ?, ?, 'received', ?)`,
  [conversation.id, externalId || `sim-${Date.now()}`, type, content, timestamp]);
  if (audioData||phoneNumberId||audioMetadata) run('UPDATE messages SET metadata=? WHERE id=?', [JSON.stringify({ ...(audioData?{audio_data:audioData,transcribed:!content.startsWith('[Áudio sem transcrição]')}:{}),...(phoneNumberId?{phone_number_id:phoneNumberId}:{}),...(audioMetadata||{}) }), Number(result.lastInsertRowid)]);
  run(`UPDATE conversations SET status='open', unread_count=unread_count+1,
    customer_window_until=?, last_message_at=?, updated_at=? WHERE id=?`,
  [windowUntil, timestamp, now(), conversation.id]);
  let createdInboundDealId=null;
  // Capturing a lead is independent of whether the SDR is allowed to respond.
  if(contactType(contact)==='customer')reconcileContactLifecycle(companyId,contact.id);
  if (canCreateInboundDeal(contact.id,companyId) && !optedOut && contact.consent_status !== 'revoked' && !get('SELECT id FROM deals WHERE contact_id=? LIMIT 1',[contact.id])) {
    ensureCompanyPipelines(companyId);
    const stage=inboundWhatsAppStage(companyId,phoneNumberId);
    if(stage){
      const freshContact=get('SELECT * FROM contacts WHERE id=? AND company_id=?',[contact.id,companyId]);
      const dealId=Number(run('INSERT INTO deals(contact_id,stage_id,owner_id,title,score) VALUES (?,?,?,?,0)',
        [contact.id,stage.id,null,defaultDealTitle(freshContact)]).lastInsertRowid);
      createdInboundDealId=dealId;
      run(`INSERT INTO activities(contact_id,deal_id,actor_type,action,description)
        VALUES (?,?,'system','whatsapp_lead_received','Lead recebido pelo WhatsApp e adicionado ao funil.')`,[contact.id,dealId]);
      recordAttribution({companyId,contactId:contact.id,dealId,eventType:'first_touch',source:'whatsapp',medium:'messaging',destination:'Funil de vendas · entrada'});
      refreshContactLeadScores(contact.id);recalculateContactQualification(contact.id);
    }
  }
  const latestDeal=resolveWorkflowDeal(companyId,contact.id,conversation.id);if(latestDeal&&!get('SELECT 1 FROM workflow_conversation_deals WHERE company_id=? AND conversation_id=? AND is_primary=1',[companyId,conversation.id]))bindWorkflowDeal(companyId,conversation.id,latestDeal.id);if(latestDeal&&!latestDeal.lead_source_id&&!get('SELECT lead_source_manual FROM deals WHERE id=?',[latestDeal.id]).lead_source_manual){const source=sourceByCode(companyId,'whatsapp');if(source)run('UPDATE deals SET lead_source_id=? WHERE id=?',[source.id,latestDeal.id]);}
  captureLeadEvidence({companyId,contactId:contact.id,dealId:latestDeal?.id||null,content,referral,messageId:externalId||null});
  if(createdInboundDealId)distributeInboundLead({companyId,dealId:createdInboundDealId,conversationId:conversation.id,messageId:Number(result.lastInsertRowid)});
  processSalesAutomation({companyId});
  Object.assign(conversation,get('SELECT * FROM conversations WHERE id=?',[conversation.id]));
  recordRevenueConversation(companyId,contact.id,conversation.id);
  const delay=Math.max(0,(Date.now()-Date.parse(timestamp))/1000);if(externalId)run('INSERT OR IGNORE INTO revenue_webhook_receipts(company_id,provider_message_id,phone_number_id,contact_id,delay_seconds) VALUES(?,?,?,?,?)',[companyId,externalId,phoneNumberId,contact.id,delay]);revenueMetric(companyId,'provider_webhook_delay',delay);
  stopCadencesForContact(companyId,contact.id,'reply_received',true);
  run("UPDATE scheduled_messages SET status='cancelled' WHERE conversation_id=? AND status='scheduled' AND claimed_at IS NULL AND json_extract(payload,'$.automatic')=1",[conversation.id]);
  const chatbot=onChatbotInbound({companyId,conversationId:conversation.id,messageId:Number(result.lastInsertRowid),phoneNumberId,isNewConversation});
  queueChannelIntelligence(companyId,conversation.id);
  return { conversation, contact, messageId: Number(result.lastInsertRowid), duplicate: false,chatbot };
}

function syncWhatsAppContact(event, companyId) {
  // Contact synchronization must never create conversations or trigger the agent.
  if (event.action === 'remove') return { kind:'contact', skipped:true };
  const digits = String(event.from || '').replace(/\D/g, '');
  if (!/^\d{7,15}$/.test(digits)) return { kind:'contact', skipped:true };
  const existing = get(`SELECT id,name FROM contacts WHERE company_id=? AND
    (whatsapp_id=? OR replace(replace(replace(replace(replace(phone,'+',''),' ',''),'-',''),'(',''),')','')=?) LIMIT 1`, [companyId,digits,digits]);
  const name = String(event.contactName || '').trim().slice(0,120);
  if (existing) {
    run(`UPDATE contacts SET name=CASE WHEN name IN ('Novo contato','Contato do WhatsApp','') THEN ? ELSE name END,
      whatsapp_id=COALESCE(whatsapp_id,?),profile_picture_url=COALESCE(?,profile_picture_url),updated_at=? WHERE id=? AND company_id=?`,
      [name || existing.name,digits,event.profilePictureUrl,now(),existing.id,companyId]);
    if(name)run('UPDATE contacts SET whatsapp_profile_name=? WHERE id=? AND company_id=?',[name,existing.id,companyId]);
    return {kind:'contact',contactId:existing.id};
  }
  const result=run(`INSERT INTO contacts (company_id,phone,whatsapp_id,name,consent_status,profile_picture_url)
    VALUES (?,?,?,?,'unknown',?)`,[companyId,`+${digits}`,digits,name || 'Novo contato',event.profilePictureUrl]);
  if(name)run('UPDATE contacts SET whatsapp_profile_name=? WHERE id=? AND company_id=?',[name,Number(result.lastInsertRowid),companyId]);
  return {kind:'contact',contactId:Number(result.lastInsertRowid)};
}

async function processWebhook(payload, {resolveCompany = companyForMetaIdentifiers,deferAgent=false,onAgentQueued=null} = {}) {
  const events = extractWebhookEvents(payload);
  // Resolve the whole batch before its first write. A private callback must
  // reject a foreign number without partially ingesting earlier changes.
  const companies=events.map(event=>{const company=resolveCompany(event);if(!company)throw Object.assign(new Error('Webhook recebido para um número oficial não associado a nenhuma empresa da Atenva.'),{statusCode:400});return company;});
  const outcomes = [];
  for (const [eventIndex,event] of events.entries()) {
    const companyId=companies[eventIndex];
    if (event.kind === 'echo') { outcomes.push(persistWhatsAppEcho(event,companyId)); continue; }
    if (event.kind === 'contact') { outcomes.push(syncWhatsAppContact(event,companyId)); continue; }
    if (event.kind === 'status') {
      const mapped = event.status==='played'?'read':['sent', 'delivered', 'read', 'failed'].includes(event.status) ? event.status : 'sent';
      bufferAudioReceipt(companyId,event,mapped);
      bufferTextReceipt(companyId,event,mapped);
      run(`UPDATE messages SET status=? WHERE whatsapp_message_id=? AND conversation_id IN
        (SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=?)`, [mapped, event.externalId,companyId]);
      const timestamp=Number(event.raw?.timestamp);if(Number.isFinite(timestamp)&&timestamp>0&&timestamp<8640000000000)run(`UPDATE messages SET metadata=json_set(COALESCE(metadata,'{}'),?,?) WHERE whatsapp_message_id=? AND conversation_id IN (SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=?)`,[`$.delivery_times.${event.status==='played'?'played':mapped}`,new Date(timestamp*1000).toISOString(),event.externalId,companyId]);
      if(mapped==='failed'&&event.raw?.errors?.length){const reason=event.raw.errors[0];run(`UPDATE messages SET metadata=json_set(COALESCE(metadata,'{}'),'$.delivery_error',?) WHERE whatsapp_message_id=? AND conversation_id IN (SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=?)`,[JSON.stringify({code:reason.code||null,message:String(reason.error_data?.details||reason.message||reason.title||'Falha no envio').slice(0,500)}),event.externalId,companyId]);}
      updateCampaignDelivery(event.externalId, mapped, companyId);
      outcomes.push({ kind: 'status', id: event.externalId, status: mapped });
      continue;
    }
    if(event.type==='reaction'){outcomes.push(persistWhatsAppReaction(event,companyId));continue;}
    if(previouslyReceived(event,companyId)){revenueMetric(companyId,'duplicate_events');outcomes.push({kind:'duplicate',id:event.externalId});continue;}
    // O recebimento HTTP apenas persiste os dados necessários à transcrição.
    // Downloads e Whisper são executados pelo job, sem bloquear o banco.
    let media=null;if(!deferAgent&&event.type==='audio'&&event.mediaId)try{media=await downloadWhatsAppMedia(event.mediaId,companyId,event.phoneNumberId);}catch{}
    const audioBase64=media?.base64||event.audioBase64;const audioMimeType=media?.mimeType||event.audioMimeType;
    const pendingAudio=deferAgent&&event.type==='audio';
    const audioContent = pendingAudio ? '[Áudio em processamento] Transcrição pendente.' : await inboundAudioText(audioBase64,audioMimeType,event.type==='audio'&&!audioBase64?'[Áudio sem transcrição] A equipe deve ouvir esta mensagem no WhatsApp.':event.content);
    const incoming = createInbound({
      phone: `+${event.from}`,
      whatsappId: event.from,
      name: event.contactName,
      content: audioContent,
      referral:event.raw?.referral||null,
      externalId: event.externalId,
      timestamp: event.timestamp,
      type: event.type,
      profilePictureUrl: event.profilePictureUrl,
      audioData: audioBase64 ? `data:${audioMimeType};base64,${audioBase64}` : null,
      audioMetadata: {
        ...(event.interactiveReply?{interactive_reply:event.interactiveReply}:{}),
        ...(event.replyTo?{reply_to_provider_id:event.replyTo}:{}),
        ...(event.type==='audio'?{voice_note:event.raw?.audio?.voice===true}:{}),
        ...(event.raw?.context?.id?{reply:(()=>{const replied=get(`SELECT m.id,m.content FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE m.whatsapp_message_id=? AND ct.company_id=? AND (ct.whatsapp_id=? OR replace(ct.phone,'+','')=?)`,[event.raw.context.id,companyId,event.from,event.from]);return replied?{local_id:replied.id,content:String(replied.content).slice(0,500),sender:'Mensagem anterior'}:null;})()}:{}),
        ...(pendingAudio?{audio_pending:true,audio_media_id:event.mediaId||null,audio_mime_type:event.raw?.audio?.mime_type||'audio/ogg'}:{}),
        ...(['audio','image','sticker','video','document'].includes(event.type)&&event.mediaId?{
          provider:'meta',
          media:{type:event.type,id:event.mediaId,mime_type:event.raw?.[event.type]?.mime_type,
            caption:String(event.raw?.[event.type]?.caption||'').slice(0,2000),filename:String(event.raw?.[event.type]?.filename||'').slice(0,200)}
        }:{}),
        ...(event.type==='unsupported'?{unsupported_type:String(event.raw?.unsupported?.type||''),provider_error_codes:(event.raw?.errors||[]).map(error=>String(error.code)).slice(0,5)}:{})
      },
      companyId,phoneNumberId:event.phoneNumberId
    });
    if (!incoming.duplicate) {
      if(incoming.chatbot?.handled){
        onAgentQueued?.({companyId,conversationId:incoming.conversation.id,messageId:incoming.messageId,chatbot:true});
        outcomes.push({kind:'message',conversationId:incoming.conversation.id,agent:{status:'chatbot'}});
        continue;
      }
      const queued=queueInboundMessage(incoming.conversation.id,incoming.messageId);
      if(!queued){
        outcomes.push({kind:'message',conversationId:incoming.conversation.id,agent:{status:'skipped'}});
        continue;
      }
      if(deferAgent){
        onAgentQueued?.({companyId,conversationId:incoming.conversation.id,messageId:incoming.messageId,nextAttemptAt:get('SELECT next_attempt_at FROM inbound_agent_jobs WHERE message_id=?',[incoming.messageId])?.next_attempt_at});
        outcomes.push({kind:'message',conversationId:incoming.conversation.id,agent:{status:'queued'}});
      }else{
        const result = await processPendingInboundMessages(companyId,incoming.messageId);
        outcomes.push({ kind: 'message', conversationId: incoming.conversation.id, agent: result });
      }
    }
  }
  return outcomes;
}

function metaLeadFields(fieldData=[]) {
  const fields={};
  for(const item of fieldData||[]){const key=String(item.name||'').trim().toLowerCase();const value=Array.isArray(item.values)?item.values.join(', '):String(item.value||'');if(key)fields[key]=value.trim();}
  return fields;
}

async function processMetaLeadWebhook(payload, expectedCompanyId = null) {
  const outcomes=[];
  for(const entry of payload?.entry||[]){
    const pageId=String(entry.id||'');
    for(const change of entry.changes||[]){
      if(change.field!=='leadgen'||!change.value?.leadgen_id)continue;
      const leadgenId=String(change.value.leadgen_id);
      const externalId=`meta-lead:${leadgenId}`;
      const previous=get('SELECT status FROM webhook_events WHERE external_id=?',[externalId]);
      if(previous?.status==='processed'){outcomes.push({leadgenId,duplicate:true});continue;}
      run(`INSERT INTO webhook_events(provider,external_id,event_type,payload,status) VALUES ('meta',?,'leadgen',?,'received')
        ON CONFLICT(external_id) DO UPDATE SET payload=excluded.payload,status='received'`,[externalId,JSON.stringify({entry,change})]);
      try{
        const companyId=companyForMetaPage(pageId);
        if(!companyId)throw Object.assign(new Error('Página Meta não associada a nenhuma empresa da Atenva.'),{statusCode:400});
        if(expectedCompanyId!==null&&Number(companyId)!==Number(expectedCompanyId))throw Object.assign(new Error('A página não pertence à empresa desta sessão.'),{statusCode:403});
        const lead=await fetchMetaLead(companyId,pageId,leadgenId);
        const outcome=transaction(() => {
        const fields=metaLeadFields(lead.field_data);
        const first=fields.first_name||fields.primeiro_nome||'';const last=fields.last_name||fields.sobrenome||'';
        const name=(fields.full_name||fields.nome_completo||`${first} ${last}`.trim()||`Lead Meta ${leadgenId.slice(-6)}`).slice(0,120);
        const email=(fields.email||fields.email_address||'').slice(0,160)||null;
        const rawPhone=fields.phone_number||fields.phone||fields.telefone||'';
        let phone=null;try{if(rawPhone)phone=normalizedPhone(rawPhone);}catch{}
        let contact=(phone?get('SELECT * FROM contacts WHERE company_id=? AND phone=?',[companyId,phone]):null)||(email?get('SELECT * FROM contacts WHERE company_id=? AND lower(email)=lower(?)',[companyId,email]):null);
        const company=(fields.company_name||fields.company||fields.empresa||'').slice(0,120)||null;
        const custom={meta_lead_id:leadgenId,meta_form_id:lead.form_id||change.value.form_id||null,meta_campaign_id:lead.campaign_id||null,meta_campaign_name:lead.campaign_name||null,meta_adset_id:lead.adset_id||null,meta_adset_name:lead.adset_name||null,meta_ad_id:lead.ad_id||null,meta_ad_name:lead.ad_name||null,meta_platform:lead.platform||null,meta_fields:fields};
        if(!contact){
          const globallyUsed=phone&&get('SELECT 1 FROM contacts WHERE phone=?',[phone]);
          const storedPhone=phone&&!globallyUsed?phone:`meta-lead:${companyId}:${leadgenId}`;
          if(phone&&globallyUsed)custom.lead_phone=phone;
          const created=run(`INSERT INTO contacts(company_id,phone,name,email,company,source,consent_status,custom_fields,updated_at)
            VALUES (?,?,?,?,?,'meta_ads','unknown',?,?)`,[companyId,storedPhone,name,email,company,JSON.stringify(custom),now()]);
          contact=get('SELECT * FROM contacts WHERE id=?',[Number(created.lastInsertRowid)]);
        }else{
          run(`UPDATE contacts SET name=CASE WHEN name='Novo contato' THEN ? ELSE name END,email=COALESCE(email,?),company=COALESCE(company,?),source='meta_ads',custom_fields=?,updated_at=? WHERE id=?`,[name,email,company,JSON.stringify({...asJson(contact.custom_fields,{}),...custom}),now(),contact.id]);
        }
        for(const tag of ['Meta Ads',lead.campaign_name,lead.ad_name].map(value=>String(value||'').trim().slice(0,60)).filter(Boolean))run('INSERT OR IGNORE INTO contact_tags(contact_id,tag) VALUES (?,?)',[contact.id,tag]);
        ensureCompanyPipelines(companyId);
        const stage=get(`SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.archived_at IS NULL AND p.kind='sales' AND COALESCE(s.is_closed,0)=0 ORDER BY p.is_default DESC,s.local_position,s.position LIMIT 1`,[companyId]);
        const owner=null;
        let deal=null;
        if(contactType(contact)==='customer')reconcileContactLifecycle(companyId,contact.id);
        deal=get("SELECT d.id FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id WHERE d.contact_id=? AND d.status='open' AND p.kind<>'customers' ORDER BY d.id LIMIT 1",[contact.id])||null;
        if(stage&&!deal&&canCreateInboundDeal(contact.id,companyId)&&!get(`SELECT d.id FROM deals d JOIN activities a ON a.deal_id=d.id WHERE d.contact_id=? AND a.action='meta_lead_imported' AND json_extract(a.metadata,'$.leadgen_id')=? LIMIT 1`,[contact.id,leadgenId])){
          const created=run(`INSERT INTO deals(contact_id,stage_id,owner_id,title,value_cents,currency,score,status) VALUES (?,?,?, ?,0,'BRL',0,'open')`,[contact.id,stage.id,owner?.id||null,`${name}${lead.campaign_name?` · ${lead.campaign_name}`:''}`.slice(0,160)]);
          deal={id:Number(created.lastInsertRowid)};
          run(`INSERT INTO activities(contact_id,deal_id,actor_type,action,description,metadata) VALUES (?,?,'system','meta_lead_imported',?,?)`,[contact.id,deal.id,`Lead recebido automaticamente da Meta${lead.campaign_name?` pela campanha ${lead.campaign_name}`:''}.`,JSON.stringify({leadgen_id:leadgenId,page_id:pageId,form_id:lead.form_id||change.value.form_id||null})]);
          run(`INSERT INTO tasks(company_id,contact_id,deal_id,assigned_to,title,description,due_at,type,priority,created_by) VALUES (?,?,?,?,?,?,?,'followup','high','system')`,[companyId,contact.id,deal.id,owner?.id||null,`Entrar em contato com ${name}`,'Novo lead recebido de formulário da Meta.',new Date(Date.now()+15*60_000).toISOString()]);
        }
        if(deal){const source=sourceByCode(companyId,'meta_ads');if(source)run('UPDATE deals SET lead_source_id=? WHERE id=? AND lead_source_manual=0',[source.id,deal.id]);}recordAttribution({companyId,contactId:contact.id,dealId:deal?.id||null,eventType:'first_touch',source:'meta_ads',medium:lead.platform||'paid_social',campaign:lead.campaign_name||lead.campaign_id||null,content:lead.ad_name||lead.ad_id||null,referrer:`meta:${pageId}`,destination:stage?'Funil de vendas · entrada':'Base de contatos',metadata:{evidence:'meta_lead_form',leadgen_id:leadgenId,form_id:lead.form_id||change.value.form_id||null,campaign_id:lead.campaign_id||null,adset_id:lead.adset_id||null,ad_id:lead.ad_id||null}});
        refreshContactLeadScores(contact.id);recalculateContactQualification(contact.id);
        run("UPDATE webhook_events SET status='processed',processed_at=? WHERE external_id=?",[now(),externalId]);
        return {leadgenId,companyId,contactId:contact.id,dealId:deal?.id||null};
        });
        outcomes.push(outcome);
      }catch(error){run("UPDATE webhook_events SET status='failed',processed_at=? WHERE external_id=?",[now(),externalId]);throw error;}
    }
  }
  return outcomes;
}

function metaIntegrationStatus(request,companyId){
    const meta = publicMetaConfig(companyId);
    return {
    ...meta,
    whatsapp_numbers:meta.whatsapp_numbers.map(number=>({...number,provider:'meta'})),
    instagram:instagramStatus(companyId),
    oauth: metaOauthStatus(companyId),
    own_app:clientMetaAppStatus(companyId),
    webhook_url: `${String(process.env.PUBLIC_URL || `${request.headers['x-forwarded-proto'] || 'http'}://${request.headers.host || 'localhost:3210'}`).trim().replace(/\/+$/, '')}/api/webhooks/whatsapp`,
    leads_webhook_url: `${String(process.env.PUBLIC_URL || `${request.headers['x-forwarded-proto'] || 'http'}://${request.headers.host || 'localhost:3210'}`).trim().replace(/\/+$/, '')}/api/webhooks/meta-leads`,
    requirements: ['Token permanente da Meta', 'Phone Number ID', 'App Secret', 'Token de verificação', 'URL pública HTTPS']
  };
}

function conversationMediaRecord(companyId,conversationId,messageId) {
 const message=get(`SELECT m.* FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE m.id=? AND c.id=? AND ct.company_id=?`,[parseId(messageId),parseId(conversationId),companyId]);
 if(!message)throw Object.assign(new Error('Mensagem não encontrada.'),{statusCode:404});
 const metadata=asJson(message.metadata,{});
 const media=metadata.media||(message.type==='audio'&&metadata.audio_media_id?{type:'audio',id:metadata.audio_media_id,link:metadata.audio_link}:null);
 return {message,metadata,media};
}

export function prepareConversationMedia(companyId,conversationId,messageId,{playback=false}={}){
 const {message,metadata,media}=conversationMediaRecord(companyId,conversationId,messageId);
 if(message.type==='audio'&&/^data:audio\/[a-z0-9.+-]+(?:;codecs=[a-z0-9., -]+)?;base64,[A-Za-z0-9+/=]+$/i.test(metadata.audio_data||'')){
  const source=String(metadata.audio_data),mime=source.slice(5).split(';')[0],base64=source.split(',')[1];
  return async()=>{const prepared=await normalizeVoiceAudio(base64,mime,{voiceNote:metadata.voice_note===true&&!playback,forceMp3:playback,maxInputBytes:3200000});return {data:`data:${prepared.mimeType};base64,${prepared.base64}`,mime_type:prepared.mimeType,type:'audio',filename:`${metadata.voice_note===true?'mensagem-de-voz':'audio'}.${({'audio/ogg':'ogg','audio/mpeg':'mp3','audio/amr':'amr'})[prepared.mimeType]||'mp3'}`};};
 }

 if(!media||!['audio','image','sticker','video','document'].includes(media.type))throw Object.assign(new Error('Arquivo não disponibilizado nesta conversa.'),{statusCode:404});
 if(metadata.provider&&metadata.provider!=='meta')throw mediaError('O arquivo original não está disponível.',404);
 const download=prepareMetaMedia(media.id,companyId,metadata.phone_number_id,{maxBytes:3*1024*1024});
 return async()=>{const file=await download();const mime=String(file.mimeType).split(';')[0].trim().toLowerCase();
 const allowed=media.type==='audio'?['audio/ogg','audio/mp4','audio/aac','audio/mpeg','audio/amr','audio/webm','audio/wav']:media.type==='image'||media.type==='sticker'?['image/jpeg','image/png','image/webp']:media.type==='video'?['video/mp4','video/3gpp']:['application/pdf','text/plain','application/zip','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
 if(!allowed.includes(mime))throw Object.assign(new Error('Este formato deve ser aberto no WhatsApp.'),{statusCode:415});
 if(media.type==='audio'&&playback){const compatible=await normalizeVoiceAudio(file.base64,mime,{voiceNote:false,forceMp3:true,maxInputBytes:3200000});return {data:`data:${compatible.mimeType};base64,${compatible.base64}`,mime_type:compatible.mimeType,filename:'audio.mp3',type:'audio'};}
 return {data:`data:${mime};base64,${file.base64}`,mime_type:mime,filename:media.filename||(media.type==='audio'?`audio.${({'audio/ogg':'ogg','audio/mpeg':'mp3','audio/mp4':'m4a','audio/amr':'amr','audio/aac':'aac','audio/webm':'webm','audio/wav':'wav'})[mime]||'ogg'}`:'arquivo'),type:media.type};};
}

export function prepareConversationMediaStream(companyId,conversationId,messageId,{playback=false}={}){
 const {message,metadata,media}=conversationMediaRecord(companyId,conversationId,messageId);
 const attachment=metadata.attachment;
 const type=message.type==='audio'?'audio':media?.type||attachment?.type;
 if(!Object.hasOwn(mediaLimits,type||''))throw mediaError('Arquivo não disponibilizado nesta conversa.',404);
 const local=type==='audio'?metadata.audio_data:attachment?.data;
 const fingerprint=createHash('sha256').update(JSON.stringify([companyId,conversationId,messageId,type,playback,metadata.provider,metadata.phone_number_id,media||null,local||null])).digest('hex');
 const filename=attachment?.filename||media?.filename||`${type==='video'?'video':type==='audio'?'audio':'arquivo'}.${type==='video'?'mp4':type==='audio'?'ogg':type==='sticker'?'webp':'jpg'}`;
 let open;
 if(local){
  if(!/^data:[a-z0-9.+/-]+(?:;codecs=[a-z0-9., -]+)?;base64,[A-Za-z0-9+/=]+$/i.test(local))throw mediaError('Arquivo local inválido.',415);
  open=async()=>{let mime=local.slice(5).split(';')[0],buffer=Buffer.from(local.split(',')[1],'base64');
   if(type==='audio'&&playback){const audio=await normalizeVoiceAudio(buffer.toString('base64'),mime,{voiceNote:false,forceMp3:true,maxInputBytes:mediaLimits.audio});mime=audio.mimeType;buffer=Buffer.from(audio.base64,'base64');}
   return new Response(buffer,{headers:{'Content-Type':mime,'Content-Length':String(buffer.length)}});
  };
 }else if(type==='audio'&&playback){
  const download=prepareConversationMedia(companyId,conversationId,messageId,{playback:true});open=async()=>{const file=await download(),buffer=Buffer.from(file.data.split(',')[1],'base64');return new Response(buffer,{headers:{'Content-Type':file.mime_type,'Content-Length':String(buffer.length)}});};
 }else{
  if(metadata.provider&&metadata.provider!=='meta')throw mediaError('O arquivo original não está disponível.',404);
  open=prepareMetaMediaStream(media?.id,companyId,metadata.phone_number_id);
 }
 return {open,type,filename,etag:`"${fingerprint}"`,maxBytes:Infinity};
}

export function prepareConversationTranscription(companyId,conversationId,messageId){
 const {message,metadata}=conversationMediaRecord(companyId,conversationId,messageId);
 if(message.type!=='audio')throw Object.assign(new Error('Esta mensagem não é um áudio.'),{statusCode:400});
 const existing=metadata.transcript||(metadata.transcribed&&!String(message.content).startsWith('[')?message.content:'');
 if(existing)return async()=>({transcript:existing});
 const audioData=metadata.audio_data;
 const download=audioData?null:prepareConversationMedia(companyId,conversationId,messageId);
 return async()=>{
   const file=audioData?{data:audioData,mime_type:metadata.mime_type||metadata.audio_mime_type||'audio/ogg'}:await download();
   const base64=String(file.data).replace(/^data:[^;]+;base64,/,'');
   const transcript=await transcribeAudio(base64,file.mime_type);
   if(transcript.startsWith('[Áudio sem transcrição]'))throw Object.assign(new Error('Transcrição indisponível. Você pode ouvir o áudio normalmente.'),{statusCode:503});
   return {transcript};
 };
}

export function saveConversationTranscription(companyId,conversationId,messageId,transcript){
 const {message,metadata}=conversationMediaRecord(companyId,conversationId,messageId);
 run('UPDATE messages SET content=?,metadata=? WHERE id=?',[transcript,JSON.stringify({...metadata,transcript,transcribed:true,audio_pending:false}),message.id]);
 return {transcript};
}

function validateDealOwnerRequest(companyId,id,body,{replay=false}={}){
 if(body?.owner_id===undefined)return;
 const deal=get('SELECT d.owner_id FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.id=? AND ct.company_id=?',[id,companyId]);if(!deal)throw Object.assign(new Error('Oportunidade não encontrada.'),{statusCode:404});
 try{assertCompanyOwner(companyId,body.owner_id);}catch(error){
  // Older forms resend an unchanged historical owner while editing other
  // fields. Preserve that history, but never authorize a fresh assignment or
  // return a cached assignment after its target has lost access.
  if(body.score!==undefined){body={...body};delete body.score;}
  const hasOtherEdit=['title','value_cents','expected_close_at','contact','lead_source_id','lead_temperature','stage_id','status'].some(field=>body[field]!==undefined);
  if(replay||!hasOtherEdit||!['string','number'].includes(typeof body.owner_id)||Number(body.owner_id)!==deal.owner_id||!companyOwnerMembership(companyId,deal.owner_id))throw error;
 }
}
function mutateDeal(method,id,body,context){if(method==='PATCH'){requirePermission(context,'deals.edit');const replay=Boolean(context.workflowIdempotencyKey&&get('SELECT 1 FROM workflow_idempotency WHERE company_id=? AND route=? AND key=?',[context.user.companyId,`${method}:/api/deals/${id}`,context.workflowIdempotencyKey]));validateDealOwnerRequest(context.user.companyId,id,body,{replay});}const execute=()=>transaction(()=>mutateDealTransaction(method,id,body,context));return context.workflowIdempotencyKey?workflowIdempotent(context.user.companyId,`${method}:/api/deals/${id}`,context.workflowIdempotencyKey,body,get('SELECT contact_id FROM deals WHERE id=?',[id])?.contact_id||null,execute):execute();}
function mutateDealTransaction(method,id,body,context){
  requirePermission(context,method==='DELETE'?'deals.delete':'deals.edit');
  if (method === 'DELETE') {
    const deal = get('SELECT d.*,s.pipeline_id,ct.name AS contact_name,ct.whatsapp_profile_name,ct.company,(SELECT name FROM users WHERE id=d.owner_id) AS owner_name FROM deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE d.id=? AND ct.company_id=?', [id,context.user.companyId]);
    if (!deal) throw Object.assign(new Error('Oportunidade não encontrada.'), { statusCode: 404 });
    const notes=all(`SELECT id,description AS text,actor_id AS author_id,created_at,metadata FROM activities WHERE contact_id=? AND deal_id=? AND action='deal_note' AND json_extract(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.company_id')=? AND json_extract(CASE WHEN json_valid(metadata) THEN metadata ELSE '{}' END,'$.deal_uuid')=? ORDER BY id`,[deal.contact_id,deal.id,context.user.companyId,deal.workflow_uuid]);
    const archivedDeal={...deal,deal_notes:notes,...dealPeopleFields(context.user.companyId,id)};
    const archive=run('INSERT INTO deleted_deals(company_id,pipeline_id,deleted_at,payload) VALUES(?,?,?,?)',[context.user.companyId,deal.pipeline_id,now(),JSON.stringify(archivedDeal)]),archiveId=Number(archive.lastInsertRowid),target=configuredOutcomeTarget(context.user.companyId,deal.pipeline_id,'deleted'),followupDealId=target?createOutcomeFollowup(deal,target,'deleted',context.user.id,{archiveId}):null;
    if(followupDealId)run('UPDATE deleted_deals SET payload=? WHERE id=? AND company_id=?',[JSON.stringify({...archivedDeal,automation_followup_deal_id:followupDealId}),archiveId,context.user.companyId]);
    if(context.workflowExpectedVersion&&String(context.workflowExpectedVersion).replace(/^"|"$/g,'')!==workflowEtag(deal))throw Object.assign(new Error('O negócio mudou. Atualize os dados antes de excluir.'),{statusCode:409});
    run('UPDATE deals SET source_deal_id=NULL WHERE source_deal_id=? AND contact_id IN(SELECT id FROM contacts WHERE company_id=?)',[id,context.user.companyId]);run('DELETE FROM deals WHERE id=?',[id]);
    return { deleted:true,followup_deal_id:followupDealId };
  }
  if (method === 'PATCH') {
    let transferOwner;
    const ownedDeal=get('SELECT d.*,ct.id AS contact_id FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.id=? AND ct.company_id=?', [id, context.user.companyId]);
    if(ownedDeal?.admission_status==='pending'&&(body.stage_id!==undefined||body.status!==undefined))throw Object.assign(new Error('Aprove a entrada do negócio antes de avançar ou encerrar.'),{statusCode:409});
    if (!ownedDeal) throw Object.assign(new Error('Oportunidade não encontrada.'), { statusCode: 404 });
    if(body.pipeline_id!==undefined){
      if(!['number','string'].includes(typeof body.pipeline_id)||!/^\d+$/.test(String(body.pipeline_id))||!Number.isSafeInteger(Number(body.pipeline_id))||Number(body.pipeline_id)<1)throw Object.assign(new Error('Selecione um funil válido.'),{statusCode:400});
      const targetPipeline=get('SELECT id FROM pipelines WHERE id=? AND company_id=? AND archived_at IS NULL',[Number(body.pipeline_id),context.user.companyId]);if(!targetPipeline)throw Object.assign(new Error('Funil não encontrado nesta conta.'),{statusCode:404});
      const originalPipeline=get('SELECT pipeline_id FROM pipeline_stages WHERE id=?',[ownedDeal.stage_id]);if(!body.stage_id&&targetPipeline.id!==originalPipeline.pipeline_id)throw Object.assign(new Error('Selecione uma etapa do funil de destino.'),{statusCode:400});
      if(body.stage_id){const selected=get('SELECT pipeline_id FROM pipeline_stages WHERE id=? AND company_id=?',[parseId(body.stage_id),context.user.companyId]);if(!selected||selected.pipeline_id!==targetPipeline.id)throw Object.assign(new Error('A etapa selecionada não pertence ao funil de destino.'),{statusCode:400});}
    }
    if(body.status==='open'&&ownedDeal.status!=='open'&&!body.stage_id){
      const currentPolicy=workflowPipeline(context.user.companyId,get('SELECT pipeline_id FROM pipeline_stages WHERE id=?',[ownedDeal.stage_id]).pipeline_id),openStage=currentPolicy.stages.find(stage=>stage.is_visible&&!['WON','LOST','ARCHIVED'].includes(stage.policy.stage_type));
      if(!openStage)throw Object.assign(new Error('Selecione uma etapa aberta para reabrir o negócio.'),{statusCode:400});
      body={...body,stage_id:openStage.id};
    }
    const guardedWrite=body.expected_deal_uuid!==undefined||body.expected_version!==undefined||body.expected_updated_at!==undefined;
    if(guardedWrite&&(body.expected_deal_uuid!==ownedDeal.workflow_uuid||String(body.expected_version||'').replace(/^"|"$/g,'')!==workflowEtag(ownedDeal)||body.expected_updated_at!==undefined&&body.expected_updated_at!==ownedDeal.updated_at)||context.workflowExpectedVersion&&String(context.workflowExpectedVersion).replace(/^"|"$/g,'')!==workflowEtag(ownedDeal))throw Object.assign(new Error('O negócio mudou. Atualize a página antes de salvar.'),{statusCode:409});
    if(body.value_cents!==undefined&&(!Number.isSafeInteger(body.value_cents)||body.value_cents<0))throw Object.assign(new Error('Informe um valor válido para o negócio.'),{statusCode:400});
    if((body.stage_id&&Number(body.stage_id)!==ownedDeal.stage_id||body.status&&body.status!==ownedDeal.status)&&!get('SELECT 1 FROM approved_deals WHERE id=?',[id]))throw Object.assign(new Error('Este negócio foi retirado do funil pela classificação do contato.'),{statusCode:409});
    if(body.stage_id&&Number(body.stage_id)!==ownedDeal.stage_id)assertContactPipeline(context.user.companyId,ownedDeal.contact_id,parseId(body.stage_id),{existingDealId:id});
    const requestedStage=body.stage_id&&Number(body.stage_id)!==ownedDeal.stage_id?workflowStage(context.user.companyId,Number(body.stage_id)):null;
    if(requestedStage&&!workflowEnabled(context.user.companyId,ownedDeal.stage_id)){
      if(requestedStage.policy.stage_type==='WON')body={...body,status:'won'};
      if(['LOST','ARCHIVED'].includes(requestedStage.policy.stage_type))body={...body,status:'lost'};
    }
    if((body.stage_id&&Number(body.stage_id)!==ownedDeal.stage_id)||(body.status&&body.status!==ownedDeal.status))run('UPDATE deals SET transition_context=? WHERE id=?',[JSON.stringify({initiated_by_type:'human',actor_id:context.user.id,reason:String(body.workflow_reason||'').slice(0,1000)}),id]);
    const selectedLossReason=body.status==='lost'&&(ownedDeal.status!=='lost'||body.lost_reason_id!==undefined||body.lost_reason!==undefined||body.lost_reason_details!==undefined)?resolveLossReason(context.user.companyId,body):null;
    setDealLeadFields(context.user.companyId,id,{...body,attribution_actor_id:context.user.id});
    if (body.title !== undefined) {
      if(typeof body.title!=='string')throw Object.assign(new Error('Informe um nome válido para o negócio.'),{statusCode:400});const title=body.title.trim();if(!title||title.length>180)throw Object.assign(new Error('Informe o nome do negócio com até 180 caracteres.'),{statusCode:400});
      run('UPDATE deals SET title=?,updated_at=? WHERE id=?',[title,now(),id]);
    }

    if (body.expected_close_at !== undefined) {
      const expected=/^\d{4}-\d{2}-\d{2}$/.test(String(body.expected_close_at||''))?body.expected_close_at:null;
      run('UPDATE deals SET expected_close_at=?,updated_at=? WHERE id=?',[expected,now(),id]);
    }
    if (body.owner_id !== undefined) {
      if(body.owner_id!==null&&body.owner_id!==''&&(!['string','number'].includes(typeof body.owner_id)||!/^[1-9]\d*$/.test(String(body.owner_id))))throw Object.assign(new Error('Responsável inválido.'),{statusCode:400});
      const ownerId=body.owner_id===null||body.owner_id===''?null:parseId(body.owner_id);
      if(ownerId===ownedDeal.owner_id){if(ownerId&&!get('SELECT 1 FROM user_company_memberships WHERE user_id=? AND company_id=?',[ownerId,context.user.companyId]))throw Object.assign(new Error('O responsável não pertence a esta empresa.'),{statusCode:400});}
      else transferOwner=ownerId;
    }
    if (body.contact && typeof body.contact==='object') {
      updateContactDetails(context.user.companyId,ownedDeal.contact_id,body.contact,{allowCustomFields:true,allowSource:true,emptyName:'fallback',sourceDealId:id});
    }
    if(workflowEnabled(context.user.companyId,ownedDeal.stage_id)&&((body.stage_id&&Number(body.stage_id)!==Number(ownedDeal.stage_id))||(body.status&&body.status!==ownedDeal.status))){
      if(body.workflow_expected_version&&!context.workflowIdempotencyKey)throw Object.assign(new Error('Esta movimentação precisa de uma chave de operação única.'),{statusCode:400});
      const policy=workflowPipeline(context.user.companyId,get('SELECT pipeline_id FROM pipeline_stages WHERE id=?',[ownedDeal.stage_id]).pipeline_id);const target=body.stage_id?Number(body.stage_id):policy.stages.find(stage=>stage.is_visible&&stage.policy.stage_type===(body.status==='won'?'WON':body.status==='lost'?'LOST':null))?.id||ownedDeal.stage_id;
      moveWorkflowDeal(context.user.companyId,id,context.user.id,{...body,to_stage_id:target,expected_version:body.workflow_expected_version||body.expected_version||context.workflowExpectedVersion,reason:body.workflow_reason,reopen:body.reopen===true},{statusOnly:!body.stage_id});body={...body,stage_id:undefined,status:undefined};
    }
    if (body.stage_id&&Number(body.stage_id)!==Number(ownedDeal.stage_id)) {
      const stage = get(`SELECT s.*, COALESCE(ps.display_name,s.display_name,s.name) AS label, p.kind AS pipeline_kind
        FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=?
        WHERE s.id=? AND p.company_id=? AND s.company_id=? AND COALESCE(ps.is_visible,1)=1`, [context.user.companyId,parseId(body.stage_id),context.user.companyId,context.user.companyId]);
      if (!stage) throw Object.assign(new Error('Etapa não encontrada'), { statusCode: 404 });
      if (requestedStage?.policy.stage_type==='WON') {run('UPDATE deals SET stage_id=?,updated_at=? WHERE id=?',[stage.id,now(),id]);body.status='won';}
      else {
        const reopening=Number(!['won','lost'].includes(body.status)&&['won','lost'].includes(ownedDeal.status));
        run("UPDATE deals SET stage_id=?,status=CASE WHEN ? THEN 'open' ELSE status END,closed_at=CASE WHEN ? THEN NULL ELSE closed_at END,lost_reason=CASE WHEN ? THEN NULL ELSE lost_reason END,loss_reason_id=CASE WHEN ? THEN NULL ELSE loss_reason_id END,recovery_strategy=CASE WHEN ? THEN NULL ELSE recovery_strategy END,updated_at=? WHERE id=?", [stage.id,reopening,reopening,reopening,reopening,reopening,now(),id]);
        recordAttribution({companyId:context.user.companyId,contactId:ownedDeal.contact_id,dealId:id,eventType:'stage_change',source:null,medium:'crm',destination:stage.label,metadata:{pipeline_id:stage.pipeline_id,stage_id:stage.id}});
        runStageAutomations(id, stage.id, context.user.companyId, context.user.id);
      }
    }
    if (Number.isFinite(body.value_cents)) run('UPDATE deals SET value_cents=?, updated_at=? WHERE id=?', [body.value_cents, now(), id]);
    if (body.status === 'won' && ownedDeal.status!=='won') {
      const deal = get('SELECT d.*,s.pipeline_id FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id WHERE d.id=?', [id]);
      const configuredTarget=configuredOutcomeTarget(context.user.companyId,deal.pipeline_id,'won');
      run("UPDATE deals SET status='won',lost_reason=NULL,loss_reason_id=NULL,closed_at=?,updated_at=? WHERE id=?", [now(), now(), id]);
      classifyContact(context.user.companyId,context.user.id,deal.contact_id,'customer',{sourceDealId:id});
      const followupDealId=configuredTarget?createOutcomeFollowup(deal,configuredTarget,'won',context.user.id):null;
      run(`INSERT INTO activities (contact_id,deal_id,actor_type,actor_id,action,description) VALUES (?,?,'human',?,'deal_won','Venda original preservada como ganha; atendimento incluído no funil de clientes.')`, [deal.contact_id, id, context.user.id]);
      recordAttribution({companyId:context.user.companyId,contactId:deal.contact_id,dealId:id,eventType:'outcome',medium:'crm',destination:'Ganho · Base de clientes',metadata:{status:'won',value_cents:deal.value_cents}});
      stopCadencesForContact(context.user.companyId,deal.contact_id,'deal_won',false,id);
    }
    if (body.status === 'lost' && ownedDeal.status!=='lost') {
      const lossReason=selectedLossReason;
      const reason=lossReason?.name||null;
      const strategy=body.recovery_strategy||'arquivar';
      if (!['retomada','remarketing','arquivar'].includes(strategy)) throw Object.assign(new Error('Escolha se o contato vai para retomada, remarketing ou arquivo'), { statusCode: 400 });
      const deal = get('SELECT d.*,s.pipeline_id FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id WHERE d.id=?', [id]);
      run("UPDATE deals SET status='lost', lost_reason=?,loss_reason_id=?, recovery_strategy=?, closed_at=?, updated_at=? WHERE id=?", [reason,lossReason?.id||null,strategy,now(),now(),id]);
      recordLossNote(context.user.companyId,ownedDeal,lossReason,context.user.id);
      run("UPDATE contacts SET lifecycle='inactive',updated_at=? WHERE id=? AND NOT EXISTS(SELECT 1 FROM deals d WHERE d.contact_id=contacts.id AND d.status='won')", [now(),deal.contact_id]);
      run('INSERT OR IGNORE INTO contact_tags(contact_id,tag) VALUES (?,?)', [deal.contact_id,strategy === 'retomada' ? 'Retomada' : strategy === 'remarketing' ? 'Remarketing' : 'Arquivado']);
      const configuredTarget=configuredOutcomeTarget(context.user.companyId,deal.pipeline_id,'lost');
      const recoveryDealId = configuredTarget ? createOutcomeFollowup(deal,configuredTarget,'lost',context.user.id) : createRecoveryDeal(deal,strategy,reason,context.user.id,context.user.companyId);
      run(`INSERT INTO activities (contact_id,deal_id,actor_type,actor_id,action,description,metadata) VALUES (?,?,'human',?,'deal_lost',?,?)`, [deal.contact_id,id,context.user.id,reason?`Oportunidade perdida: ${reason}.`:'Oportunidade perdida.',JSON.stringify({recovery_strategy:strategy,recovery_deal_id:recoveryDealId})]);
      recordAttribution({companyId:context.user.companyId,contactId:deal.contact_id,dealId:id,eventType:'outcome',medium:'crm',destination:`Perda · ${strategy}`,metadata:{status:'lost',reason,recovery_strategy:strategy}});
      stopCadencesForContact(context.user.companyId,deal.contact_id,'deal_lost',false,id);
    }
    if(body.status==='open'&&ownedDeal.status!=='open')run("UPDATE deals SET status='open',closed_at=NULL,lost_reason=NULL,loss_reason_id=NULL,recovery_strategy=NULL,updated_at=? WHERE id=?",[now(),id]);
    const updatedDeal = get('SELECT contact_id FROM deals WHERE id=?', [id]);
    if (updatedDeal) {refreshContactLeadScores(updatedDeal.contact_id);recalculateContactQualification(updatedDeal.contact_id);}
    if(transferOwner!==undefined)transferContactOwner(context,{contactId:ownedDeal.contact_id,ownerId:transferOwner,dealId:id,permission:'deals.edit'});
    if(guardedWrite)run('UPDATE deals SET workflow_version=workflow_version+1,updated_at=? WHERE id=? AND workflow_version=?',[now(),id,ownedDeal.workflow_version]);
    return get(`SELECT d.*,ct.name AS contact_name,ct.whatsapp_profile_name,COALESCE(o.name,ct.company) AS company,ct.phone,ct.email,ct.source,ct.segment,ct.notes AS sdr_notes,COALESCE(s.display_name,s.name) AS stage_name,s.pipeline_id,u.name AS owner_name,u.avatar AS owner_avatar FROM deals d JOIN contacts ct ON ct.id=d.contact_id LEFT JOIN organizations o ON o.id=COALESCE(d.organization_id,ct.organization_id) AND o.company_id=ct.company_id LEFT JOIN users u ON u.id=d.owner_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE d.id=?`, [id]);
  }

}

async function routeApiHandler(request, response, url, body, context) {
  const method = request.method;
  let path = url.pathname;
  const platformStaffOnly=method==='POST'&&/^\/api\/platform\/staff(?:\/\d+\/promote)?$/.test(path);
  if(platformStaffOnly)requirePlatformOwner(context);
  const staffManagementMatch=['PATCH','DELETE'].includes(method)&&path.match(/^\/api\/platform\/users\/(\d+)$/);
  const platformStaffManagement=Boolean(staffManagementMatch&&(get('SELECT is_master FROM users WHERE id=?',[Number(staffManagementMatch[1])])?.is_master||get("SELECT 1 FROM settings WHERE key IN(?,?) AND value='1'",[`platform-staff-disabled:${Number(staffManagementMatch[1])}`,`platform-staff-removed:${Number(staffManagementMatch[1])}`])));
  if(platformStaffManagement)requirePlatformOwner(context);
  const privatePath=path.replace(/^\/api\/platform\/(invitations|users|companies)(?=\/|$)/,'/api/$1');
  guardPrivateRoute(method,privatePath,body,context,{platformStaffOnly,platformStaffManagement});
  if(method==='POST'&&['/api/invitations','/api/users'].includes(privatePath)){
    for(const item of [body,...(Array.isArray(body?.users)?body.users:[])]){
      if(item?.company_id&&isPrivateCompany(get('SELECT slug FROM company_profiles WHERE id=?',[item.company_id])?.slug))throw Object.assign(new Error('Este ambiente não aceita outros acessos.'),{statusCode:403});
    }
  }
  enforceActionPermissions(method,path,body,context);
  const platformInvitation=/^\/api\/platform\/invitations(?:\/\d+\/(?:resend|revoke))?$/.test(path);
  if(path.startsWith('/api/platform/')){
    requirePlatformAdmin(context);
    if(path==='/api/platform/support/tickets'&&method==='GET')return listSupportTickets(context,{platform:true,status:url.searchParams.get('status')||undefined,companyId:url.searchParams.get('company_id')||undefined,limit:url.searchParams.get('limit')||100,offset:url.searchParams.get('offset')||0});
    const supportPlatformTicket=path.match(/^\/api\/platform\/support\/tickets\/(\d+)$/);
    if(supportPlatformTicket&&method==='GET')return getSupportTicket(context,supportPlatformTicket[1],{platform:true});
    if(supportPlatformTicket&&method==='PATCH')return updateSupportTicket(context,supportPlatformTicket[1],body);
    const supportPlatformAttachment=path.match(/^\/api\/platform\/support\/tickets\/(\d+)\/attachments\/(\d+)$/);
    if(supportPlatformAttachment&&method==='GET')return getSupportAttachment(context,supportPlatformAttachment[1],supportPlatformAttachment[2],{platform:true});
    if(path==='/api/platform/staff'&&method==='POST')return createPlatformStaff(context,body||{});
    const promoteStaff=path.match(/^\/api\/platform\/staff\/(\d+)\/promote$/);
    if(promoteStaff&&method==='POST')return promotePlatformStaff(context,parseId(promoteStaff[1]),body||{});
    if(path==='/api/platform/workspace'&&method==='GET')return {...platformWorkspace(context,{accessUrl:company=>companyAccessUrl(request,company)}),email:invitationEmailStatus()};
    if(path==='/api/platform/context'&&method==='POST')return platformActivationSession(context.user,context.csrfToken);
    const support=path.match(/^\/api\/platform\/companies\/(\d+)\/activate$/);
    if(support&&method==='POST'){
      const companyId=parseId(support[1]);companyActivationUser(context.user,companyId);
      run('UPDATE users SET active_company_id=? WHERE id=?',[companyId,context.user.id]);
      run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'platform_support_activated',?)",[context.user.id,JSON.stringify({company_id:companyId})]);
      return {...companyActivationSession(context.user,companyId,context.csrfToken),active_company_id:companyId};
    }
    if(platformInvitation)path=path.replace('/api/platform/','/api/');
  }
  if(context?.user&&!context.user.companyId){
    const globalRoute=url.pathname.startsWith('/api/platform/')||path==='/api/companies'||path==='/api/clients'||method==='POST'&&path==='/api/users'||/^\/api\/companies\/\d+(?:\/(?:activate|restore))?$/.test(path)||path==='/api/companies/deleted'||path==='/api/user/permissions'||path.startsWith('/api/user/preferences/')||path==='/api/health'||path.startsWith('/api/public/')||/^\/api\/invitations\/[A-Za-z0-9_-]{32,100}(?:\/accept)?$/.test(path);
    if(!globalRoute)requireScopedCompany(context);
  }
  if(method==='GET'&&path==='/api/workspace/bootstrap'){
    if(!context?.user?.id||!context.user.companyId)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});
    const reads=[];
    for(const readPath of ['/api/companies','/api/agent/config','/api/user/preferences/sidebar-order','/api/notifications/summary']){
      try{reads.push({path:readPath,status:200,data:await routeApi(request,response,new URL(readPath,url),{},context)});}
      catch(error){const status=Number(error?.statusCode);reads.push({path:readPath,status:Number.isInteger(status)&&status>=400&&status<=599?status:500,error:error?.message||'Não foi possível carregar esta seção.'});}
    }
    return {schema:1,company_id:context.user.companyId,user_id:context.user.id,reads};
  }
  if(path==='/api/support/tickets'&&method==='GET')return listSupportTickets(context,{status:url.searchParams.get('status')||undefined,limit:url.searchParams.get('limit')||100,offset:url.searchParams.get('offset')||0});
  if(path==='/api/support/tickets'&&method==='POST')return createSupportTicket(context,body);
  const supportTicket=path.match(/^\/api\/support\/tickets\/(\d+)$/);
  if(supportTicket&&method==='GET')return getSupportTicket(context,supportTicket[1]);
  const supportAttachment=path.match(/^\/api\/support\/tickets\/(\d+)\/attachments\/(\d+)$/);
  if(supportAttachment&&method==='GET')return getSupportAttachment(context,supportAttachment[1],supportAttachment[2]);
  if(path==='/api/knowledge/conversation-learning'){
    const access=requireConversationLearningAccess(context);
    if(method==='GET')return conversationLearningStatus(access.companyId);
    if(method==='POST')return startConversationLearning(access.companyId,access.userId);
  }
  if(/^\/api\/chatbots(?:\/\d+)?$/.test(path)||/^\/api\/conversations\/\d+\/chatbot$/.test(path))return chatbotApi(method,path,body,context,url);
  if(path==='/api/sales-automation')return salesAutomationApi(method,body,context);
  if(isWorkflowPath(path))return pipelineWorkflowApi(method,path,body,context,url,request);
  if(path.startsWith('/api/revenue/'))return revenueApi(method,path,body,context,url,request);
  if(path.startsWith('/api/padock/'))return padockApi(method,path,body,context,url);
  if(path==='/api/content-approval'||path.startsWith('/api/content-approval/'))return contentApprovalApi(method,path,body,context?.user);
  if(path==='/api/forms'||path.startsWith('/api/forms/'))return formsApi(method,path,body,context,url.searchParams);
  if(method==='POST'&&request.clientMetaWebhook){
    const {companyId,channel}=request.clientMetaWebhook;assertActiveWhatsAppCompany(companyId);let outcomes=[];
    if(channel==='leads'){
      for(const entry of body?.entry||[])if(companyForMetaPage(String(entry.id))!==Number(companyId))throw Object.assign(new Error('Página de outro cliente neste webhook.'),{statusCode:403});
      outcomes=await processMetaLeadWebhook(body,companyId);
    }else if(channel==='instagram')outcomes=await processInstagramWebhook(body,{expectedCompanyId:companyId});
    else outcomes=await processWebhook(body,{deferAgent:request.deferInboundAgent,onAgentQueued:job=>request.deferredInboundJobs?.push(job),resolveCompany:ids=>{const owner=companyForMetaIdentifiers(ids);if(owner!==Number(companyId))throw Object.assign(new Error('Número de outro cliente neste webhook.'),{statusCode:403});return owner;}});
    return {received:true,processed:outcomes.length};
  }
  const googleAdsLeadPath=path.match(/^\/api\/webhooks\/google-ads\/(\d+)$/);
  if(method==='POST'&&googleAdsLeadPath)return importGoogleAdsLead(Number(googleAdsLeadPath[1]),body);

  if(/^\/api\/contacts\/(?:export|import\/(?:preview|commit))$/.test(path))return contactTransferApi(method,path,body,context);
  if(/^\/api\/(?:businesses|deals)\/import\/(?:preview|commit)$/.test(path))return businessImportApi(method,path,body,context);

  if (method === 'POST' && path === '/api/public/register') {
    const companyName=String(body?.company_name||'').trim().slice(0,120);
    const name=String(body?.name||'').trim().slice(0,120);
    const email=String(body?.email||'').trim().toLowerCase().slice(0,254);
    const password=String(body?.password||'');
    if(companyName.length<2)throw Object.assign(new Error('Informe o nome da empresa.'),{statusCode:400});
    if(name.length<2)throw Object.assign(new Error('Informe seu nome completo.'),{statusCode:400});
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Object.assign(new Error('Informe um e-mail válido.'),{statusCode:400});
    validateNewPassword(password);
    if(get('SELECT id FROM users WHERE lower(email)=?',[email]))throw Object.assign(new Error('Este e-mail já possui acesso. Entre com a conta existente.'),{statusCode:409});
    const slug=uniqueCompanySlug(companyName);let companyId;let userId;
    transaction(()=>{
      const company=run(`INSERT INTO company_profiles(name,slug,status,plan,max_users,trial_ends_at) VALUES (?,?,'trial','business',10,?)`,[companyName,slug,new Date(Date.now()+14*86_400_000).toISOString()]);
      companyId=Number(company.lastInsertRowid);
      const created=run(`INSERT INTO users(name,email,password_hash,role,avatar,status,is_active,is_master,active_company_id) VALUES (?,?,?,'admin',?,'online',1,0,?)`,[name,email,hashPassword(password),name.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase(),companyId]);
      userId=Number(created.lastInsertRowid);
      run('UPDATE company_profiles SET created_by=? WHERE id=?',[userId,companyId]);
      run(`INSERT INTO user_company_memberships(company_id,user_id,role,is_active,invited_by) VALUES (?,?,'owner',1,?)`,[companyId,userId,userId]);
      run(`INSERT INTO security_events(user_id,event_type,details) VALUES (?,'public_company_registered',?)`,[userId,JSON.stringify({company_id:companyId})]);
      ensureCompanyPipelines(companyId);ensureCompanyAgentConfig(companyId);qualificationConfig(companyId);ensureCompanyLossReasons(db,companyId);
    });
    const company=get('SELECT * FROM company_profiles WHERE id=?',[companyId]);
    return {created:true,email,company:{...company,access_url:companyAccessUrl(request,company)}};
  }

  let invitationMatch = path.match(/^\/api\/invitations\/([A-Za-z0-9_-]+)$/);
  if (method === 'GET' && invitationMatch) {
    const invitation = invitationByToken(invitationMatch[1]);
    if (invitation && !privateCompanyAllowed(invitation.company_id,{email:invitation.email})) throw Object.assign(new Error('Este ambiente não aceita outros acessos.'),{statusCode:403});
    if (!invitationIsUsable(invitation)) {
      throw Object.assign(new Error('Este convite é inválido ou expirou.'), { statusCode: 404 });
    }
    const existing=get('SELECT name,password_hash FROM users WHERE lower(email)=?',[invitation.email]);
    return { email: invitation.email, role: invitation.role, company_name: invitation.company_name || 'Atenva', inviter_name: invitation.inviter_name, expires_at: invitation.expires_at,existing_account:Boolean(existing?.password_hash),name:existing?.name||invitation.invitation_name||'' };
  }
  invitationMatch = path.match(/^\/api\/invitations\/([A-Za-z0-9_-]+)\/accept$/);
  if (method === 'POST' && invitationMatch) {
    const invitation = invitationByToken(invitationMatch[1]);
    if (invitation && !privateCompanyAllowed(invitation.company_id,{email:invitation.email})) throw Object.assign(new Error('Este ambiente não aceita outros acessos.'),{statusCode:403});
    if (!invitationIsUsable(invitation)) {
      throw Object.assign(new Error('Este convite é inválido ou expirou.'), { statusCode: 404 });
    }
    const name = String(body?.name || '').trim().slice(0, 120);
    const password = String(body?.password || '');
    if (name.length < 2) throw Object.assign(new Error('Informe seu nome completo.'), { statusCode: 400 });
    const existingUser=get('SELECT * FROM users WHERE lower(email)=?', [invitation.email]);
    if(!existingUser?.password_hash)validateNewPassword(password);
    if(existingUser?.password_hash&&!verifyPassword(password,existingUser.password_hash))throw Object.assign(new Error('A senha informada não corresponde a este acesso.'),{statusCode:401});
    transaction(() => {
      const userRole = invitation.role === 'master' ? 'admin' : invitation.role;
      const companyId = invitation.company_id || null;
      if (invitation.role !== 'master') {
        const existingMembership = existingUser && get('SELECT is_active FROM user_company_memberships WHERE company_id=? AND user_id=?', [companyId, existingUser.id]);
        ensureCompanyCapacity(companyId, existingMembership?.is_active && existingUser.is_active ? 0 : 1, invitation.email);
      }
      let userId=existingUser?.id;
      if(!existingUser){
        const created = run(`INSERT INTO users (name,email,password_hash,role,avatar,status,is_active,is_master,active_company_id)
          VALUES (?,?,?,?,?,'online',1,?,?)`, [name, invitation.email, hashPassword(password), userRole, name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase(), invitation.role === 'master' ? 1 : 0, companyId || null]);
        userId=Number(created.lastInsertRowid);
      } else {
        if(!existingUser.password_hash)run('UPDATE users SET password_hash=?,name=? WHERE id=?',[hashPassword(password),name,userId]);
        run('UPDATE users SET active_company_id=COALESCE(?,active_company_id),is_active=1,is_master=CASE WHEN ? THEN 1 ELSE is_master END WHERE id=?', [companyId || null, invitation.role === 'master' ? 1 : 0, userId]);
      }
      if (companyId) run(`INSERT INTO user_company_memberships (company_id,user_id,role,is_active,invited_by)
        VALUES (?,?,?,?,?) ON CONFLICT(company_id,user_id) DO UPDATE SET role=excluded.role,is_active=1,invited_by=excluded.invited_by`, [companyId,userId, invitation.role === 'master' ? 'owner' : invitation.role, 1, invitation.invited_by]);
      run('UPDATE user_invitations SET accepted_at=? WHERE id=?', [now(), invitation.id]);
      run(`INSERT INTO security_events (user_id,event_type,details) VALUES (?, 'invitation_accepted', ?)`, [userId, JSON.stringify({ invitation_id: invitation.id, role: invitation.role, company_id: companyId })]);
    });
    return { accepted: true, email: invitation.email };
  }

  if(path==='/api/company/role-permissions'){requireScopedCompany(context);if(method==='GET'){requireAccountCapability(context,'view_permissions');return companyRolePermissions(context.user.companyId);}if(method==='PUT'){requireCompanyAdmin(context);return saveCompanyRolePermissions(context.user.companyId,context.user.id,body);}}
  if(path==='/api/company/intelligence'){
    requireScopedCompany(context);requireAccountCapability(context,'view_settings');
    if(!['GET','PUT'].includes(method))throw Object.assign(new Error('Método não permitido.'),{statusCode:405});
    if(method==='PUT')requireAccountCapability(context,'manage_intelligence');
    const settings=method==='PUT'?transaction(()=>{const saved=saveIntelligenceSettings(context.user.companyId,context.user.id,body);if(saved.channel_attribution.enabled)seedCompanyChannelIntelligence(context.user.companyId,{limit:100});if(saved.conversation_summary.enabled)seedCompanyConversationSummaries(context.user.companyId,{limit:100});else cancelConversationSummaryJobs(context.user.companyId);return saved;}):intelligenceSettings(context.user.companyId);
    return {company_id:context.user.companyId,...settings,runtime:platformIntelligenceRuntime(context.user.companyId),capabilities:{edit:accountCapabilities(context).manage_intelligence}};
  }
  if(path==='/api/user/permissions'&&method==='GET')return {permissions:effectivePermissions(context.user)};
  if (method === 'GET' && path === '/api/health') return { status: 'ok', database: 'connected', whatsapp: whatsappDeliveryStatus(context?.user?.companyId||1), ai: agentModelStatus().configured, aiModel: agentModelStatus().model, time: now() };
  if (method === 'GET' && path === '/api/automations/status') return automationStatus(context.user.companyId);
  const retryAutomation=path.match(/^\/api\/automations\/(inbound|scheduled)\/(\d+)\/retry$/);
  if(method==='POST'&&retryAutomation){
    requireRole(context,['admin','manager']);
    if(body?.reviewed_delivery!==true)throw Object.assign(new Error('Confira no WhatsApp se já houve envio antes de autorizar uma nova tentativa.'),{statusCode:400});
    const id=parseId(retryAutomation[2]);
    if(retryAutomation[1]==='inbound'){
      const item=get(`SELECT j.* FROM inbound_agent_jobs j JOIN conversations c ON c.id=j.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE j.message_id=? AND ct.company_id=? AND j.status='failed'`,[id,context.user.companyId]);
      if(!item)throw Object.assign(new Error('Falha não encontrada nesta empresa.'),{statusCode:404});
      run("UPDATE inbound_agent_jobs SET status='pending',attempts=0,claimed_at=NULL,error=NULL,next_attempt_at=?,updated_at=? WHERE message_id=?",[now(),now(),id]);
      clearAgentHumanIntervention(context.user.companyId,item.conversation_id);
      run("UPDATE conversations SET mode='autopilot',updated_at=? WHERE id=?",[now(),item.conversation_id]);
    }else{
      const item=get(`SELECT sm.id FROM scheduled_messages sm JOIN conversations c ON c.id=sm.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE sm.id=? AND ct.company_id=? AND sm.status='failed'`,[id,context.user.companyId]);
      if(!item)throw Object.assign(new Error('Falha não encontrada nesta empresa.'),{statusCode:404});
      run("UPDATE scheduled_messages SET status='scheduled',attempts=0,claimed_at=NULL,last_error=NULL,send_at=? WHERE id=?",[now(),id]);
    }
    run("INSERT INTO security_events(user_id,event_type,details) VALUES (?,'automation_retry_reviewed',?)",[context.user.id,JSON.stringify({kind:retryAutomation[1],id,company_id:context.user.companyId})]);
    return {queued:true};
  }
  if(path==='/api/user/preferences/sidebar-order'&&['GET','PUT'].includes(method)){
    const key=`user-sidebar-order:${context.user.id}`;
    if(method==='GET')return {order:normalizeSidebarOrder(asJson(get('SELECT value FROM settings WHERE key=?',[key])?.value,null))};
    let order;try{order=normalizeSidebarOrder(body?.order,{strict:true});}catch(error){throw Object.assign(error,{statusCode:400});}
    run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key,JSON.stringify(order),now()]);return {order};
  }
  if(path==='/api/user/preferences/theme'&&['GET','PUT'].includes(method)){
    const key=`user-theme:${context.user.id}`;
    if(method==='GET'){const value=get('SELECT value FROM settings WHERE key=?',[key])?.value;return {theme:['light','dark'].includes(value)?value:null};}
    if(body?.user_id!==undefined&&Number(body.user_id)!==Number(context.user.id))throw Object.assign(Error('A preferência pertence a outro usuário.'),{statusCode:403});
    if(!['light','dark'].includes(body?.theme))throw Object.assign(Error('Tema inválido.'),{statusCode:400});
    run(`INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,[key,body.theme,now()]);
    return {theme:body.theme};
  }
  if(method==='GET'&&path==='/api/notifications/agenda')return agendaNotices(context.user.companyId);
  if(method==='GET'&&path==='/api/dashboard/response-trend')return responseTrend(context.user.companyId,{start:url.searchParams.get('start'),end:url.searchParams.get('end')});
  if (method === 'GET' && path === '/api/dashboard') {
    const data=dashboard(url,context.user.companyId);
    if(url.searchParams.get('include')==='preferences')data.preferences=dashboardPreferences(context.user);
    return data;
  }
  if (method === 'GET' && path === '/api/dashboard/preferences') return dashboardPreferences(context.user);
  if (method === 'PUT' && path === '/api/dashboard/preferences') {
    if(body.layout!==undefined){const layout=saveOverviewLayout(context.user.companyId,context.user.id,body.layout);return {layout};}
    const allowed = ['sales_value_cents','received_messages','sent_messages','completed_tasks','overdue_tasks','undated_tasks','human_conversations','ai_conversations','closed_conversations','unread_in_period','active_days','pending_tasks','new_contacts', 'open_conversations', 'unanswered_conversations', 'response_minutes', 'pipeline_value', 'won_deals', 'active_leads', 'mqls', 'sqls', 'handoffs'];
    const cards = [...new Set((body.cards || []).filter(card => allowed.includes(card)))].slice(0, 8);
    run(`INSERT INTO settings (key,value,updated_at) VALUES (?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at`, [`dashboard:${context.user.id}`, JSON.stringify({ cards }), now()]);
    return { cards };
  }
  const toolsMatch=path.match(/^\/api\/conversations\/(\d+)\/message-tools$/);
  if(toolsMatch&&method==='GET'){
    const id=parseId(toolsMatch[1]);if(!conversationList(context.user.companyId,{id,limit:1})[0])throw Object.assign(new Error('Conversa não encontrada.'),{statusCode:404});
    const preferences=messagePreferences(context.user.companyId,context.user.id,id),filter=url.searchParams.get('filter'),query=String(url.searchParams.get('q')||'').slice(0,200);
    if(!['favorites','pinned','hidden','search'].includes(filter))throw Object.assign(new Error('Filtro inválido.'),{statusCode:400});
    const ids=filter==='search'?null:preferences[filter]||[];
    const messages=ids?.length===0?[]:all(`SELECT m.*,u.name AS sender_name,u.avatar AS sender_avatar FROM messages m LEFT JOIN users u ON u.id=m.sender_id WHERE m.conversation_id=? ${ids?'AND m.id IN ('+ids.map(()=>'?').join(',')+')':'AND instr(lower(m.content),lower(?))>0'} ORDER BY m.id DESC LIMIT 100`,[id,...(ids||[query])]).reverse().map(messageForClient);
    return {messages,preferences,limit:100};
  }
  const actionMatch=path.match(/^\/api\/conversations\/(\d+)\/messages\/(\d+)\/actions$/);
  if(actionMatch&&method==='POST')return messageAction({companyId:context.user.companyId,userId:context.user.id,conversationId:parseId(actionMatch[1]),messageId:parseId(actionMatch[2]),body,loadMedia:prepareConversationMedia});
  if(actionMatch&&method==='GET'){
    const item=ownedMessage(context.user.companyId,parseId(actionMatch[1]),parseId(actionMatch[2]));
    return {id:item.id,content:item.content,type:item.type,direction:item.direction,status:item.status,created_at:item.created_at,provider_message_id:item.whatsapp_message_id,delivery_times:item.metadata.delivery_times||{},delivery_error:item.metadata.delivery_error||null,simulated:Boolean(item.metadata.simulated)};
  }
  const conversationMedia=path.match(/^\/api\/conversations\/(\d+)\/messages\/(\d+)\/media$/);
  if(method==='GET'&&conversationMedia)return prepareConversationMedia(context.user.companyId,conversationMedia[1],conversationMedia[2],{playback:url.searchParams.get('playback')==='1'})();
  if(method==='GET'&&path==='/api/inbox/bootstrap'){
    const conversations=decorateInbox(context.user.companyId,context.user.id,conversationList(context.user.companyId));
    const selected=url.searchParams.get('conversation_id')?parseId(url.searchParams.get('conversation_id')):url.searchParams.get('open_first')==='1'?conversations[0]?.id:null;
    const conversation=selected?{...getConversation(selected,context.user.companyId,{limit:50,before:null}),inbox_preferences:inboxPreference(context.user.companyId,context.user.id,selected),message_preferences:messagePreferences(context.user.companyId,context.user.id,selected)}:null;
    return {...inboxListDelta(conversations,context,{enabled:url.searchParams.get('list_delta')==='1',bootstrap:true}),conversation};
  }
  if(method==='POST'&&path==='/api/conversations')return createManualConversation(context.user.companyId,context.user.id,body);
  const conversationTransfer=path.match(/^\/api\/conversations\/(\d+)\/transfer$/);
  if(conversationTransfer&&method==='GET')return conversationTransferOptions(context,parseId(conversationTransfer[1]));
  if(conversationTransfer&&method==='POST')return transaction(()=>{
    if(!body||typeof body!=='object'||Array.isArray(body)||!Object.hasOwn(body,'owner_id')||Object.keys(body).some(key=>key!=='owner_id'))throw Object.assign(new Error('Informe somente o responsável para a transferência.'),{statusCode:400});
    const id=parseId(conversationTransfer[1]),options=conversationTransferOptions(context,id),transfer=transferContactOwner(context,{contactId:options.contact_id,ownerId:body.owner_id,conversationId:id});return {conversation:getConversation(id,context.user.companyId),transfer,...transfer};
  });
  const businessFields=path.match(/^\/api\/conversations\/(\d+)\/business-fields$/);if(businessFields&&method==='PATCH')return updateConversationBusiness({...context,workflowIdempotencyKey:request.headers?.['idempotency-key'],workflowExpectedVersion:request.headers?.['if-match']},parseId(businessFields[1]),body);
  if (method === 'GET' && path === '/api/conversations') return decorateInbox(context.user.companyId,context.user.id,conversationList(context.user.companyId));
  if(method==='GET'&&path==='/api/inbox/notifications')return inboxNotifications(context.user.companyId,context.user.id);
  if(method==='GET'&&path==='/api/notifications/summary')return notificationSummary(context.user.companyId,context.user.id);
  const inboxAction=path.match(/^\/api\/conversations\/(\d+)\/list-actions$/);
  if(method==='POST'&&inboxAction)return conversationListAction(context.user.companyId,context.user.id,parseId(inboxAction[1]),body);
  if(path==='/api/inbox/tags'){if(method==='GET')return url.searchParams.get('details')==='1'?{names:inboxTags(context.user.companyId),colors:inboxTagColors(context.user.companyId)}:inboxTags(context.user.companyId);if(['POST','PATCH','DELETE'].includes(method))return editInboxTags(context.user.companyId,method,body);}
  const contactTags=path.match(/^\/api\/contacts\/(\d+)\/tags$/);
  if(method==='PATCH'&&contactTags)return toggleInboxContactTag(context.user.companyId,parseId(contactTags[1]),body);
  if(method==='PUT'&&contactTags)return {tags:setInboxContactTags(context.user.companyId,parseId(contactTags[1]),body?.tags)};
  if(method==='GET'&&path==='/api/inbox/updates'){
    const conversations=decorateInbox(context.user.companyId,context.user.id,conversationList(context.user.companyId));
    const selectedId=url.searchParams.get('conversation_id')?parseId(url.searchParams.get('conversation_id')):null;
    const afterId=Number(url.searchParams.get('after_id')||0);
    if(!Number.isSafeInteger(afterId)||afterId<0)throw Object.assign(new Error('Cursor inválido.'),{statusCode:400});
    const selected=selectedId?conversations.find(item=>item.id===selectedId):null;
    if(selectedId&&!selected)throw Object.assign(new Error('Conversa não encontrada.'),{statusCode:404});
    const messages=selectedId?all(`SELECT m.*,u.name AS sender_name,u.avatar AS sender_avatar FROM messages m LEFT JOIN users u ON u.id=m.sender_id
      WHERE m.conversation_id=? AND m.id>? ORDER BY m.id LIMIT 100`,[selectedId,afterId]).map(messageForClient):[];
    const statuses=selectedId?all("SELECT id,status,whatsapp_message_id,json_extract(metadata,'$.reaction') AS reaction,json_extract(metadata,'$.reaction_received') AS reaction_received FROM messages WHERE conversation_id=? AND id<=? ORDER BY id DESC LIMIT 100",[selectedId,afterId]):[];
    const list=inboxListDelta(conversations,context,{enabled:url.searchParams.get('list_delta')==='1',previousVersion:url.searchParams.get('list_version')||''});
    return {...list,funnel_stages:inboxFunnelStages(context.user.companyId),conversation:selected?{...selected,...(url.searchParams.get('contact_details')==='1'?contactSummaryFields(context.user.companyId,selectedId):{}),chatbot_run:conversationChatbotState(context.user.companyId,selectedId),agent_available:conversationAgentAvailable(context.user.companyId),inbox_preferences:inboxPreference(context.user.companyId,context.user.id,selectedId),message_preferences:messagePreferences(context.user.companyId,context.user.id,selectedId)}:null,messages,statuses,cursor:Math.max(afterId,...messages.map(message=>message.id))};
  }
  if(method==='GET'&&path==='/api/email/inbox')return gmailInbox(context.user.companyId,{query:url.searchParams.get('q')||'',maxResults:url.searchParams.get('limit')||30,folder:url.searchParams.get('folder')||'inbox',start:url.searchParams.get('start')||'',end:url.searchParams.get('end')||'',pageToken:url.searchParams.get('page_token')||'',force:url.searchParams.get('refresh')==='1'});
  let emailMessageMatch=path.match(/^\/api\/email\/messages\/([A-Za-z0-9_-]+)$/);
  if(method==='GET'&&emailMessageMatch)return gmailMessage(context.user.companyId,emailMessageMatch[1]);
  if(method==='POST'&&emailMessageMatch&&body?.action==='read')return markGmailRead(context.user.companyId,emailMessageMatch[1]);
  if(method==='POST'&&['/api/email/drafts','/api/email/send'].includes(path)){
    let business=null;
    if(body?.deal_id!==undefined){
      const id=parseId(body.deal_id);business=get('SELECT d.id,d.contact_id,d.workflow_uuid FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.id=? AND ct.company_id=?',[id,context.user.companyId]);
      if(!business)throw Object.assign(new Error('Negócio não encontrado.'),{statusCode:404});
      if(!body.expected_deal_uuid||body.expected_deal_uuid!==business.workflow_uuid)throw Object.assign(new Error('O negócio mudou. Atualize antes de enviar o e-mail.'),{statusCode:409});
    }
    const result=await (path.endsWith('/send')?sendGmailMessage(context.user.companyId,body||{}):saveGmailDraft(context.user.companyId,body||{}));
    if(business&&(result.sent===true||result.draft===true)){
      const current=get('SELECT d.id FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.id=? AND d.workflow_uuid=? AND ct.company_id=?',[business.id,business.workflow_uuid,context.user.companyId]);
      if(current)run("INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description,metadata) VALUES(?,?,'human',?,?,?,?)",[business.contact_id,business.id,context.user.id,result.sent?'email_sent':'email_draft_saved',result.sent?'E-mail enviado pelo negócio.':'Rascunho de e-mail salvo pelo negócio.',JSON.stringify({company_id:context.user.companyId,deal_uuid:business.workflow_uuid,email_id:result.id,subject:String(body.subject||'').slice(0,300)})]);
    }
    return result;
  }
  // Compatibilidade com abas antigas: o executor agora é centralizado no Cron da
  // Vercel para não criar uma disputa de escrita por aba aberta.
  if (method === 'POST' && path === '/api/scheduled-messages/process') return { processed:0, sent:0, failed:0, executor:'cron' };

  let match = path.match(/^\/api\/conversations\/(\d+)$/);
  if (method === 'GET' && match) {
    return readConversationPage(url, context);
  }
  if (method === 'PATCH' && match) {return transaction(()=>{
    const id = parseId(match[1]);
    const owned=conversationList(context.user.companyId,{id,limit:1})[0];if(!owned)throw Object.assign(new Error('Conversa não encontrada.'),{statusCode:404});
    if(owned.channel==='instagram'&&body?.mode&&body.mode!=='human')throw Object.assign(new Error('O Direct está disponível para atendimento humano. A automação de WhatsApp não se aplica a este canal.'),{statusCode:409});
    if(body?.mode&&!['human','autopilot','copilot'].includes(body.mode))throw Object.assign(new Error('Modo de atendimento inválido.'),{statusCode:400});
    const allowed = ['status', 'mode', 'priority', 'assigned_to', 'next_action'];
    const entries = Object.entries(body || {}).filter(([key]) => allowed.includes(key));
    if (!entries.length) throw Object.assign(new Error('Nenhum campo permitido foi informado'), { statusCode: 400 });
    if(body.assigned_to!==undefined)transferContactOwner(context,{contactId:owned.contact_id,ownerId:body.assigned_to,conversationId:id});const otherEntries=entries.filter(([key])=>key!=='assigned_to');
    const sets = otherEntries.map(([key]) => `${key}=?`).join(', ');
    if(body.mode!==undefined||body.status==='closed')cancelConversationChatbot(context.user.companyId,id,body.status==='closed'?'conversation_closed':'operator_mode_changed');
    if(body.mode==='human')recordAgentHumanIntervention(context.user.companyId,id,{explicit:true});else if(body.mode==='autopilot'||body.mode==='copilot')clearAgentHumanIntervention(context.user.companyId,id);
    if(otherEntries.length)run(`UPDATE conversations SET ${sets}, updated_at=? WHERE id=?`, [...otherEntries.map(([, value]) => value), now(), id]);
    if (body.mode === 'human') {
      run("UPDATE scheduled_messages SET status='cancelled',payload=json_set(payload,'$.cancel_reason','conversation_paused') WHERE conversation_id=? AND status='scheduled' AND claimed_at IS NULL AND json_extract(payload,'$.automatic')=1",[id]);
      const item = owned;
      run(`INSERT INTO activities (contact_id, conversation_id, actor_type, action, description)
        VALUES (?, ?, 'human', 'human_takeover', 'Atendimento assumido por uma pessoa.')`, [item.contact_id, id]);
    }
    return url.searchParams.get('compact')==='1'?{id,mode:get('SELECT mode FROM conversations WHERE id=?',[id]).mode,chatbot_run:conversationChatbotState(context.user.companyId,id),agent_available:conversationAgentAvailable(context.user.companyId)}:getConversation(id, context.user.companyId);
  });}

  match = path.match(/^\/api\/conversations\/(\d+)\/schedules$/);
  if (method === 'GET' && match) return getConversation(parseId(match[1]),context.user.companyId).schedules;
  if(method==='POST'&&match){requirePermission(context,'conversations.edit');if(body?.items?.some(item=>['reminder','calendar'].includes(item.kind)))requirePermission(context,'tasks.create');return saveConversationSchedules(context.user.companyId,context.user.id,parseId(match[1]),body);}

  match = path.match(/^\/api\/scheduled-messages\/(\d+)$/);
  if(method==='DELETE'&&match){requirePermission(context,'conversations.edit');const id=parseId(match[1]);const item=get(`SELECT sm.id FROM scheduled_messages sm JOIN conversations c ON c.id=sm.conversation_id JOIN contacts ct ON ct.id=c.contact_id
    WHERE sm.id=? AND ct.company_id=? AND sm.status='scheduled'`,[id,context.user.companyId]);if(!item)throw Object.assign(new Error('Agendamento não encontrado ou já processado.'),{statusCode:404});run("UPDATE scheduled_messages SET status='cancelled' WHERE id=?",[id]);return {cancelled:true};}

  match = path.match(/^\/api\/conversations\/(\d+)\/messages$/);
  if(method==='POST'&&match){
    const input=prepareConversationTextDelivery(context.user.companyId,context.user,parseId(match[1]),body);
    return finishConversationTextDelivery(input,await input.send());
  }

  match=path.match(/^\/api\/conversations\/(\d+)\/attachments$/);
  if(method==='POST'&&match){
    const input=prepareConversationAttachmentDelivery(context.user.companyId,context.user,parseId(match[1]),body);
    return finishConversationAttachmentDelivery(input,await input.send());
  }

  match = path.match(/^\/api\/conversations\/(\d+)\/audio$/);
  if(method==='POST'&&match)return deliverConversationAudio(prepareConversationAudioInput(context.user.companyId,context.user.id,parseId(match[1]),body));

  if (method === 'POST' && path === '/api/simulate/inbound') {
    requireRole(context, ['admin', 'manager']);
    const incoming = createInbound({ phone: body?.phone || '+5511999990000', name: body?.name || 'Lead de teste', content: body?.content, companyId: context.user.companyId });
    const agent = incoming.duplicate ? null : await processInboundMessage(incoming.conversation.id, incoming.messageId);
    return { conversationId: incoming.conversation.id, messageId: incoming.messageId, agent };
  }

  const dealActivityMatch=path.match(/^\/api\/deals\/(\d+)\/activity$/);
  if(method==='GET'&&dealActivityMatch)return dealActivity(context.user.companyId,parseId(dealActivityMatch[1]),Object.fromEntries(url.searchParams));
  if (method === 'GET' && path === '/api/pipelines') return companyPipelines(context.user.companyId);
  const pipelineArchiveMatch=path.match(/^\/api\/pipelines\/(\d+)$/);
  if(method==='DELETE'&&pipelineArchiveMatch){
    const companyId=context.user.companyId,pipelineId=parseId(pipelineArchiveMatch[1]);
    requirePipelineDeleteAdmin(companyId,context.user.id);
    validatePipelineDeletionIdentity(companyId,pipelineId,body);
    return workflowIdempotent(companyId,`pipeline:${pipelineId}:archive`,request.headers?.['idempotency-key'],body,null,()=>archivePipeline(companyId,pipelineId,context.user.id,body));
  }
  if(method==='GET'&&path==='/api/pipeline-stages')return inboxFunnelStages(context.user.companyId);
  if (method === 'POST' && path === '/api/pipelines') {
    requirePermission(context,'pipelines.create');
    const name = String(body.name || '').trim().slice(0, 80);
    if (!name) throw Object.assign(new Error('Informe o nome do funil'), { statusCode: 400 });
    const input=body.stages===undefined?['Entrada','Em andamento','Concluído']:body.stages;
    if(!Array.isArray(input)||input.length<1||input.length>12||input.some(label=>typeof label!=='string'||!label.trim()||label.trim().length>80))throw Object.assign(new Error('Informe de 1 a 12 etapas, com nomes de até 80 caracteres.'),{statusCode:400});
    const labels=input.map(label=>label.trim());if(new Set(labels.map(label=>label.toLocaleLowerCase('pt-BR'))).size!==labels.length)throw Object.assign(new Error('Use nomes diferentes para cada etapa.'),{statusCode:400});
    return transaction(()=>{
      const result = run(`INSERT INTO pipelines (company_id,name,kind,color) VALUES (?,?,'custom',?)`, [context.user.companyId,name,body.color || '#246044']);
      const pipelineId = Number(result.lastInsertRowid);
      labels.forEach((label,index)=>run(`INSERT INTO pipeline_stages (name,position,color,probability,is_closed,pipeline_id,display_name,local_position,company_id) VALUES (?,?,?,?,0,?,?,?,?)`,[`${pipelineId}:${context.user.companyId}:${label}`,pipelineId*100+index+1,body.color||'#62B98C',Math.min(100,index*40),pipelineId,label,index+1,context.user.companyId]));
      const {workflow_uuid,...created}=get('SELECT * FROM pipelines WHERE id=?',[pipelineId]);return {...created,pipeline_uuid:workflow_uuid};
    });
  }

  if (method === 'GET' && path === '/api/pipeline') {
    const pipeline = url.searchParams.get('pipeline_id')
      ? get('SELECT * FROM pipelines WHERE id=? AND company_id=?', [parseId(url.searchParams.get('pipeline_id')),context.user.companyId])
      : get('SELECT * FROM pipelines WHERE company_id=? AND archived_at IS NULL ORDER BY is_default DESC, id LIMIT 1',[context.user.companyId]);
    if (!pipeline){if(url.searchParams.get('pipeline_id'))throw Object.assign(new Error('Funil não encontrado'),{statusCode:404});return {pipeline:null,stages:[],deals:[],pipelines:[],users:companyOwnerCandidates(context.user.companyId),lead_sources:leadSources(context.user.companyId,{includeInactive:true}),closed:{won:0,lost:0},workflow_enabled:false};}
    const requestedStatus=url.searchParams.get('status');if(requestedStatus&&!['open','won','lost','all','deleted'].includes(requestedStatus))throw Object.assign(new Error('Status inválido.'),{statusCode:400});
    const periodStart=url.searchParams.get('start'),periodEnd=url.searchParams.get('end');if((periodStart||periodEnd)&&(!/^\d{4}-\d{2}-\d{2}$/.test(periodStart||'')||!/^\d{4}-\d{2}-\d{2}$/.test(periodEnd||'')||periodStart>periodEnd))throw Object.assign(new Error('Período inválido.'),{statusCode:400});
    const statusClause = requestedStatus==='all'||requestedStatus==='deleted'?'':requestedStatus?`AND d.status='${requestedStatus}'`:pipeline.kind === 'customers' ? "AND d.status IN ('open','won')" : "AND d.status='open'";
    const companyId = context.user.companyId;
    const includeWorkspace = url.searchParams.get('include') === 'workspace';
    const periodClause = periodStart ? `AND substr(CASE WHEN d.status='open'
      THEN COALESCE(NULLIF(d.admitted_at,''),d.created_at) ELSE d.closed_at END,1,10) BETWEEN ? AND ?` : '';
    const readDeleted=()=>all('SELECT id,payload,deleted_at FROM deleted_deals WHERE company_id=? AND pipeline_id=? ORDER BY id DESC',[companyId,pipeline.id])
      .map(row=>({...JSON.parse(row.payload),deleted_archive_id:row.id,deleted_at:row.deleted_at,status:'deleted'}))
      .filter(deal=>!periodStart||String(deal.deleted_at||deal.closed_at||'').slice(0,10)>=periodStart&&String(deal.deleted_at||deal.closed_at||'').slice(0,10)<=periodEnd);
    if(url.searchParams.get('order_only')==='1'){
      const records=requestedStatus==='deleted'?readDeleted():all(`SELECT d.id,d.workflow_uuid,d.contact_id,d.stage_id,d.status,d.created_at,${dealRecordVersionSql()} AS record_version FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE s.pipeline_id=? AND ct.company_id=? ${statusClause} ${periodClause}`,[pipeline.id,companyId,...(periodStart?[periodStart,periodEnd]:[])]);
      const order=withContactReceivedOrder(companyId,records.map(withDealRecordVersion)).map(({id,workflow_uuid,record_version,contact_id,stage_id,status,last_inbound_at,last_inbound_id,inbound_sort_ms,deleted_archive_id})=>({id,workflow_uuid:workflow_uuid??null,...(record_version?{record_version}:{}),contact_id,stage_id,status,last_inbound_at,last_inbound_id,inbound_sort_ms,...(deleted_archive_id?{deleted_archive_id}:{})}));
      const order_version=createHash('sha256').update(JSON.stringify({companyId,pipeline:pipeline.id,status:requestedStatus||null,start:periodStart,end:periodEnd,order})).digest('hex');
      return {order_version,order:url.searchParams.get('order_version')===order_version?null:order};
    }
    const stages = all(`SELECT s.*,w.config AS workflow_policy,COALESCE(ps.display_name,s.display_name,s.name) AS name,COALESCE(ps.local_position,s.local_position) AS effective_position FROM pipeline_stages s
      LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=? LEFT JOIN workflow_stage_policies w ON w.stage_id=s.id AND w.company_id=s.company_id
      WHERE s.pipeline_id=? AND s.company_id=? AND COALESCE(ps.is_visible,1)=1 ORDER BY effective_position,s.position`, [context.user.companyId,pipeline.id,context.user.companyId]).map(withStageType);
    const sources = includeWorkspace || requestedStatus !== 'deleted'
      ? leadSources(companyId,{includeInactive:true})
      : null;
    let deals;
    if (requestedStatus === 'deleted') {
      deals = readDeleted();
    } else {
      deals = all(`SELECT d.*,${dealRecordVersionSql()} AS record_version, ct.name AS contact_name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS contact_display_name, COALESCE(o.name,ct.company) AS company, ct.phone,ct.email,ct.commercial_type,ct.lifecycle,ct.source,ct.segment,ct.notes AS sdr_notes,ct.organization_id, u.name AS owner_name, u.avatar AS owner_avatar,
        cv.id AS conversation_id, cv.summary AS ai_summary, cv.next_action
        FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id LEFT JOIN organizations o ON o.id=COALESCE(d.organization_id,ct.organization_id) AND o.company_id=ct.company_id LEFT JOIN users u ON u.id=d.owner_id
        LEFT JOIN conversations cv ON cv.id=(SELECT id FROM conversations WHERE contact_id=d.contact_id ORDER BY id DESC LIMIT 1)
        JOIN pipeline_stages s ON s.id=d.stage_id WHERE s.pipeline_id=? AND ct.company_id=? ${statusClause} ${periodClause}`,
        [pipeline.id,companyId,...(periodStart ? [periodStart,periodEnd] : [])]);
      deals = decorateDealSources(companyId,deals,sources);
    }
    deals = withContactReceivedOrder(companyId,deals.map(withDealRecordVersion));
    const closed = get(`SELECT SUM(CASE WHEN d.status='won' THEN 1 ELSE 0 END) AS won, SUM(CASE WHEN d.status='lost' THEN 1 ELSE 0 END) AS lost
      FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE s.pipeline_id=? AND ct.company_id=?`, [pipeline.id, context.user.companyId]);
    const result={ pipeline, stages, workflow_enabled:workflowEnabled(companyId,stages[0]?.id||0), deals:attachDealTaskActivity(context.user.companyId,deals), closed: { won: Number(closed?.won || 0), lost: Number(closed?.lost || 0) } };
    if(includeWorkspace){result.pipelines=companyPipelines(companyId);result.users=companyOwnerCandidates(companyId);result.lead_sources=sources;}
    return result;
  }

  const intake=path.match(/^\/api\/pipelines\/(\d+)\/intake$/),admission=path.match(/^\/api\/deals\/(\d+)\/admission$/);
  if(intake||admission)throw Object.assign(new Error('A aprovação de entrada foi removida. Classifique o tipo do contato.'),{statusCode:410});

  const editorMatch=path.match(/^\/api\/pipelines\/(\d+)\/editor$/);if(method==='GET'&&editorMatch){const pipelineId=parseId(editorMatch[1]);if(!get('SELECT 1 FROM pipelines WHERE id=? AND company_id=? AND archived_at IS NULL',[pipelineId,context.user.companyId]))throw Object.assign(new Error('Funil não encontrado.'),{statusCode:404});return {deletion:pipelineDeletionMetadata(context.user.companyId,pipelineId,context.user.id),stages:inboxFunnelStages(context.user.companyId),outcomes:all('SELECT outcome,target_stage_id FROM pipeline_outcome_rules WHERE company_id=? AND source_pipeline_id=? AND is_active=1',[context.user.companyId,pipelineId]),conversation_rules:all('SELECT stage_id,trigger_phrases FROM conversation_stage_rules WHERE company_id=? AND stage_id IN(SELECT id FROM pipeline_stages WHERE pipeline_id=?)',[context.user.companyId,pipelineId]).map(r=>({...r,trigger_phrases:asJson(r.trigger_phrases,[])}))};}
  match = path.match(/^\/api\/pipelines\/(\d+)\/stages$/);
  if (method === 'PUT' && match) {
    requirePermission(context,'pipelines.edit');
    const pipelineId = parseId(match[1]);
    const pipeline=get('SELECT * FROM pipelines WHERE id=? AND company_id=?',[pipelineId,context.user.companyId]);
    if (!pipeline||pipeline.archived_at) throw Object.assign(new Error('Funil não encontrado nas listas ativas.'), { statusCode: 404 });
    if(body?.expected_uuid!==undefined){validatePipelineDeletionIdentity(context.user.companyId,pipelineId,body);if(body.expected_version!==pipelineDeletionMetadata(context.user.companyId,pipelineId,context.user.id).version)throw Object.assign(new Error('O funil foi alterado. Reabra a edição antes de salvar.'),{statusCode:409});}
    const name=body?.name===undefined?pipeline.name:String(body.name??'').trim();
    if (!name || name.length>80) throw Object.assign(new Error('Informe um nome de funil com até 80 caracteres.'),{statusCode:400});
    if (get('SELECT 1 FROM pipelines WHERE company_id=? AND id<>? AND lower(name)=lower(?)',[context.user.companyId,pipelineId,name])) throw Object.assign(new Error('Já existe um funil com esse nome nesta conta.'),{statusCode:409});
    const requested = Array.isArray(body?.stages) ? body.stages.slice(0, 12) : [];
    if (!requested.length) throw Object.assign(new Error('Mantenha pelo menos uma etapa no pipeline.'), { statusCode: 400 });
    const existing = all(`SELECT s.id FROM pipeline_stages s LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=?
      WHERE s.pipeline_id=? AND s.company_id=? AND COALESCE(ps.is_visible,1)=1`, [context.user.companyId,pipelineId,context.user.companyId]);
    const suppliedIds=requested.filter(item=>item.id!==null&&item.id!==undefined&&item.id!=='').map(item=>Number(item.id));
    if(suppliedIds.some(id=>!Number.isSafeInteger(id)||id<1)||new Set(suppliedIds).size!==suppliedIds.length)throw Object.assign(new Error('Etapas inválidas ou repetidas.'),{statusCode:400});
    const labels=requested.map(item=>String(item.name||'').trim().toLocaleLowerCase('pt-BR'));if(new Set(labels).size!==labels.length)throw Object.assign(new Error('Use nomes diferentes nas etapas.'),{statusCode:400});
    const requestedIds = new Set(suppliedIds);
    for (const stage of existing.filter(item => !requestedIds.has(item.id))) {
      const used = get(`SELECT COUNT(*) AS count FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.stage_id=? AND ct.company_id=?`, [stage.id,context.user.companyId]);
      if (used.count) throw Object.assign(new Error('Mova os negócios da etapa antes de removê-la.'), { statusCode: 409 });
    }
    transaction(() => {
      snapshotWorkflowVersion(context.user.companyId,pipelineId,context.user.id);
      if (pipeline.name.toLowerCase()==='retomada') run('INSERT OR IGNORE INTO settings(key,value) VALUES (?,?)',[`company:${context.user.companyId}:recovery_pipeline_id`,String(pipelineId)]);
      run('UPDATE pipelines SET name=? WHERE id=? AND company_id=?',[name,pipelineId,context.user.companyId]);
      for (const stage of existing.filter(item => !requestedIds.has(item.id))) run(`INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES (?,?,?,?,0)
        ON CONFLICT(company_id,stage_id) DO UPDATE SET is_visible=0`, [context.user.companyId,stage.id,'Etapa removida',999]);
      if(body?.automations)savePipelineOutcomes(context.user.companyId,pipelineId,body.automations);
      const saveConversationRules=requested.some(item=>Object.hasOwn(item,'trigger_phrases'));
      if(saveConversationRules)run('DELETE FROM conversation_stage_rules WHERE company_id=? AND stage_id IN (SELECT id FROM pipeline_stages WHERE pipeline_id=?)',[context.user.companyId,pipelineId]);
      requested.forEach((item,index) => {
        const label = String(item.name || '').trim().slice(0,80);
        if (!label) throw Object.assign(new Error('Todas as etapas precisam de um nome.'), { statusCode: 400 });
        let stageId = Number(item.id);
        if (item.id!==null&&item.id!==undefined&&item.id!==''&&Number.isSafeInteger(stageId)&&stageId>0) {
          const allowed = get('SELECT 1 FROM pipeline_stages WHERE id=? AND pipeline_id=? AND company_id=?', [stageId,pipelineId,context.user.companyId]);
          if (!allowed) throw Object.assign(new Error('Etapa inválida.'), { statusCode: 400 });
        } else {
          const nextPosition = Number(get('SELECT COALESCE(MAX(position),0)+1 AS value FROM pipeline_stages').value);
          const created = run(`INSERT INTO pipeline_stages(name,position,color,probability,is_closed,pipeline_id,display_name,local_position,company_id) VALUES (?,?,?,?,0,?,?,?,?)`, [`${pipelineId}:${context.user.companyId}:${Date.now()}:${index}`,nextPosition,['#B8F24A','#79CD78','#62B98C','#3C8D68','#246044'][index%5],Math.min(95,index*20),pipelineId,label,index+1,context.user.companyId]);
          stageId = Number(created.lastInsertRowid);
        }
        run(`INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES (?,?,?,?,1)
          ON CONFLICT(company_id,stage_id) DO UPDATE SET display_name=excluded.display_name,local_position=excluded.local_position,is_visible=1`, [context.user.companyId,stageId,label,index+1]);
        if(saveConversationRules){
          const phrases=[...new Set((Array.isArray(item.trigger_phrases)?item.trigger_phrases:String(item.trigger_phrases||'').split(/[,;\n]/)).map(value=>String(value).trim().slice(0,120)).filter(Boolean))].slice(0,20);
          if(phrases.length)run('INSERT INTO conversation_stage_rules(company_id,stage_id,trigger_phrases,is_active,updated_at) VALUES (?,?,?,1,?)',[context.user.companyId,stageId,JSON.stringify(phrases),now()]);
        }
      });
      bumpWorkflowStructure(context.user.companyId,pipelineId,context.user.id);
    });
    const stages=all(`SELECT s.id,COALESCE(ps.display_name,s.display_name,s.name) AS name,COALESCE(ps.local_position,s.local_position,s.position) AS local_position
      FROM pipeline_stages s LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=?
      WHERE s.pipeline_id=? AND s.company_id=? AND COALESCE(ps.is_visible,1)=1 ORDER BY local_position`,[context.user.companyId,pipelineId,context.user.companyId]);
    return { updated: true, name, stages };
  }

  if (method === 'POST' && path === '/api/deals') {
    validateDealLeadFields(context.user.companyId,{lead_source_id:body.lead_source_id,lead_temperature:Object.hasOwn(body,'lead_temperature')?body.lead_temperature:body.contact?.temperature});
    const selectedSource=body.lead_source_id?leadSources(context.user.companyId).find(source=>source.id===Number(body.lead_source_id)):null;
    const stageId = parseId(body?.stage_id);
    const stage = get(`SELECT s.id,s.pipeline_id,COALESCE(ps.display_name,s.display_name,s.name) AS name
      FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=?
      WHERE s.id=? AND p.company_id=? AND s.company_id=? AND p.archived_at IS NULL AND COALESCE(ps.is_visible,1)=1`, [context.user.companyId,stageId,context.user.companyId,context.user.companyId]);
    if (!stage) throw Object.assign(new Error('Etapa do pipeline não encontrada.'), { statusCode: 404 });
    const title = String(body?.title || '').trim().slice(0, 160);
    if (!title) throw Object.assign(new Error('Informe o nome do negócio.'), { statusCode: 400 });
    let contact; const contactInput = body?.contact || {};
    if (body?.contact_id) {
      contact = get('SELECT id,name FROM contacts WHERE id=? AND company_id=?', [parseId(body.contact_id), context.user.companyId]);
      if (!contact) throw Object.assign(new Error('Contato não encontrado nesta empresa.'), { statusCode: 404 });
    } else {
      const name = String(contactInput.name || title).trim().slice(0, 120);
      const rawPhone = String(contactInput.phone || '').trim();
      const actualPhone = rawPhone ? normalizedPhone(rawPhone) : null;
      if (actualPhone) contact = get('SELECT id,name FROM contacts WHERE company_id=? AND phone=?', [context.user.companyId,actualPhone]);
      if (!contact) {
        const company = String(contactInput.company || '').trim().slice(0,120) || null;
        let organizationId = null;
        if (company) {
          run('INSERT OR IGNORE INTO organizations(company_id,name) VALUES (?,?)', [context.user.companyId,company]);
          organizationId = get('SELECT id FROM organizations WHERE company_id=? AND name=?', [context.user.companyId,company])?.id || null;
          run(`UPDATE organizations SET phone=?,email=?,socials=?,website=?,domain=?,segment=?,updated_at=? WHERE id=? AND company_id=?`, [String(contactInput.company_phone||'').trim().slice(0,30)||null,String(contactInput.company_email||'').trim().slice(0,160)||null,String(contactInput.company_socials||'').trim().slice(0,300)||null,String(contactInput.company_website||'').trim().slice(0,240)||null,String(contactInput.company_website||'').trim().slice(0,240)||null,String(contactInput.segment||'').trim().slice(0,100)||null,now(),organizationId,context.user.companyId]);
        }
        const globallyUsed = actualPhone && get('SELECT 1 FROM contacts WHERE phone=?', [actualPhone]);
        const storedPhone = !actualPhone || globallyUsed ? `manual:${context.user.companyId}:${Date.now()}:${randomBytes(4).toString('hex')}` : actualPhone;
        const source=selectedSource?.code||(['manual','whatsapp','instagram','facebook','meta_ads','google_ads','indicacao','organico','outro'].includes(contactInput.source)?contactInput.source:'manual');
        const temperature=Object.hasOwn(body,'lead_temperature')?body.lead_temperature: ['cold','warm','hot'].includes(contactInput.temperature)?contactInput.temperature:null;
        const customFields = { first_name:String(contactInput.first_name||'').slice(0,70), last_name:String(contactInput.last_name||'').slice(0,70), social:String(contactInput.social||'').slice(0,240), lead_temperature:temperature, client_type:String(contactInput.client_type||'').slice(0,80), budget:String(contactInput.budget||'').slice(0,80), payment_method:String(contactInput.payment_method||'').slice(0,80), objective:String(contactInput.objective||'').slice(0,500) };
        if (actualPhone && globallyUsed) customFields.manual_phone = actualPhone;
        const created = run(`INSERT INTO contacts(company_id,phone,name,email,company,organization_id,source,segment,notes,custom_fields,consent_status,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,'unknown',?)`, [context.user.companyId,storedPhone,name,String(contactInput.email||'').trim().slice(0,160)||null,company,organizationId,source,String(contactInput.segment||'').trim().slice(0,100)||null,String(contactInput.notes||'').trim().slice(0,1000)||null,JSON.stringify(customFields),now()]);
        contact = { id:Number(created.lastInsertRowid),name };
      }
    }
    assertContactPipeline(context.user.companyId,contact.id,stage.id);
    const sourceLabels={manual:'Cadastro manual',whatsapp:'WhatsApp',instagram:'Instagram',facebook:'Facebook',meta_ads:'Meta Ads',google_ads:'Google Ads',indicacao:'Indicação',organico:'Orgânico',outro:'Outro'};
    const tags = [...new Set([...String(contactInput.tags || '').split(','),sourceLabels[contactInput.source]].map(tag=>String(tag||'').trim().slice(0,60)).filter(Boolean))].slice(0,12);
    for (const tag of tags) run('INSERT OR IGNORE INTO contact_tags(contact_id,tag) VALUES (?,?)', [contact.id,tag]);
    const valueCents = Math.max(0, Math.round(Number(body?.value_cents) || 0));
    const score = 0;
    const expectedCloseAt = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.expected_close_at || '')) ? body.expected_close_at : null;
    const result = run(`INSERT INTO deals
      (contact_id,stage_id,owner_id,title,value_cents,currency,score,expected_close_at,status,is_manual)
      VALUES (?,?,?,?,?,'BRL',?,?,'open',1)`, [contact.id,stage.id,null,title,valueCents,score,expectedCloseAt]);
    const dealId = Number(result.lastInsertRowid);
    if(body.conversation_id)bindWorkflowDeal(context.user.companyId,parseId(body.conversation_id),dealId,context.user.id);
    setDealLeadFields(context.user.companyId,dealId,{lead_source_id:body.lead_source_id??sourceByCode(context.user.companyId,contactInput.source||get('SELECT source FROM contacts WHERE id=?',[contact.id])?.source||'manual')?.id??null,lead_temperature:Object.hasOwn(body,'lead_temperature')?body.lead_temperature:contactInput.temperature??null},{manual:body.lead_source_id!==undefined});
    run(`INSERT INTO activities(contact_id,deal_id,actor_type,actor_id,action,description)
      VALUES (?,?,'human',?,'deal_created',?)`, [contact.id,dealId,context.user.id,`Negócio criado manualmente: ${title}.`]);
    recordAttribution({companyId:context.user.companyId,contactId:contact.id,dealId,eventType:'first_touch',source:selectedSource?.code||contactInput.source||'manual',medium:'crm',campaign:String(contactInput.campaign||'').trim()||null,destination:stage.name,metadata:{pipeline_id:stage.pipeline_id,stage_id:stage.id}});
    if(get('SELECT admission_status FROM deals WHERE id=?',[dealId])?.admission_status!=='pending')runStageAutomations(dealId, stage.id, context.user.companyId, context.user.id);
    refreshContactLeadScores(contact.id);recalculateContactQualification(contact.id);
    return get(`SELECT d.*,ct.name AS contact_name,ct.whatsapp_profile_name,COALESCE(o.name,ct.company) AS company,
      COALESCE(s.display_name,s.name) AS stage_name,s.pipeline_id
      FROM deals d JOIN contacts ct ON ct.id=d.contact_id LEFT JOIN organizations o ON o.id=ct.organization_id
      JOIN pipeline_stages s ON s.id=d.stage_id WHERE d.id=?`, [dealId]);
  }

  if(method==='POST'&&path==='/api/deals/bulk'){
    const inspectBulkTargets=()=>{
    const input=body?.ids;if(!Array.isArray(input)||!input.length||input.length>500||input.some(id=>!Number.isSafeInteger(id)||id<1))throw Object.assign(new Error('Selecione de 1 a 500 negócios.'),{statusCode:400});
    const ids=[...new Set(input)],action=body.action;if(!['stage','owner','won','lost','delete','classify'].includes(action))throw Object.assign(new Error('Ação inválida.'),{statusCode:400});
    const pipelineId=parseId(body.pipeline_id);if(!get('SELECT id FROM pipelines WHERE id=? AND company_id=?',[pipelineId,context.user.companyId]))throw Object.assign(new Error('Funil não encontrado.'),{statusCode:404});
    const rows=all(`SELECT d.id,d.contact_id,d.status,d.admission_status,d.workflow_uuid FROM deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id WHERE d.id IN (${ids.map(()=>'?').join(',')}) AND ct.company_id=? AND s.pipeline_id=?`,[...ids,context.user.companyId,pipelineId]);
    if(rows.length!==ids.length)throw Object.assign(new Error('Há negócios indisponíveis neste funil. Atualize a lista.'),{statusCode:409});
    if(rows.some(row=>row.admission_status!=='approved'))throw Object.assign(new Error('Esta ação exige negócios aprovados.'),{statusCode:409});
    return {ids,action,pipelineId,rows};};
    let ownerBatch=null;
    if(body?.action==='owner'){requirePermission(context,'deals.edit');ownerBatch=inspectBulkTargets();assertCompanyOwner(context.user.companyId,body.owner_id);}
    const executeBulk=()=>{
    const {ids,action,rows}=ownerBatch||inspectBulkTargets();
    const change=action==='stage'?{stage_id:parseId(body.stage_id),lost_reason:body.lost_reason,lost_reason_id:body.lost_reason_id,lost_reason_details:body.lost_reason_details,recovery_strategy:body.recovery_strategy}:action==='owner'?{owner_id:body.owner_id===null?null:parseId(body.owner_id)}:action==='lost'?{status:'lost',lost_reason:body.lost_reason,lost_reason_id:body.lost_reason_id,lost_reason_details:body.lost_reason_details,recovery_strategy:body.recovery_strategy}:action==='won'?{status:'won'}:{};
    const execute=()=>transaction(()=>{if(action==='classify'){for(const id of new Set(rows.map(row=>row.contact_id)))classifyContact(context.user.companyId,context.user.id,id,body.commercial_type);}else for(const id of ids)mutateDealTransaction(action==='delete'?'DELETE':'PATCH',id,{...change,workflow_expected_version:body.workflow_versions?.[id],workflow_reason:body.workflow_reason,workflow_override:body.workflow_override},{...context,workflowIdempotencyKey:request.headers?.['idempotency-key']});return {updated:ids.length,ids,...(body.return_deals===true&&['stage','won','lost'].includes(action)?{deals:ids.map(id=>({id,workflow_uuid:rows.find(row=>row.id===id).workflow_uuid}))}:{})};});return execute();};return request.headers?.['idempotency-key']?workflowIdempotent(context.user.companyId,path,request.headers['idempotency-key'],body,null,executeBulk):executeBulk();
  }
  match = path.match(/^\/api\/deals\/(\d+)$/);
  if(match&&['PATCH','DELETE'].includes(method))return mutateDeal(method,parseId(match[1]),body,{...context,workflowIdempotencyKey:request.headers?.['idempotency-key'],workflowExpectedVersion:request.headers?.['if-match']});
  const dealNotes=path.match(/^\/api\/deals\/(\d+)\/notes$/);if(dealNotes&&['GET','POST'].includes(method))return handleDealNotes(method,context.user.companyId,parseId(dealNotes[1]),method==='GET'?Object.fromEntries(url.searchParams):body,context,request);
  const dealNote=path.match(/^\/api\/deals\/(\d+)\/notes\/(\d+)$/);if(dealNote&&['PATCH','DELETE'].includes(method))return handleDealNotes(method,context.user.companyId,parseId(dealNote[1]),body,context,request,parseId(dealNote[2]));

  const classification=path.match(/^\/api\/contacts\/(\d+)\/commercial-type$/);
  if(method==='PATCH'&&classification){if(body?.expected_deal_uuid!==undefined){const source=get('SELECT d.* FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.id=? AND d.contact_id=? AND ct.company_id=?',[Number(body.source_deal_id),parseId(classification[1]),context.user.companyId]);if(!source||source.workflow_uuid!==body.expected_deal_uuid||body.expected_version&&workflowEtag(source)!==body.expected_version)throw Object.assign(new Error('O negócio mudou. Atualize a página antes de classificar.'),{statusCode:409});}return classifyContact(context.user.companyId,context.user.id,parseId(classification[1]),body?.commercial_type,{sourceDealId:body?.source_deal_id});}
  if(method==='GET'&&path==='/api/contacts/page')return contactBrowser(context.user.companyId,url);
  if(method==='GET'&&path==='/api/search')return searchRecords(context.user.companyId,url.searchParams.get('q'));
  const dealPeople=path.match(/^\/api\/deals\/(\d+)\/people(?:\/(\d+))?$/),dealCompany=path.match(/^\/api\/deals\/(\d+)\/company$/);
  if(dealPeople){const id=parseId(dealPeople[1]);if(method==='GET'&&!dealPeople[2])return {deal_id:id,...dealPeopleFields(context.user.companyId,id)};if(['POST','PATCH','DELETE'].includes(method)){if(method==='POST'&&dealPeople[2]||method!=='POST'&&!dealPeople[2])throw Object.assign(new Error('Selecione a pessoa do negócio.'),{statusCode:400});const result=mutateDealPerson({...context,workflowExpectedVersion:request.headers?.['if-match'],workflowIdempotencyKey:request.headers?.['idempotency-key']},{method,dealId:id,personId:dealPeople[2]?parseId(dealPeople[2]):null,body});return dealRecords(context.user.companyId,[result])[0];}}
  if(dealCompany&&method==='PATCH'){const result=mutateDealCompany({...context,workflowExpectedVersion:request.headers?.['if-match'],workflowIdempotencyKey:request.headers?.['idempotency-key']},parseId(dealCompany[1]),body);return dealRecords(context.user.companyId,[result])[0];}
  const organizationRead=path.match(/^\/api\/organizations\/(\d+)$/);
  if(organizationRead&&method==='GET')return organizationRecord(context.user.companyId,parseId(organizationRead[1]));
  if(organizationRead&&method==='PATCH'){requirePermission(context,'deals.edit');return saveOrganizationRecord(context.user.companyId,{...body,id:parseId(organizationRead[1])});}
  const dealRead=path.match(/^\/api\/deals\/(\d+)$/),taskRead=path.match(/^\/api\/tasks\/(\d+)$/);
  if(method==='GET'&&dealRead)return dealRecord(context.user.companyId,parseId(dealRead[1]));
  if(method==='GET'&&taskRead)return taskRecord(context.user.companyId,parseId(taskRead[1]));
  const contactRead=path.match(/^\/api\/contacts\/(\d+)$/);
  if(method==='GET'&&contactRead)return contactRecord(context.user.companyId,parseId(contactRead[1]));
  if (method === 'GET' && path === '/api/contacts') {
    if(url.searchParams.get('fields')==='campaign-audience'){
      return all(`SELECT ct.id,ct.name,ct.phone,GROUP_CONCAT(t.tag) AS tags,COALESCE(s.display_name,s.name) AS stage_name
        FROM contacts ct LEFT JOIN contact_tags t ON t.contact_id=ct.id
        LEFT JOIN deals d ON d.id=(SELECT id FROM deals WHERE contact_id=ct.id ORDER BY id DESC LIMIT 1)
        LEFT JOIN pipeline_stages s ON s.id=d.stage_id
        WHERE ct.company_id=? GROUP BY ct.id ORDER BY ct.updated_at DESC`,[context.user.companyId]);
    }
    return all(`SELECT ct.*,${contactNameSql('ct')} AS display_name, COALESCE(o.name,ct.company) AS company, o.id AS organization_id, o.phone AS company_phone,o.email AS company_email,o.socials AS company_socials,o.website AS company_website,o.segment AS company_segment,GROUP_CONCAT(t.tag) AS tags,
      CASE ct.source WHEN 'whatsapp' THEN 'WhatsApp' WHEN 'instagram' THEN 'Instagram' WHEN 'facebook' THEN 'Facebook' WHEN 'meta_ads' THEN 'Meta Ads' WHEN 'google_ads' THEN 'Google Ads' WHEN 'indicacao' THEN 'Indicação' WHEN 'organico' THEN 'Orgânico' WHEN 'outro' THEN 'Outro' ELSE 'Cadastro manual' END AS acquisition_channel,
      d.value_cents, d.score, d.status AS deal_status, d.lost_reason, COALESCE(s.display_name,s.name) AS stage_name,p.id AS pipeline_id,p.name AS pipeline_name
      FROM contacts ct LEFT JOIN contact_tags t ON t.contact_id=ct.id
      LEFT JOIN organizations o ON o.id=ct.organization_id
      LEFT JOIN deals d ON d.id=(SELECT id FROM deals WHERE contact_id=ct.id ORDER BY id DESC LIMIT 1)
      LEFT JOIN pipeline_stages s ON s.id=d.stage_id LEFT JOIN pipelines p ON p.id=s.pipeline_id WHERE ct.company_id=? GROUP BY ct.id ORDER BY ct.updated_at DESC`, [context.user.companyId]);
  }
  if(method==='GET'&&path==='/api/automations/overview'){
    const {companyId,canManage}=activationAccess(context),selected=url.searchParams.get('selected_ids');
    return {overview:relationshipOverview(companyId,{limit:100,offset:url.searchParams.get('offset'),segment:url.searchParams.get('segment'),pipeline_id:url.searchParams.get('pipeline_id'),q:url.searchParams.get('q')}),cadences:listCadences(companyId),pipelines:activationPipelines(companyId),capabilities:{can_manage:canManage},...(selected!==null?{selection:activationSelection(companyId,selected.split(','))}:{})};
  }
  if (method === 'GET' && path === '/api/relationships') return relationshipOverview(context.user.companyId);
  if (method === 'GET' && path === '/api/cadences') {const {companyId}=activationAccess(context);return listCadences(companyId);}
  if (method === 'POST' && path === '/api/cadences') {
    if(Object.hasOwn(body||{},'contact_ids'))return createCadenceForSelection(context,body,request.headers?.['idempotency-key']||request.headers?.['Idempotency-Key']);
    const {companyId,userId}=activationAccess(context,{manage:true});return saveCadence(companyId,userId,body);
  }
  match=path.match(/^\/api\/cadences\/(\d+)$/);
  if(method==='PUT'&&match){const {companyId,userId}=activationAccess(context,{manage:true});return saveCadence(companyId,userId,body,parseId(match[1]));}
  if(method==='DELETE'&&match){const {companyId}=activationAccess(context,{manage:true});return archiveCadence(companyId,parseId(match[1]));}
  match=path.match(/^\/api\/cadences\/(\d+)\/enroll$/);
  if(method==='POST'&&match)return enrollCadenceSelection(context,parseId(match[1]),body,request.headers?.['idempotency-key']||request.headers?.['Idempotency-Key']);
  match=path.match(/^\/api\/contacts\/(\d+)\/journey$/);
  if(method==='GET'&&match)return contactJourney(context.user.companyId,parseId(match[1]));
  if(method==='POST'&&path==='/api/cadences/process'){const {companyId}=activationAccess(context,{manage:true});return processCadences(companyId);}
  if (method === 'GET' && path === '/api/organizations') {
    for(const item of all("SELECT DISTINCT company_id,trim(company) AS name FROM contacts WHERE company_id=? AND trim(COALESCE(company,''))<>''",[context.user.companyId]))run('INSERT OR IGNORE INTO organizations(company_id,name) VALUES (?,?)',[item.company_id,item.name]);
    run(`UPDATE contacts SET organization_id=(SELECT o.id FROM organizations o WHERE o.company_id=contacts.company_id AND lower(o.name)=lower(trim(contacts.company)) LIMIT 1) WHERE company_id=? AND organization_id IS NULL AND trim(COALESCE(company,''))<>''`,[context.user.companyId]);
    return all(`SELECT o.*,COUNT(ct.id) AS contact_count,COALESCE(SUM(d.value_cents),0) AS pipeline_value
    FROM organizations o LEFT JOIN contacts ct ON ct.organization_id=o.id LEFT JOIN deals d ON d.id=(SELECT id FROM deals WHERE contact_id=ct.id AND status='open' ORDER BY id DESC LIMIT 1)
    WHERE o.company_id=? GROUP BY o.id ORDER BY o.name`, [context.user.companyId]);
  }
  if (method === 'POST' && path === '/api/organizations') {
    requirePermission(context,'deals.edit');
    const name=String(body?.name||'').trim().slice(0,120); if(!name)throw Object.assign(new Error('Informe o nome da empresa.'),{statusCode:400});
    const result=run('INSERT INTO organizations(company_id,name,domain,segment) VALUES (?,?,?,?)',[context.user.companyId,name,String(body?.domain||'').trim()||null,String(body?.segment||'').trim()||null]);
    return get('SELECT * FROM organizations WHERE id=?',[Number(result.lastInsertRowid)]);
  }
  match = path.match(/^\/api\/contacts\/(\d+)$/);
  if (method === 'PATCH' && match) {
    const id=parseId(match[1]),allowed=['name','phone','email','social','address','job_title','company_record','company','segment','location','organization_id','notes','consent_status','profile_picture_url'];
    requirePermission(context,'deals.edit');
    if(!Object.keys(body||{}).some(name=>allowed.includes(name)))throw Object.assign(new Error('Nenhum campo permitido foi informado.'),{statusCode:400});
    return updateContactDetails(context.user.companyId,id,body,{allowPicture:true,allowConsent:true,allowOrganization:true});
  }

  if(path==='/api/preferences/message-signature'){
    if(method==='GET')return {...messageSignature(context.user.companyId,context.user.id,url.searchParams.get('conversation_id')?parseId(url.searchParams.get('conversation_id')):null),attendants:availableAttendants(context.user.companyId)};
    if(method==='PUT'){if(body?.conversation_id)requirePermission(context,'conversations.edit');return saveMessageSignature(context.user.companyId,context.user.id,body||{},{syncDeals:effectivePermissions(context.user)['deals.edit']});}
  }

  if (method === 'GET' && path === '/api/insights/dashboard') return insightsDashboard(context.user.companyId,url);

  if (method === 'GET' && path === '/api/insights') {
    const reasons=lossReasonMetrics(context.user.companyId);
    const recovery=all(`SELECT COALESCE(d.recovery_strategy,'arquivar') AS label,COUNT(*) AS value FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ct.company_id=? AND ${commercialDealSql('d','ct')} AND d.status='lost' GROUP BY label ORDER BY value DESC`,[context.user.companyId]);
    const pipeline=get("SELECT id,name FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY is_default DESC,id LIMIT 1",[context.user.companyId]);
    const rawStages=pipeline?all(`SELECT s.id,COALESCE(ps.display_name,s.display_name,s.name) AS label,COALESCE(ps.local_position,s.local_position,s.position) AS position,s.color,
      COUNT(CASE WHEN d.status='open' THEN 1 END) AS current_value,COALESCE(SUM(CASE WHEN d.status='open' THEN d.value_cents ELSE 0 END),0) AS amount
      FROM pipeline_stages s LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=?
      LEFT JOIN approved_deals d ON d.stage_id=s.id AND d.contact_id IN(SELECT ct.id FROM contacts ct WHERE company_id=? AND ${commercialContactSql('ct')})
      WHERE s.pipeline_id=? AND s.company_id=? AND COALESCE(ps.is_visible,1)=1 GROUP BY s.id ORDER BY position`,[context.user.companyId,context.user.companyId,pipeline.id,context.user.companyId]):[];
    const journey=pipeline?all(`SELECT d.contact_id,d.status,s.pipeline_id,COALESCE(ps.local_position,s.local_position,s.position) AS position
      FROM approved_deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id
      LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=? WHERE ct.company_id=? AND ${commercialDealSql('d','ct')}`,[context.user.companyId,context.user.companyId]):[];
    const contacts=Number(get(`SELECT COUNT(*) AS value FROM contacts ct WHERE company_id=? AND ${commercialContactSql('ct')} AND (${inboundLeadSql('ct')} OR EXISTS(SELECT 1 FROM approved_deals known WHERE known.contact_id=ct.id AND ${commercialDealSql('known','ct')}))`,[context.user.companyId])?.value||0);
    let previous=contacts;
    const stages=rawStages.map((stage,index)=>{const reached=index===0?contacts:new Set(journey.filter(deal=>deal.status==='won'||(Number(deal.pipeline_id)===Number(pipeline.id)&&Number(deal.position)>=Number(stage.position))).map(deal=>deal.contact_id)).size;const value=Math.min(previous,reached);previous=value;return{...stage,value};});
    const won=new Set(journey.filter(deal=>deal.status==='won').map(deal=>deal.contact_id)).size;
    return {loss_reasons:reasons,recovery,stages,pipeline,win_rate:{won,total:contacts,percentage:contacts?won/contacts*100:0}};
  }

  if (method === 'GET' && path === '/api/pipeline-automations') return all('SELECT * FROM pipeline_automations WHERE company_id=? ORDER BY id DESC',[context.user.companyId]);
  if(method==='GET'&&path==='/api/pipeline-conversation-rules'){
    const pipelineId=parseId(url.searchParams.get('pipeline_id'));
    if(!get('SELECT 1 FROM pipelines WHERE id=? AND company_id=?',[pipelineId,context.user.companyId]))throw Object.assign(new Error('Funil não encontrado.'),{statusCode:404});
    return all(`SELECT r.id,r.stage_id,r.trigger_phrases,r.is_active,COALESCE(ps.display_name,s.display_name,s.name) AS stage_name
      FROM conversation_stage_rules r JOIN pipeline_stages s ON s.id=r.stage_id
      LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=r.company_id
      WHERE r.company_id=? AND s.pipeline_id=? ORDER BY COALESCE(ps.local_position,s.local_position,s.position)`,[context.user.companyId,pipelineId]).map(item=>({...item,trigger_phrases:asJson(item.trigger_phrases,[])}));
  }
  if(method==='PUT'&&path==='/api/pipeline-conversation-rules'){
    requirePermission(context,'pipelines.edit');const pipelineId=parseId(body?.pipeline_id);const input=Array.isArray(body?.rules)?body.rules.slice(0,12):[];
    if(!get('SELECT 1 FROM pipelines WHERE id=? AND company_id=? AND archived_at IS NULL',[pipelineId,context.user.companyId]))throw Object.assign(new Error('Funil não encontrado.'),{statusCode:404});
    const prepared=input.map(item=>{const stageId=parseId(item.stage_id);const stage=get(`SELECT s.id FROM pipeline_stages s LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=?
      WHERE s.id=? AND s.pipeline_id=? AND s.company_id=? AND COALESCE(ps.is_visible,1)=1`,[context.user.companyId,stageId,pipelineId,context.user.companyId]);if(!stage)throw Object.assign(new Error('Etapa inválida para a automação por conversa.'),{statusCode:400});
      const phrases=[...new Set((Array.isArray(item.trigger_phrases)?item.trigger_phrases:String(item.trigger_phrases||'').split(/[,;\n]/)).map(value=>String(value).trim().slice(0,120)).filter(Boolean))].slice(0,20);return{stageId,phrases};});
    transaction(()=>{run(`DELETE FROM conversation_stage_rules WHERE company_id=? AND stage_id IN (SELECT id FROM pipeline_stages WHERE pipeline_id=?)`,[context.user.companyId,pipelineId]);for(const item of prepared.filter(item=>item.phrases.length))run(`INSERT INTO conversation_stage_rules(company_id,stage_id,trigger_phrases,is_active,updated_at) VALUES (?,?,?,1,?)`,[context.user.companyId,item.stageId,JSON.stringify(item.phrases),now()]);});
    return {updated:true,rules:prepared.filter(item=>item.phrases.length)};
  }
  if (method === 'GET' && path === '/api/pipeline-outcome-rules') {
    const pipelineId=parseId(url.searchParams.get('pipeline_id'));
    if(!get('SELECT 1 FROM pipelines WHERE id=? AND company_id=?',[pipelineId,context.user.companyId]))throw Object.assign(new Error('Funil não encontrado.'),{statusCode:404});
    return pipelineOutcomeRules(context.user.companyId,pipelineId);
  }
  if(method==='GET'&&path==='/api/pipeline-outcome-stages')return availableOutcomeStages(context.user.companyId);
  if (method === 'PUT' && path === '/api/pipeline-outcome-rules') {
    requirePermission(context,'pipelines.edit');const pipelineId=parseId(body?.pipeline_id);
    if(!get('SELECT 1 FROM pipelines WHERE id=? AND company_id=?',[pipelineId,context.user.companyId]))throw Object.assign(new Error('Funil não encontrado.'),{statusCode:404});
    transaction(()=>savePipelineOutcomes(context.user.companyId,pipelineId,body));
    return {updated:true};
  }
  if (method === 'POST' && path === '/api/pipeline-automations') {
    requireRole(context,['admin','manager']); const name=String(body?.name||'').trim().slice(0,100); if(!name)throw Object.assign(new Error('Informe o nome da automação.'),{statusCode:400});
    for(const pipelineId of [body.target_pipeline_id].filter(Boolean))if(!get('SELECT 1 FROM pipelines WHERE id=? AND company_id=? AND archived_at IS NULL',[Number(pipelineId),context.user.companyId]))throw Object.assign(new Error('Pipeline de destino inválido.'),{statusCode:400});
    for(const stageId of [body.trigger_stage_id,body.target_stage_id].filter(Boolean))if(!get(`SELECT 1 FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.id=? AND p.company_id=? AND p.archived_at IS NULL`,[Number(stageId),context.user.companyId]))throw Object.assign(new Error('Etapa inválida para esta empresa.'),{statusCode:400});
    const result=run(`INSERT INTO pipeline_automations(company_id,name,trigger_type,trigger_stage_id,target_pipeline_id,target_stage_id,action_type,action_value,is_active) VALUES (?,?,?,?,?,?,?,?,?)`,[context.user.companyId,name,body.trigger_type||'stage_entered',body.trigger_stage_id||null,body.target_pipeline_id||null,body.target_stage_id||null,body.action_type||'move_deal',String(body.action_value||'').slice(0,200)||null,body.is_active===false?0:1]);
    return get('SELECT * FROM pipeline_automations WHERE id=?',[Number(result.lastInsertRowid)]);
  }
  match=path.match(/^\/api\/pipeline-automations\/(\d+)$/);
  if(method==='DELETE'&&match){requireRole(context,['admin','manager']);run('DELETE FROM pipeline_automations WHERE id=? AND company_id=?',[parseId(match[1]),context.user.companyId]);return {deleted:true};}
  if (method === 'DELETE' && path === '/api/contacts/bulk') {
    requireRole(context,['admin','manager']); const ids=[...new Set((body?.ids||[]).map(Number).filter(Number.isInteger))].slice(0,500); if(!ids.length)throw Object.assign(new Error('Selecione ao menos um contato.'),{statusCode:400}); const placeholders=ids.map(()=>'?').join(','); const result=run(`DELETE FROM contacts WHERE company_id=? AND id IN (${placeholders})`,[context.user.companyId,...ids]); return {deleted:Number(result.changes)};
  }

  if(path==='/api/lead-tracking/links'){requirePermission(context,'tracking.manage');if(method==='GET')return {links:trackingLinks(context.user.companyId),sources:leadSources(context.user.companyId)};if(method==='POST')return saveTrackingLink(context.user.companyId,body);}
  const trackingDelete=path.match(/^\/api\/lead-tracking\/links\/([A-Za-z0-9_-]{32})$/);if(method==='PATCH'&&trackingDelete)return editTrackingLink(context.user.companyId,trackingDelete[1],body);if(method==='DELETE'&&trackingDelete)return archiveTrackingLink(context.user.companyId,trackingDelete[1]);
  if(method==='GET'&&path==='/api/lead-sources'){if(url.searchParams.get('catalog')==='1'){ensureLeadSources(db,context.user.companyId);return all('SELECT id,code,name,color,icon,is_active,position FROM company_lead_sources WHERE company_id=? ORDER BY position,id',[context.user.companyId]);}return leadSources(context.user.companyId,{includeInactive:url.searchParams.get('include_inactive')==='1'});}
  if(method==='POST'&&path==='/api/lead-sources')return editLeadSources(context.user.companyId,method,null,body);
  if(method==='PUT'&&path==='/api/lead-sources/order')return editLeadSources(context.user.companyId,method,'order',body);
  const leadSourceMatch=path.match(/^\/api\/lead-sources\/(\d+)$/);if(leadSourceMatch&&['PATCH','DELETE'].includes(method))return editLeadSources(context.user.companyId,method,Number(leadSourceMatch[1]),body);
  if(method==='GET'&&path==='/api/loss-reasons')return lossReasons(context.user.companyId);
  if(method==='POST'&&path==='/api/loss-reasons'){return editLossReasons(context.user.companyId,method,null,body);}
  if(method==='PUT'&&path==='/api/loss-reasons/order'){return editLossReasons(context.user.companyId,method,'order',body);}
  const lossReasonMatch=path.match(/^\/api\/loss-reasons\/(\d+)$/);
  if(lossReasonMatch&&['PATCH','DELETE'].includes(method)){return editLossReasons(context.user.companyId,method,parseId(lossReasonMatch[1]),body);}

  if (method === 'GET' && path === '/api/tags') return all('SELECT * FROM tag_definitions ORDER BY category,name');
  if (method === 'GET' && path === '/api/qualification/config') {
    requireAccountCapability(context,'view_settings');
    const pipeline = get("SELECT id,name FROM pipelines WHERE company_id=? AND archived_at IS NULL AND kind='sales' ORDER BY is_default DESC,id LIMIT 1",[context.user.companyId]);
    const stages = all(`SELECT s.id,COALESCE(ps.display_name,s.display_name,s.name) AS name,COALESCE(ps.local_position,s.local_position,s.position) AS local_position,s.pipeline_id,p.name AS pipeline_name FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id AND p.company_id=? LEFT JOIN pipeline_stage_settings ps ON ps.company_id=p.company_id AND ps.stage_id=s.id WHERE s.company_id=p.company_id AND p.archived_at IS NULL AND COALESCE(ps.is_visible,1)=1 ORDER BY p.is_default DESC,p.id,local_position,s.id`,[context.user.companyId]);
    const config=qualificationConfig(context.user.companyId);return {company_id:context.user.companyId,config,config_version:qualificationConfigVersion(config),pipeline,stages,totals:qualificationTotals(context.user.companyId),capabilities:{edit:accountCapabilities(context).manage_intelligence}};
  }
  if (method === 'PUT' && path === '/api/qualification/config') {
    requireAccountCapability(context,'manage_intelligence');
    return transaction(()=>{const current=qualificationConfig(context.user.companyId);
      if(body?.expected_config_version!==undefined&&body.expected_config_version!==qualificationConfigVersion(current))throw Object.assign(new Error('Os critérios foram alterados. Atualize antes de salvar.'),{statusCode:409});
      if(body?.company_id!==undefined&&Number(body.company_id)!==Number(context.user.companyId))throw Object.assign(new Error('Os critérios pertencem a outra empresa.'),{statusCode:400});
      const input={...current,...body},config=saveQualificationConfig({...input,mql_stage_id:input.mql_stage_id?parseId(input.mql_stage_id):null,sql_stage_id:input.sql_stage_id?parseId(input.sql_stage_id):null},context.user.companyId);
      return {...config,config_version:qualificationConfigVersion(config),capabilities:{edit:accountCapabilities(context).manage_intelligence}};
    });
  }
  if (method === 'POST' && path === '/api/qualification/recalculate') {
    requireAccountCapability(context,'manage_intelligence');
    return transaction(()=>{refreshCompanyLeadScores(context.user.companyId);return recalculateQualifications(context.user.companyId);});
  }
  match = path.match(/^\/api\/contacts\/(\d+)\/tags$/);
  if (method === 'POST' && match) {
    const contactId = parseId(match[1]); if(!get('SELECT id FROM contacts WHERE id=? AND company_id=?',[contactId,context.user.companyId]))throw Object.assign(new Error('Contato não encontrado.'),{statusCode:404}); const tag = String(body.tag || '').trim().slice(0, 40);
    if (!tag) throw Object.assign(new Error('Informe a tag'), { statusCode: 400 });
    run('INSERT OR IGNORE INTO tag_definitions (name,category,campaign_name) VALUES (?,?,?)', [tag, body.category || 'manual', body.campaign_name || null]);
    run('INSERT OR IGNORE INTO contact_tags (contact_id,tag) VALUES (?,?)', [contactId, tag]);
    return { tag };
  }

  if (method === 'GET' && path === '/api/knowledge') return all(`SELECT d.*,(SELECT COUNT(*) FROM knowledge_documents x WHERE x.company_id=d.company_id AND x.id<>d.id AND x.status='active' AND lower(x.category)=lower(d.category) AND lower(x.title)=lower(d.title) AND x.content<>d.content) AS conflict_count FROM knowledge_documents d WHERE d.company_id=? ORDER BY d.is_authoritative DESC,d.priority DESC,d.updated_at DESC`, [context.user.companyId]);
  if (method === 'POST' && path === '/api/knowledge') {
    requireRole(context, ['admin', 'manager']);
    if (!body?.title || !body?.content) throw Object.assign(new Error('Título e conteúdo são obrigatórios'), { statusCode: 400 });
    const result = run(`INSERT INTO knowledge_documents (company_id,title, category, content, priority,is_authoritative,updated_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, [context.user.companyId, body.title, body.category || 'Geral', body.content,Math.max(0,Math.min(100,Number(body.priority)||50)),body.is_authoritative?1:0,context.user.id]);
    if(String(body.category||'').toLowerCase()==='playbook')syncPlaybook(body.content, context.user.companyId);
    return get('SELECT * FROM knowledge_documents WHERE id=?', [Number(result.lastInsertRowid)]);
  }

  match = path.match(/^\/api\/knowledge\/(\d+)$/);
  if (method === 'PUT' && match) {
    requireRole(context,['admin','manager']); const id=parseId(match[1]); if(!body?.title||!body?.content)throw Object.assign(new Error('Título e conteúdo são obrigatórios'),{statusCode:400}); run(`UPDATE knowledge_documents SET title=?,category=?,content=?,priority=?,is_authoritative=?,version=version+1,updated_at=? WHERE id=? AND company_id=?`,[String(body.title).slice(0,160),String(body.category||'Geral').slice(0,60),String(body.content).slice(0,100000),Math.max(0,Math.min(100,Number(body.priority)||50)),body.is_authoritative?1:0,now(),id,context.user.companyId]); if(String(body.category||'').toLowerCase()==='playbook')syncPlaybook(body.content, context.user.companyId); return get('SELECT * FROM knowledge_documents WHERE id=? AND company_id=?',[id,context.user.companyId]);
  }

  match = path.match(/^\/api\/knowledge\/(\d+)$/);
  if (method === 'DELETE' && match) {
    requireRole(context, ['admin', 'manager']);
    run(`UPDATE knowledge_documents SET status='archived', updated_at=? WHERE id=? AND company_id=?`, [now(), parseId(match[1]), context.user.companyId]);
    return { archived: true };
  }

  if (method === 'GET' && path === '/api/agent/command/sessions') {
    return all(`SELECT s.*,(SELECT content FROM agent_command_messages m WHERE m.session_id=s.id ORDER BY m.id DESC LIMIT 1) AS last_message,
      (SELECT COUNT(*) FROM agent_action_proposals a WHERE a.session_id=s.id AND a.status='pending') AS pending_actions
      FROM agent_command_sessions s WHERE s.company_id=? ORDER BY s.updated_at DESC,s.id DESC LIMIT 40`,[context.user.companyId]);
  }
  if (method === 'POST' && path === '/api/agent/command/sessions') {
    const title=String(body?.title||'Nova sessão').trim().slice(0,100)||'Nova sessão';const result=run('INSERT INTO agent_command_sessions(company_id,title,created_by) VALUES (?,?,?)',[context.user.companyId,title,context.user.id]);
    return get('SELECT * FROM agent_command_sessions WHERE id=?',[Number(result.lastInsertRowid)]);
  }
  match=path.match(/^\/api\/agent\/command\/sessions\/(\d+)$/);
  if(method==='GET'&&match){const session=get('SELECT * FROM agent_command_sessions WHERE id=? AND company_id=?',[parseId(match[1]),context.user.companyId]);if(!session)throw Object.assign(new Error('Sessão não encontrada.'),{statusCode:404});const messages=all('SELECT * FROM agent_command_messages WHERE session_id=? ORDER BY id',[session.id]).map(item=>({...item,metadata:asJson(item.metadata,{})}));const actions=all('SELECT * FROM agent_action_proposals WHERE session_id=? ORDER BY id',[session.id]).map(item=>({...item,arguments:asJson(item.arguments,{})}));return {...session,messages,actions};}
  match=path.match(/^\/api\/agent\/command\/sessions\/(\d+)\/messages$/);
  if(method==='POST'&&match){const task=beginAgentCommandMessage({sessionId:match[1],content:body?.content,context});const plan=await completeAgentCommand(task.prepared);return finishAgentCommandMessage({task,plan,context});}
  match=path.match(/^\/api\/agent\/command\/actions\/(\d+)\/(apply|reject)$/);
  if(method==='POST'&&match){requireRole(context,['admin','manager']);const action=get('SELECT * FROM agent_action_proposals WHERE id=? AND company_id=?',[parseId(match[1]),context.user.companyId]);if(!action)throw Object.assign(new Error('Ação não encontrada.'),{statusCode:404});if(action.status!=='pending')throw Object.assign(new Error('Esta ação já foi revisada.'),{statusCode:409});if(match[2]==='reject'){run("UPDATE agent_action_proposals SET status='rejected',applied_by=?,applied_at=? WHERE id=?",[context.user.id,now(),action.id]);return {status:'rejected'};}const args=asJson(action.arguments,{});
    if(action.action_type==='update_agent_config'){const allowed=['name','tone','objective','autonomy_level'];const entries=Object.entries(args).filter(([key])=>allowed.includes(key));if(!entries.length)throw Object.assign(new Error('Nenhuma configuração válida foi proposta.'),{statusCode:400});if(entries.some(([key,value])=>key==='autonomy_level'&&(!Number.isInteger(Number(value))||Number(value)<0||Number(value)>3)))throw Object.assign(new Error('Nível de autonomia inválido.'),{statusCode:400});ensureCompanyAgentConfig(context.user.companyId);synchronizeAgentTone(context.user.companyId,args.tone);run(`UPDATE company_agent_config SET ${entries.map(([key])=>`${key}=?`).join(',')},updated_at=? WHERE company_id=?`,[...entries.map(([key,value])=>key==='autonomy_level'?Number(value):String(value).slice(0,key==='objective'?1000:240)),now(),context.user.companyId]);}
    if(action.action_type==='add_learning_rule'){const instruction=String(args.instruction||'').trim().slice(0,2000);if(!instruction)throw Object.assign(new Error('A instrução proposta está vazia.'),{statusCode:400});run(`INSERT INTO agent_learning_rules(company_id,instruction,applies_to,source_type,status,created_by,approved_by,updated_at) VALUES (?,?,?,'manual','approved',?,?,?)`,[context.user.companyId,instruction,String(args.applies_to||'Toda a jornada comercial').slice(0,160),context.user.id,context.user.id,now()]);}
    if(action.action_type==='add_knowledge'){const title=String(args.title||'Conhecimento adicionado pelo agente').trim().slice(0,160);const content=String(args.content||'').trim().slice(0,100000);if(!content)throw Object.assign(new Error('O conteúdo proposto está vazio.'),{statusCode:400});const category=String(args.category||'Geral').slice(0,60);run(`INSERT INTO knowledge_documents(company_id,title,category,content,priority,is_authoritative,updated_by) VALUES (?,?,?,?,60,0,?)`,[context.user.companyId,title,category,content,context.user.id]);if(category.toLowerCase()==='playbook')syncPlaybook(content,context.user.companyId);}
    if(action.action_type==='create_task'){requirePermission(context,'tasks.create');const title=String(args.title||'').trim().slice(0,160);if(!title)throw Object.assign(new Error('O título da tarefa está vazio.'),{statusCode:400});const dueAt=args.due_at&&!Number.isNaN(new Date(args.due_at).getTime())?new Date(args.due_at).toISOString():null;const assignedTo=args.assigned_to?assertCompanyOwner(context.user.companyId,args.assigned_to).id:companyOwnerCandidate(context.user.companyId,context.user.id)?.id||null;const contactId=args.contact_id?parseId(args.contact_id):null;const dealId=args.deal_id?parseId(args.deal_id):null;if(contactId&&!get('SELECT 1 FROM contacts WHERE id=? AND company_id=?',[contactId,context.user.companyId]))throw Object.assign(new Error('O contato proposto não pertence a esta empresa.'),{statusCode:400});if(dealId&&!get('SELECT 1 FROM deals d JOIN contacts c ON c.id=d.contact_id WHERE d.id=? AND c.company_id=?',[dealId,context.user.companyId]))throw Object.assign(new Error('O negócio proposto não pertence a esta empresa.'),{statusCode:400});const type=['followup','call','meeting','email','internal'].includes(args.type)?args.type:'followup';const priority=['low','normal','high','urgent'].includes(args.priority)?args.priority:'normal';run(`INSERT INTO tasks(company_id,contact_id,deal_id,assigned_to,title,description,due_at,type,priority,created_by) VALUES (?,?,?,?,?,?,?,?,?,'ai')`,[context.user.companyId,contactId,dealId,assignedTo,title,String(args.description||'Criada pela central de comando do agente.').slice(0,1000),dueAt,type,priority]);}
    run("UPDATE agent_action_proposals SET status='applied',applied_by=?,applied_at=? WHERE id=?",[context.user.id,now(),action.id]);return {status:'applied',action_type:action.action_type};
  }

  if (method === 'GET' && path === '/api/agent/learning') {
    return all(`SELECT r.*,u.name AS created_by_name,a.name AS approved_by_name FROM agent_learning_rules r
      LEFT JOIN users u ON u.id=r.created_by LEFT JOIN users a ON a.id=r.approved_by
      WHERE r.company_id=? ORDER BY CASE r.status WHEN 'proposed' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,r.updated_at DESC,r.id DESC`, [context.user.companyId]);
  }
  if (method === 'POST' && path === '/api/agent/preview') {
    return previewAgentResponse({companyId:context.user.companyId,question:body?.question});
  }
  if (method === 'POST' && path === '/api/agent/learning') {
    requireRole(context,['admin','manager']);
    const instruction=String(body?.instruction||'').trim().slice(0,2000);if(!instruction)throw Object.assign(new Error('Explique o que o agente deve aprender.'),{statusCode:400});
    const appliesTo=String(body?.applies_to||'Toda a jornada comercial').trim().slice(0,160)||'Toda a jornada comercial';const sourceType=['preview','conversation'].includes(body?.source_type)?body.source_type:'manual';const sourceMessageId=body?.source_message_id?parseId(body.source_message_id):null;
    if(sourceMessageId&&!get(`SELECT 1 FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE m.id=? AND ct.company_id=?`,[sourceMessageId,context.user.companyId]))throw Object.assign(new Error('Mensagem de origem inválida.'),{statusCode:400});
    const approved=body?.approve!==false;const result=run(`INSERT INTO agent_learning_rules(company_id,instruction,applies_to,example_question,original_response,corrected_response,source_type,source_message_id,status,created_by,approved_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,[context.user.companyId,instruction,appliesTo,String(body?.example_question||'').slice(0,4000)||null,String(body?.original_response||'').slice(0,4000)||null,String(body?.corrected_response||'').slice(0,4000)||null,sourceType,sourceMessageId,approved?'approved':'proposed',context.user.id,approved?context.user.id:null,now()]);
    return get('SELECT * FROM agent_learning_rules WHERE id=?',[Number(result.lastInsertRowid)]);
  }
  match=path.match(/^\/api\/agent\/learning\/(\d+)$/);
  if(method==='PATCH'&&match){requireRole(context,['admin','manager']);const status=['approved','rejected','proposed'].includes(body?.status)?body.status:null;if(!status)throw Object.assign(new Error('Status inválido.'),{statusCode:400});run('UPDATE agent_learning_rules SET status=?,approved_by=?,updated_at=? WHERE id=? AND company_id=?',[status,status==='approved'?context.user.id:null,now(),parseId(match[1]),context.user.companyId]);return get('SELECT * FROM agent_learning_rules WHERE id=? AND company_id=?',[parseId(match[1]),context.user.companyId]);}
  if(method==='DELETE'&&match){requireRole(context,['admin','manager']);run('DELETE FROM agent_learning_rules WHERE id=? AND company_id=?',[parseId(match[1]),context.user.companyId]);return {deleted:true};}

  if (method === 'GET' && path === '/api/agent/workspace') {
    const read = endpoint => routeApi(request, response, new URL(endpoint, url), {}, context);
    const config = await read('/api/agent/config');
    const sessions = await read('/api/agent/command/sessions');
    const requestedId = url.searchParams.get('session_id');
    const selectedId = sessions.find(item => String(item.id) === requestedId)?.id || sessions[0]?.id;
    const session = selectedId ? await read(`/api/agent/command/sessions/${selectedId}`) : null;
    const learning = await read('/api/agent/learning');
    return { config, sessions, session, learning };
  }

  if (method === 'GET' && path === '/api/agent/config') {
    const config = companyAgentConfig(context.user.companyId);
    return { ...config, behavior:readAgentBehavior(context.user.companyId), handoff_rules: asJson(config.handoff_rules, []), followup_rules: asJson(config.followup_rules, {}), business_hours: asJson(config.business_hours, {}), model_status: agentModelStatus(), automation_status:automationStatus(context.user.companyId), whatsapp_status:whatsappDeliveryStatus(context.user.companyId), followup_templates:approvedTemplates(context.user.companyId).filter(item=>item.source==='meta') };
  }
  if (method === 'PUT' && path === '/api/agent/config') {
    requireRole(context, ['admin', 'manager']);
    const {behavior:requestedBehavior,...legacyInput}=body||{};
    const behavior=requestedBehavior===undefined?null:validateAgentBehavior(requestedBehavior,readAgentBehavior(context.user.companyId));
    const validated=validateAgentConfig(legacyInput);
    const followups=validated.followup_rules?JSON.parse(validated.followup_rules):null;
    if(followups?.template_id && !get("SELECT id FROM message_templates WHERE id=? AND company_id=? AND source='meta' AND status='approved'",[followups.template_id,context.user.companyId]))throw Object.assign(new Error('Escolha um modelo aprovado desta empresa.'),{statusCode:400});
    if(followups?.template_id && /\{\{/.test(get('SELECT body FROM message_templates WHERE id=?',[followups.template_id]).body))throw Object.assign(new Error('Para retomadas automáticas, escolha um modelo aprovado sem variáveis.'),{statusCode:400});
    return transaction(()=>{
      ensureCompanyAgentConfig(context.user.companyId);
      if(legacyInput.enabled===true&&legacyInput.autonomy_level===undefined&&Number(get('SELECT autonomy_level FROM company_agent_config WHERE company_id=?',[context.user.companyId])?.autonomy_level)===0)validated.autonomy_level=2;
      const entries = Object.entries(validated);
      if (entries.length) run(`UPDATE company_agent_config SET ${entries.map(([key]) => `${key}=?`).join(', ')}, updated_at=? WHERE company_id=?`, [...entries.map(([, value]) => value), now(), context.user.companyId]);
      if(behavior)saveAgentBehavior(context.user.companyId,behavior);else synchronizeAgentTone(context.user.companyId,validated.tone);
      return {...companyAgentConfig(context.user.companyId),behavior:readAgentBehavior(context.user.companyId)};
    });
  }

  if (method === 'GET' && path === '/api/agent/runs') {
    return all(`SELECT r.*, ct.name AS contact_name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS contact_display_name, c.intent AS current_intent,
      (SELECT COUNT(*) FROM tool_calls t WHERE t.run_id=r.id) AS tools,
      (SELECT GROUP_CONCAT(tool_name, ', ') FROM tool_calls t WHERE t.run_id=r.id) AS tool_names
      FROM agent_runs r JOIN conversations c ON c.id=r.conversation_id JOIN contacts ct ON ct.id=c.contact_id
      WHERE ct.company_id=? ORDER BY r.id DESC LIMIT 30`, [context.user.companyId]);
  }

  if(path==='/api/task-types'){if(method==='GET')return taskTypes(context.user.companyId,{includeInactive:url.searchParams.get('include_inactive')==='1'});if(['POST','PATCH','DELETE','PUT'].includes(method))return editTaskType(context.user.companyId,method,body);}
  if (method === 'GET' && path === '/api/tasks') {
    const where = ['t.company_id=?']; const params = [context.user.companyId];
    const relation=taskRelationFilter(context.user.companyId,{dealId:url.searchParams.get('deal_id')?parseId(url.searchParams.get('deal_id')):null,conversationId:url.searchParams.get('conversation_id')?parseId(url.searchParams.get('conversation_id')):null,contactId:url.searchParams.get('contact_id')?parseId(url.searchParams.get('contact_id')):null});where.push(relation.where);params.push(...relation.params);
    const undated=url.searchParams.get('include_undated')==='1';
    if(url.searchParams.get('internal_only')==='1')where.push(internalTaskSql('t'));
    if(url.searchParams.get('all_dates')!=='1'){
      if(url.searchParams.get('start')){where.push(undated?'(t.due_at IS NULL OR date(t.due_at)>=?)':'date(t.due_at)>=?');params.push(url.searchParams.get('start'));}
      if(url.searchParams.get('end')){where.push(undated?'(t.due_at IS NULL OR date(t.due_at)<=?)':'date(t.due_at)<=?');params.push(url.searchParams.get('end'));}
    }
    if (url.searchParams.get('assigned_to')) { where.push('t.assigned_to=?'); params.push(parseId(url.searchParams.get('assigned_to'))); }
    return all(`SELECT t.*, ${taskSourceSql('t')} AS source, ${taskIntentSql('t')} AS deal_intent, ct.name AS contact_name,ct.whatsapp_profile_name,${contactNameSql('ct')} AS contact_display_name, ct.company, d.title AS deal_title,u.name AS assigned_name
      FROM tasks t${relation.where==='1=1'?'':' NOT INDEXED'} LEFT JOIN contacts ct ON ct.id=t.contact_id AND ct.company_id=t.company_id LEFT JOIN users u ON u.id=t.assigned_to LEFT JOIN deals d ON d.id=t.deal_id AND EXISTS(SELECT 1 FROM contacts task_deal_contact WHERE task_deal_contact.id=d.contact_id AND task_deal_contact.company_id=t.company_id)
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY t.status, t.due_at`, params);
  }
  if (path.startsWith('/api/integrations/google-ads/')) {
    const companyId=context.user.companyId;
    if(method==='GET'&&path==='/api/integrations/google-ads/status')return googleAdsStatus(companyId);
    requireRole(context,['admin','manager']);
    if(method==='GET'&&path==='/api/integrations/google-ads/start')return {url:googleAdsAuthorizationUrl(context.user)};
    if(method==='POST'&&path==='/api/integrations/google-ads/accounts')return discoverGoogleAdsAccounts(companyId);
    if(method==='POST'&&path==='/api/integrations/google-ads/select')return selectGoogleAdsAccount(companyId,body.account_id);
    if(method==='POST'&&path==='/api/integrations/google-ads/sync')return syncGoogleAds(companyId,{start:body.start,end:body.end});
    if(method==='POST'&&path==='/api/integrations/google-ads/disconnect')return disconnectGoogleAds(companyId);
    if((method==='GET'||method==='POST')&&path==='/api/integrations/google-ads/webhook')return googleAdsWebhookConfig(companyId,String(process.env.PUBLIC_URL||requestBaseUrl(request)),{create:method==='POST'});
  }
  if (method === 'GET' && path === '/api/integrations/google/status') return googleStatus(context.user.companyId);
  if (method === 'GET' && path === '/api/integrations/google/start') return { url: googleAuthorizationUrl(context.user) };
  if (method === 'GET' && path === '/api/integrations/google/events') {
    const range = dateRange(url); return googleCalendarEvents(context.user.companyId, range.start, range.end);
  }
  if (method === 'GET' && path === '/api/integrations/google/view') {
    const status=googleStatus(context.user.companyId);if(!status.connected)return {status,events:[],calendars:[],colors:{}};
    const range=dateRange(url);try{return {status,...await googleCalendarView(context.user.companyId,range.start,range.end)};}catch(error){return {status:{...googleStatus(context.user.companyId),sync_error:error.message},events:[],calendars:[],colors:{}};}
  }
  if (method === 'GET' && path === '/api/integrations/google/editor') return googleCalendarEditor(context.user.companyId);
  if (['POST','PATCH'].includes(method) && path === '/api/integrations/google/events') {
    const linkedDeal=body.deal_id?get('SELECT d.id,d.contact_id FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.id=? AND ct.company_id=?',[parseId(body.deal_id),context.user.companyId]):null;
    if(body.deal_id&&!linkedDeal)throw Object.assign(new Error('Negócio não encontrado nesta empresa.'),{statusCode:404});
    const linkedConversation=body.conversation_id?get('SELECT c.id,c.contact_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[parseId(body.conversation_id),context.user.companyId]):null;
    if(body.conversation_id&&(!linkedConversation||linkedDeal&&linkedDeal.contact_id!==linkedConversation.contact_id))throw Object.assign(new Error('Conversa não corresponde ao negócio.'),{statusCode:400});
    const eventId=method==='PATCH'?String(body.event_id||''):'';
    if(method==='PATCH'&&!eventId)throw Object.assign(new Error('Informe o evento a editar.'),{statusCode:400});
    const event=await saveGoogleCalendarEvent(context.user.companyId,body,eventId);
    const old=get('SELECT id FROM tasks WHERE company_id=? AND google_calendar_id=? AND google_event_id=?',[context.user.companyId,event.google_calendar_id,event.google_event_id]);
    if(old)run('UPDATE tasks SET title=?,description=?,due_at=? WHERE id=? AND company_id=?',[event.title,event.description,event.due_at,old.id,context.user.companyId]);
    else run("INSERT INTO tasks(company_id,assigned_to,title,description,due_at,type,priority,status,created_by,google_event_id,google_calendar_id) VALUES (?,?,?,?,?,'meeting','normal','pending','system',?,?)",[context.user.companyId,context.user.id,event.title,event.description,event.due_at,event.google_event_id,event.google_calendar_id]);
    if(linkedDeal||linkedConversation)run('UPDATE tasks SET contact_id=?,deal_id=COALESCE(?,deal_id),conversation_id=COALESCE(?,conversation_id) WHERE company_id=? AND google_calendar_id=? AND google_event_id=?',[linkedDeal?.contact_id||linkedConversation.contact_id,linkedDeal?.id||null,linkedConversation?.id||null,context.user.companyId,event.google_calendar_id,event.google_event_id]);
    return event;
  }
  if (method === 'GET' && path === '/api/integrations/google/calendars') return googleCalendars(context.user.companyId);
  if (method === 'POST' && path === '/api/integrations/google/sync') return syncGoogleCalendar(context.user.companyId, context.user.id);
  if (method === 'POST' && path === '/api/integrations/google/disconnect') return disconnectGoogle(context.user.companyId);
  if (method === 'POST' && path === '/api/tasks') {
    if(!validTaskType(context.user.companyId,body?.type||'followup'))throw Object.assign(new Error('Tipo de tarefa inválido.'),{statusCode:400});
    const title = String(body.title || '').trim().slice(0, 160);
    if (!title) throw Object.assign(new Error('Informe o título da tarefa'), { statusCode: 400 });
    const dealId = body.deal_id ? parseId(body.deal_id) : null;
    const deal = dealId ? get(`SELECT d.id,d.contact_id FROM deals d JOIN contacts ct ON ct.id=d.contact_id
      WHERE d.id=? AND ct.company_id=?`, [dealId, context.user.companyId]) : null;
    if (dealId && !deal) throw Object.assign(new Error('Negócio não encontrado nesta empresa.'), { statusCode: 404 });
    let contactId = body.contact_id ? parseId(body.contact_id) : null;
    if (deal) {
      if (contactId && contactId !== deal.contact_id) throw Object.assign(new Error('O contato informado não pertence a este negócio.'), { statusCode: 400 });
      contactId = deal.contact_id;
    }
    const conversationId = body.conversation_id ? parseId(body.conversation_id) : null;
    if(conversationId){const conversation=get('SELECT c.contact_id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=?',[conversationId,context.user.companyId]);if(!conversation)throw Object.assign(new Error('Conversa não encontrada nesta empresa.'),{statusCode:404});if(contactId&&contactId!==conversation.contact_id)throw Object.assign(new Error('A conversa não pertence a este contato.'),{statusCode:400});contactId=conversation.contact_id;}
    const assignedTo = body.assigned_to ? assertCompanyOwner(context.user.companyId,body.assigned_to).id : companyOwnerCandidate(context.user.companyId,context.user.id)?.id||null;
    if(body.due_at&&Number.isNaN(new Date(body.due_at).getTime()))throw Object.assign(new Error('Informe uma data válida.'),{statusCode:400});
    const priority=['urgent','high','normal','low'].includes(body.priority)?body.priority:'normal';
    if (contactId && !get('SELECT 1 FROM contacts WHERE id=? AND company_id=?', [contactId, context.user.companyId])) throw Object.assign(new Error('Contato não encontrado.'), { statusCode: 404 });
    const result = run(`INSERT INTO tasks (company_id,contact_id,deal_id,conversation_id,assigned_to,title,description,due_at,type,priority,created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,'human')`, [context.user.companyId, contactId, dealId, conversationId, assignedTo, title, String(body.description || '').slice(0, 1000), body.due_at || null, body.type || 'followup',priority]);
    if (contactId) run(`INSERT INTO activities (contact_id,deal_id,conversation_id,actor_type,actor_id,action,description)
      VALUES (?,?,?,'human',?,'task_created',?)`, [contactId, dealId, conversationId, context.user.id, `Tarefa criada: ${title}.`]);
    const task=get(`SELECT t.*, u.name AS assigned_name FROM tasks t LEFT JOIN users u ON u.id=t.assigned_to WHERE t.id=?`, [Number(result.lastInsertRowid)]);
    try { const event=await createGoogleTaskEvent(context.user.companyId,task); if(event?.id){run("UPDATE tasks SET google_event_id=?,google_calendar_id='primary' WHERE id=?",[event.id,task.id]);task.google_event_id=event.id;task.google_calendar_id='primary';} } catch(error) { task.calendar_sync_warning=error.message; }
    return task;
  }
  if ((method === 'PATCH' || method === 'DELETE') && path === '/api/tasks/bulk') {
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(value => parseId(value)).filter(Boolean))].slice(0, 200);
    if (!ids.length) throw Object.assign(new Error('Selecione ao menos uma tarefa.'), { statusCode: 400 });
    const placeholders = ids.map(() => '?').join(',');
    const tasks = all(`SELECT * FROM tasks WHERE company_id=? AND id IN (${placeholders})`, [context.user.companyId, ...ids]);
    if (!tasks.length) throw Object.assign(new Error('Nenhuma tarefa selecionada foi encontrada nesta empresa.'), { statusCode: 404 });

    if (method === 'DELETE') {
      let calendarWarnings = 0;
      for (const task of tasks) {
        try { await deleteGoogleTaskEvent(context.user.companyId, task.google_event_id, task.google_calendar_id); } catch { calendarWarnings += 1; }
      }
      run(`DELETE FROM tasks WHERE company_id=? AND id IN (${placeholders})`, [context.user.companyId, ...ids]);
      return { deleted: tasks.length, calendar_sync_warnings: calendarWarnings };
    }

    const action = String(body.action || '');
    const allowedActions = ['complete', 'update', 'reschedule', 'move'];
    if (!allowedActions.includes(action)) throw Object.assign(new Error('Ação em lote inválida.'), { statusCode: 400 });
    let assignedTo;
    if (action === 'update' && body.assigned_to !== undefined && body.assigned_to !== '') {
      assignedTo = assertCompanyOwner(context.user.companyId,parseId(body.assigned_to)).id;
    }
    const dueAt = action === 'update' && body.due_at ? String(body.due_at) : null;
    if (dueAt && Number.isNaN(new Date(dueAt).getTime())) throw Object.assign(new Error('Informe uma data válida.'), { statusCode: 400 });
    const taskType = action === 'move' && validTaskType(context.user.companyId,body.type) ? body.type : null;
    if (action === 'move' && !taskType) throw Object.assign(new Error('Escolha um tipo de tarefa válido.'), { statusCode: 400 });
    const reschedule = action === 'reschedule' && ['tomorrow', 'two-days', 'next-monday', 'next-month'].includes(body.reschedule) ? body.reschedule : null;
    if (action === 'reschedule' && !reschedule) throw Object.assign(new Error('Escolha um prazo válido.'), { statusCode: 400 });
    if (action === 'update' && assignedTo === undefined && !dueAt) throw Object.assign(new Error('Informe um novo responsável ou uma nova data.'), { statusCode: 400 });

    const rescheduledDate = task => {
      const original = task.due_at ? new Date(task.due_at) : new Date();
      const current = new Date();
      const target = new Date(current);
      target.setHours(original.getHours(), original.getMinutes(), 0, 0);
      if (reschedule === 'tomorrow') target.setDate(current.getDate() + 1);
      if (reschedule === 'two-days') target.setDate(current.getDate() + 2);
      if (reschedule === 'next-monday') target.setDate(current.getDate() + (((8 - current.getDay()) % 7) || 7));
      if (reschedule === 'next-month') {
        const desiredDay = current.getDate();
        target.setDate(1);
        target.setMonth(current.getMonth() + 1);
        target.setDate(Math.min(desiredDay, new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()));
      }
      return target.toISOString();
    };

    let calendarWarnings = 0;
    for (const task of tasks) {
      if (action === 'complete') run("UPDATE tasks SET status='completed', completed_at=? WHERE id=? AND company_id=?", [now(), task.id, context.user.companyId]);
      if (action === 'update') {
        const entries = [];
        const params = [];
        if (assignedTo !== undefined) { entries.push('assigned_to=?'); params.push(assignedTo); }
        if (dueAt) { entries.push('due_at=?'); params.push(dueAt); }
        run(`UPDATE tasks SET ${entries.join(', ')} WHERE id=? AND company_id=?`, [...params, task.id, context.user.companyId]);
      }
      if (action === 'reschedule') run("UPDATE tasks SET due_at=?, status='pending', completed_at=NULL WHERE id=? AND company_id=?", [rescheduledDate(task), task.id, context.user.companyId]);
      if (action === 'move') run('UPDATE tasks SET type=? WHERE id=? AND company_id=?', [taskType, task.id, context.user.companyId]);
      const updated = get('SELECT * FROM tasks WHERE id=? AND company_id=?', [task.id, context.user.companyId]);
      try {
        if (updated.status === 'completed' || updated.status === 'cancelled') await deleteGoogleTaskEvent(context.user.companyId, updated.google_event_id, updated.google_calendar_id);
        else if (updated.google_event_id) await updateGoogleTaskEvent(context.user.companyId, updated);
        else {
          const event = await createGoogleTaskEvent(context.user.companyId, updated);
          if (event?.id) run("UPDATE tasks SET google_event_id=?,google_calendar_id='primary' WHERE id=?", [event.id, updated.id]);
        }
      } catch { calendarWarnings += 1; }
    }
    return { updated: tasks.length, action, calendar_sync_warnings: calendarWarnings };
  }
  match = path.match(/^\/api\/tasks\/(\d+)$/);
  if (method === 'PATCH' && match) {
    const id = parseId(match[1]);
    const existing=get('SELECT * FROM tasks WHERE id=? AND company_id=?',[id,context.user.companyId]);
    if(!existing)throw Object.assign(new Error('Tarefa não encontrada.'),{statusCode:404});
    const fail=message=>{throw Object.assign(new Error(message),{statusCode:400});};
    const allowed=['title','description','due_at','assigned_to','type','priority','status','contact_id','deal_id'];
    const change=Object.fromEntries(Object.entries(body||{}).filter(([key])=>allowed.includes(key)));
    if(!Object.keys(change).length)fail('Nenhum campo permitido foi informado');
    if(change.title!==undefined){change.title=String(change.title||'').trim().slice(0,160);if(!change.title)fail('Informe o título da tarefa.');}
    if(change.description!==undefined)change.description=String(change.description||'').slice(0,1000);
    if(change.type!==undefined&&change.type!==existing.type&&!validTaskType(context.user.companyId,change.type))fail('Tipo de tarefa inválido.');
    if(change.priority!==undefined&&!['urgent','high','normal','low'].includes(change.priority))fail('Prioridade inválida.');
    if(change.status!==undefined&&!['pending','completed','cancelled'].includes(change.status))fail('Status inválido.');
    if(change.due_at!==undefined){if(change.due_at){if(Number.isNaN(new Date(change.due_at).getTime()))fail('Informe uma data válida.');change.due_at=new Date(change.due_at).toISOString();}else change.due_at=null;}
    if(change.assigned_to!==undefined){change.assigned_to=change.assigned_to?parseId(change.assigned_to):null;if(change.assigned_to&&change.assigned_to!==existing.assigned_to)assertCompanyOwner(context.user.companyId,change.assigned_to);}
    if(change.contact_id!==undefined){change.contact_id=change.contact_id?parseId(change.contact_id):null;if(change.contact_id&&!get('SELECT 1 FROM contacts WHERE id=? AND company_id=?',[change.contact_id,context.user.companyId]))fail('Contato não encontrado nesta empresa.');}
    if(change.deal_id!==undefined){change.deal_id=change.deal_id?parseId(change.deal_id):null;if(change.deal_id){const deal=get('SELECT d.id,d.contact_id FROM deals d JOIN contacts c ON c.id=d.contact_id WHERE d.id=? AND c.company_id=?',[change.deal_id,context.user.companyId]);if(!deal)fail('Negócio não encontrado nesta empresa.');if(change.contact_id!=null&&change.contact_id!==deal.contact_id)fail('O contato informado não pertence a este negócio.');change.contact_id=deal.contact_id;}}
    else if(change.contact_id!==undefined&&change.contact_id!==existing.contact_id&&existing.deal_id){const deal=get('SELECT contact_id FROM deals WHERE id=?',[existing.deal_id]);if(deal?.contact_id!==change.contact_id)change.deal_id=null;}
    if(change.contact_id!==undefined&&change.contact_id!==existing.contact_id)change.conversation_id=null;
    if(change.status!==undefined)change.completed_at=change.status==='pending'?null:(existing.status===change.status?existing.completed_at||now():now());
    const entries=Object.entries(change);
    run(`UPDATE tasks SET ${entries.map(([key])=>`${key}=?`).join(', ')} WHERE id=? AND company_id=?`,[...entries.map(([,value])=>value),id,context.user.companyId]);
    const task=get('SELECT * FROM tasks WHERE id=? AND company_id=?',[id,context.user.companyId]);
    try { if(task.status==='cancelled'||task.status==='completed')await deleteGoogleTaskEvent(context.user.companyId,task.google_event_id,task.google_calendar_id); else if(task.google_event_id)await updateGoogleTaskEvent(context.user.companyId,task); else {const event=await createGoogleTaskEvent(context.user.companyId,task);if(event?.id){run("UPDATE tasks SET google_event_id=?,google_calendar_id='primary' WHERE id=?",[event.id,id]);task.google_event_id=event.id;task.google_calendar_id='primary';}} } catch(error){task.calendar_sync_warning=error.message;}
    return task;
  }
  match = path.match(/^\/api\/tasks\/(\d+)$/);
  if (method === 'DELETE' && match) {
    const id=parseId(match[1]); const task=get('SELECT * FROM tasks WHERE id=? AND company_id=?',[id,context.user.companyId]); if(!task)throw Object.assign(new Error('Tarefa não encontrada.'),{statusCode:404});
    try{await deleteGoogleTaskEvent(context.user.companyId,task.google_event_id,task.google_calendar_id);}catch{}
    run('DELETE FROM tasks WHERE id=?',[id]); return {deleted:true};
  }

  match = path.match(/^\/api\/conversations\/(\d+)\/summary$/);
  if (method === 'POST' && match) {
    requirePermission(context,'conversations.edit');
    return refreshConversationSummary(context.user.companyId,parseId(match[1]));
  }

  if(method==='GET'&&path==='/api/administration/whatsapp'){
    requireRole(context,['admin','manager']);
    ensureCompanyPipelines(context.user.companyId);
    return whatsappNumberRouting(context.user.companyId);
  }
  const whatsappRouteMatch=path.match(/^\/api\/administration\/whatsapp\/numbers\/(\d{1,40})\/route$/);
  if(method==='PUT'&&whatsappRouteMatch){
    requireRole(context,['admin','manager']);
    ensureCompanyPipelines(context.user.companyId);
    return saveWhatsAppNumberRoute(context.user.companyId,whatsappRouteMatch[1],body||{});
  }

  if(path==='/api/integrations/meta/own-app'){
    requireRole(context,['admin']);
    const companyId=context.user.companyId;
    if(method==='GET')return clientMetaAppSetup(companyId,String(process.env.PUBLIC_URL||oauthCallbackBaseUrl(request)));
    if(method==='PUT'){await saveOwnMetaApplication(body||{},companyId,{actorId:context.user.id});return clientMetaAppSetup(companyId,String(process.env.PUBLIC_URL||oauthCallbackBaseUrl(request)));}
    if(method==='DELETE')return disconnectOwnMetaApplication(companyId,{actorId:context.user.id});
  }
  if(method==='GET'&&path==='/api/integrations/status')return integrationSummary({meta:()=>metaIntegrationStatus(request,context.user.companyId),google:()=>googleStatus(context.user.companyId),google_ads:()=>googleAdsStatus(context.user.companyId)});
  if(method==='GET'&&path==='/api/meta/status')return metaIntegrationStatus(request,context.user.companyId);
  if(method==='GET'&&path==='/api/integrations/instagram/accounts')return instagramAccounts(context.user.companyId);
  if(method==='POST'&&path==='/api/integrations/instagram/start'){
    requireRole(context,['admin']);
    return {url:metaAuthorizationUrl(context.user,`${oauthCallbackBaseUrl(request)}/api/integrations/meta/callback`,{instagram:true})};
  }
  if(method==='POST'&&path==='/api/integrations/instagram/connect'){requireRole(context,['admin']);return connectInstagram(context.user.companyId,body?.page_id);}
  if(method==='POST'&&path==='/api/integrations/instagram/disconnect'){requireRole(context,['admin']);return disconnectInstagram(context.user.companyId);}
  if(method==='POST'&&path==='/api/integrations/instagram/webhook'){
    if(!context.user.isMaster&&!clientMetaAppStatus(context.user.companyId).configured)throw Object.assign(new Error('A configuração global do webhook é feita pelo administrador da plataforma Atenva.'),{statusCode:403});
    requireRole(context,['admin']);return configureInstagramWebhook(String(process.env.PUBLIC_URL||'https://atenva.com.br'),context.user.companyId);
  }
  if (method === 'GET' && path === '/api/meta/oauth/start') return {url:metaAuthorizationUrl(context.user,`${oauthCallbackBaseUrl(request)}/api/integrations/meta/callback`)};
  if(method==='POST'&&path==='/api/meta/whatsapp/direct-connect'){
    requireRole(context,['admin']);
    return connectWhatsAppDirect(body||{},context.user.companyId,`${oauthCallbackBaseUrl(request)}/api/webhooks/whatsapp`);
  }
  if (method === 'POST' && path === '/api/meta/whatsapp/embedded-signup') {
    requireRole(context, ['admin', 'manager']);
    const oauthStatus=metaOauthStatus();
    if (!oauthStatus.embedded_signup_production_ready && !context.user.isMaster) {
      throw Object.assign(new Error('A conexão do WhatsApp está aguardando liberação de produção pela Meta. Assim que a Meta liberar o Atenva, este mesmo botão ficará disponível para sua empresa.'), { statusCode: 503 });
    }
    return completeWhatsAppEmbeddedSignup({ code:body.code, wabaId:body.waba_id, phoneNumberId:body.phone_number_id, onboardingType:body.onboarding_type, companyId:context.user.companyId });
  }
  if (method === 'PUT' && path === '/api/meta/whatsapp/numbers/active') {
    requireRole(context, ['admin', 'manager']);
    return selectWhatsAppNumber(context.user.companyId, body.phone_number_id);
  }
  if (method === 'GET' && path === '/api/message-templates') return approvedTemplates(context.user.companyId);
  if (method === 'POST' && path === '/api/message-templates') {
    requireRole(context, ['admin', 'manager']);
    const displayName = String(body.display_name || '').trim().slice(0, 120);
    const messageBody = String(body.body || '').trim().slice(0, 2000);
    const category = ['marketing', 'utility', 'authentication'].includes(body.category) ? body.category : 'marketing';
    if (!displayName || !messageBody) throw Object.assign(new Error('Informe o nome e a mensagem do modelo.'), { statusCode: 400 });
    const metaName = `local_${Date.now()}_${displayName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 80) || 'modelo'}`;
    const result = run("INSERT INTO message_templates (company_id,meta_name,display_name,category,language,body,status,source) VALUES (?,?,?,?,?,?,'approved','local')", [context.user.companyId, metaName, displayName, category, 'pt_BR', messageBody]);
    return get('SELECT id,meta_name,display_name,category,language,body,source FROM message_templates WHERE id=?', [result.lastInsertRowid]);
  }
  if (method === 'POST' && path === '/api/message-templates/sync') {
    requireRole(context, ['admin', 'manager']);
    return syncApprovedTemplates(context.user.companyId);
  }
  if (method === 'GET' && path === '/api/campaigns') return campaignList(context.user.companyId);
  match = path.match(/^\/api\/campaigns\/(\d+)$/);
  if (method === 'GET' && match) return campaignDetail(parseId(match[1]), context.user.companyId);
  if (method === 'POST' && path === '/api/campaigns/import') {
    requireRole(context, ['admin', 'manager']);
    return importCampaign({ name: body.name, templateId: body.template_id, fileName: body.file_name, dataBase64: body.data_base64, userId: context.user.id, companyId: context.user.companyId });
  }
  match = path.match(/^\/api\/campaigns\/(\d+)\/start$/);
  if (method === 'POST' && match) {
    requireRole(context, ['admin', 'manager']);
    if (body.confirm_compliance !== true) throw Object.assign(new Error('Confirme o consentimento dos destinatários antes de iniciar.'), { statusCode: 400 });
    return startCampaign(parseId(match[1]), { simulate: body.simulate === true, companyId: context.user.companyId });
  }
  match = path.match(/^\/api\/campaigns\/(\d+)\/cancel$/);
  if (method === 'POST' && match) {
    requireRole(context, ['admin', 'manager']);
    return cancelCampaign(parseId(match[1]), context.user.companyId);
  }
  if (method === 'PUT' && path === '/api/meta/config') {
    requireRole(context, ['admin', 'manager']);
    if (!context.user.isMaster) throw Object.assign(new Error('A configuração manual do WhatsApp é exclusiva do suporte Atenva. Use a conexão oficial com Facebook.'), { statusCode: 403 });
    return saveMetaConfig(body || {}, context.user.companyId);
  }
  if (method === 'POST' && path === '/api/meta/test') {
    requireRole(context, ['admin', 'manager']);
    if (!context.user.isMaster) throw Object.assign(new Error('A validação manual do WhatsApp é exclusiva do suporte Atenva.'), { statusCode: 403 });
    return testMetaConnection(context.user.companyId);
  }
  if (method === 'POST' && path === '/api/meta/sync') {
    requireRole(context, ['admin', 'manager']);
    const range = dateRange(url);
    return syncMetaAnalytics(range.start, range.end, context.user.companyId);
  }
  if (method === 'GET' && path === '/api/meta/metrics') {
    const range = dateRange(url);
    let daily = all('SELECT * FROM company_meta_metrics_daily WHERE company_id=? AND date BETWEEN ? AND ? ORDER BY date', [context.user.companyId, range.start, range.end]);
    if (!metaIsConfigured(context.user.companyId) && !daily.length) {
      daily = Array.from({ length: 7 }, (_, index) => {
        const date = new Date(`${range.end}T12:00:00Z`); date.setUTCDate(date.getUTCDate() - (6 - index));
        return { date: date.toISOString().slice(0, 10), conversations_started: 9 + index * 2, messages_sent: 27 + index * 4, messages_delivered: 25 + index * 4, messages_read: 19 + index * 3, messages_received: 21 + index * 3, spend_cents: 1180 + index * 140 };
      }).filter(row => row.date >= range.start && row.date <= range.end);
    }
    const totals = daily.reduce((sum, row) => ({ conversations_started: sum.conversations_started + row.conversations_started, messages_sent: sum.messages_sent + row.messages_sent, messages_delivered: sum.messages_delivered + row.messages_delivered, messages_read: sum.messages_read + row.messages_read, messages_received: sum.messages_received + row.messages_received, spend_cents: sum.spend_cents + row.spend_cents }), { conversations_started: 0, messages_sent: 0, messages_delivered: 0, messages_read: 0, messages_received: 0, spend_cents: 0 });
    return { connected: metaIsConfigured(context.user.companyId), demo: !metaIsConfigured(context.user.companyId), range, totals, daily };
  }
  if (method === 'GET' && path === '/api/meta/ads/accounts') return metaAdAccounts(context.user.companyId);
  if (method === 'GET' && path === '/api/meta/businesses') return metaBusinesses(context.user.companyId);
  if (method === 'PUT' && path === '/api/meta/businesses/active') { requireRole(context,['admin','manager']); return selectMetaBusiness(context.user.companyId,body?.business_id); }
  if (method === 'POST' && path === '/api/meta/marketing/sync') { requireRole(context,['admin','manager']); return syncMetaMarketing(context.user.companyId); }
  if (method === 'GET' && path === '/api/meta/ads/campaigns') return metaAdCampaigns(context.user.companyId,url.searchParams.get('account_id'));
  if (method === 'GET' && path === '/api/meta/pages') return metaPages(context.user.companyId);
  if (method === 'GET' && path === '/api/meta/lead-forms') return metaLeadForms(context.user.companyId,url.searchParams.get('page_id'));
  if(method==='POST'&&path==='/api/meta/lead-forms/sync'){
    requireRole(context,['admin','manager']);
    const pageId=String(body?.page_id||'');const formId=String(body?.form_id||'');
    const batch=await metaFormLeadIds(context.user.companyId,pageId,formId,body?.after);
    const results=await processMetaLeadWebhook({entry:[{id:pageId,changes:batch.ids.map(id=>({field:'leadgen',value:{leadgen_id:id,form_id:formId}}))}]},context.user.companyId);
    return {processed:results.filter(item=>!item.duplicate).length,duplicates:results.filter(item=>item.duplicate).length,next_cursor:batch.nextCursor,company_id:context.user.companyId};
  }
  if (method === 'POST' && path === '/api/meta/leads/activate') { requireRole(context,['admin','manager']); return activateMetaLeadRetrieval(context.user.companyId); }
  if (method === 'GET' && path === '/api/meta/ads/insights') {
    const range=dateRange(url); return metaAdsInsights(context.user.companyId,url.searchParams.get('account_id'),range.start,range.end,url.searchParams.get('campaign_id')||'');
  }

  if(method==='GET'&&path==='/api/companies/deleted'){requirePlatformAdmin(context);return all('SELECT id,name,slug,deleted_at FROM company_profiles WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC').filter(company=>privateCompanyAllowed(company.id,context.user));}
  const profileDelete=path.match(/^\/api\/companies\/(\d+)$/);if(method==='DELETE'&&profileDelete){requirePlatformAdmin(context);return deleteCompanyProfile(context,parseId(profileDelete[1]),body);}
  const profileRestore=path.match(/^\/api\/companies\/(\d+)\/restore$/);if(method==='POST'&&profileRestore){requirePlatformAdmin(context);return restoreCompanyProfile(context,parseId(profileRestore[1]));}
  if(method==='GET'&&path==='/api/administration/workspace'){
    return companyWorkspace(context,{accessUrl:company=>companyAccessUrl(request,company),email:invitationEmailStatus()});
  }
  if(method==='GET'&&path==='/api/companies')return accessibleCompanyProfiles(request,context.user);
  if(method==='GET'&&path==='/api/company/profile')return activeCompanyProfile(context.user.companyId);
  if(method==='PATCH'&&path==='/api/company/profile'){
    requireCompanyAdmin(context);
    const current=get('SELECT * FROM company_profiles WHERE id=?',[context.user.companyId]);
    const name=String(body?.name??current.name).trim().slice(0,120);
    const validColor=value=>/^#[0-9a-f]{6}$/i.test(String(value||''))?String(value).toLowerCase():null;
    const primary=validColor(body?.primary_color)||current.primary_color||'#103923';
    const accent=validColor(body?.accent_color)||current.accent_color||'#a8ee32';
    const theme=['light','dark','system'].includes(body?.theme_mode)?body.theme_mode:(current.theme_mode||'light');
    const logo=String(body?.logo_url??current.logo_url??'').trim();
    if(name.length<2)throw Object.assign(new Error('Informe o nome da conta.'),{statusCode:400});
    if(logo.length>400000||logo&&!/^https:\/\//i.test(logo)&&!/^data:image\/(png|jpeg|webp);base64,/i.test(logo))throw Object.assign(new Error('Use uma imagem PNG, JPG ou WebP válida.'),{statusCode:400});
    run('UPDATE company_profiles SET name=?,logo_url=?,primary_color=?,accent_color=?,theme_mode=?,updated_at=? WHERE id=?',[name,logo||null,primary,accent,theme,now(),context.user.companyId]);
    return get('SELECT id,name,slug,logo_url,primary_color,accent_color,theme_mode FROM company_profiles WHERE id=?',[context.user.companyId]);
  }
  if (method === 'POST' && path === '/api/companies') {
    requirePlatformAdmin(context);
    const attempt=companyCreationAttempt(context,path,body);
    if(attempt.replay)return attempt.replay;
    const name=String(body?.name||'').trim().slice(0,120); if(name.length<2)throw Object.assign(new Error('Informe o nome da empresa.'),{statusCode:400});
    const slug=uniqueCompanySlug(name);
    const companyId=transaction(()=>{
      const created=run(`INSERT INTO company_profiles (name,slug,status,created_by) VALUES (?,?,'active',?)`,[name,slug,context.user.id]);
      const id=Number(created.lastInsertRowid);
      run(`INSERT INTO user_company_memberships (company_id,user_id,role,is_active,invited_by) VALUES (?,?, 'owner',1,?)`,[id,context.user.id,context.user.id]);
      ensureCompanyPipelines(id);ensureCompanyAgentConfig(id);qualificationConfig(id);ensureCompanyLossReasons(db,id);
      const company=get('SELECT * FROM company_profiles WHERE id=?',[id]);
      attempt.save({...company,access_url:companyAccessUrl(request,company)});
      return id;
    });
    const company=get('SELECT * FROM company_profiles WHERE id=?',[companyId]);
    return {...company,access_url:companyAccessUrl(request,company)};
  }
  if (method === 'POST' && path === '/api/clients') {
    requirePlatformAdmin(context);
    const attempt=companyCreationAttempt(context,path,body);
    if(attempt.replay)return attempt.replay;
    const name=String(body?.name||'').trim().slice(0,120);
    const adminName=String(body?.admin_name||'').trim().slice(0,120);
    const adminEmail=String(body?.admin_email||'').trim().toLowerCase().slice(0,254);
    const adminPassword=String(body?.admin_password||'');
    const plan=['starter','business','scale'].includes(body?.plan)?body.plan:'business';
    const status=['trial','active'].includes(body?.status)?body.status:'trial';
    const maxUsers=companyUserLimit(body?.max_users, {starter:3,business:10,scale:30}[plan]);
    if(name.length<2)throw Object.assign(new Error('Informe o nome da empresa.'),{statusCode:400});
    if(adminName.length<2)throw Object.assign(new Error('Informe o nome do administrador do cliente.'),{statusCode:400});
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail))throw Object.assign(new Error('Informe um e-mail válido para o administrador.'),{statusCode:400});
    const existingAdmin=get('SELECT id,is_master FROM users WHERE lower(email)=?',[adminEmail]);
    if(existingAdmin?.is_master)throw Object.assign(new Error('Use um e-mail de cliente, não um acesso de administrador da plataforma.'),{statusCode:409});
    if(adminPassword){
      validateNewPassword(adminPassword);
      if(existingAdmin)throw Object.assign(new Error('Este e-mail já possui acesso. Escolha enviar um convite para manter a senha existente.'),{statusCode:409});
    }
    const slug=uniqueCompanySlug(body?.slug||name);
    const trialEndsAt=status==='trial'?new Date(Date.now()+14*86_400_000).toISOString():null;
    let companyId;let invitation;let administrator={name:adminName,email:adminEmail};
    transaction(()=>{
      const created=run(`INSERT INTO company_profiles (name,slug,status,plan,max_users,trial_ends_at,created_by) VALUES (?,?,?,?,?,?,?)`,[name,slug,status,plan,maxUsers,trialEndsAt,context.user.id]);
      companyId=Number(created.lastInsertRowid);
      run(`INSERT INTO user_company_memberships (company_id,user_id,role,is_active,invited_by) VALUES (?,?,'owner',1,?)`,[companyId,context.user.id,context.user.id]);
      ensureCompanyPipelines(companyId);ensureCompanyAgentConfig(companyId);qualificationConfig(companyId);ensureCompanyLossReasons(db,companyId);
      if(adminPassword){
        const result=run(`INSERT INTO users(name,email,password_hash,role,avatar,status,is_active,is_master,active_company_id)
          VALUES (?,?,?,'admin',?,'online',1,0,?)`,[adminName,adminEmail,hashPassword(adminPassword),adminName.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase(),companyId]);
        const userId=Number(result.lastInsertRowid);
        run(`INSERT INTO user_company_memberships(company_id,user_id,role,is_active,invited_by) VALUES (?,?,'owner',1,?)`,[companyId,userId,context.user.id]);
        administrator={...administrator,id:userId,role:'admin'};
      }else{
        invitation=prepareInvitation({request,email:adminEmail,role:'admin',companyId,inviterId:context.user.id,name:adminName});
      }
      run(`INSERT INTO security_events(user_id,event_type,details) VALUES (?,'client_provisioned',?)`,[context.user.id,JSON.stringify({company_id:companyId,access_mode:adminPassword?'password':'invitation'})]);
      const company=get('SELECT * FROM company_profiles WHERE id=?',[companyId]);
      attempt.save({company:{...company,access_url:companyAccessUrl(request,company)},administrator,access_mode:adminPassword?'password':'invitation',invitation:invitation||null});
    });
    if(invitation)invitation=await deliverInvitation(invitation,context.user.name);
    const company=get('SELECT * FROM company_profiles WHERE id=?',[companyId]);
    return attempt.save({company:{...company,access_url:companyAccessUrl(request,company)},administrator,access_mode:adminPassword?'password':'invitation',invitation:invitation||null});
  }
  let companyUpdate=path.match(/^\/api\/companies\/(\d+)$/);
  if(method==='PATCH'&&companyUpdate){
    requirePlatformAdmin(context);
    const companyId=parseId(companyUpdate[1]);const company=get('SELECT * FROM company_profiles WHERE id=? AND deleted_at IS NULL',[companyId]);
    if(!company)throw Object.assign(new Error('Cliente não encontrado.'),{statusCode:404});
    const status=['trial','active','suspended','cancelled'].includes(body?.status)?body.status:company.status;
    const plan=['starter','business','scale'].includes(body?.plan)?body.plan:company.plan;
    const maxUsers=companyUserLimit(body?.max_users,company.max_users);
    const name=String(body?.name??company.name).trim();
    if(name.length<2||name.length>120)throw Object.assign(new Error('Informe o nome da empresa, com até 120 caracteres.'),{statusCode:400});
    let trialEndsAt=company.trial_ends_at;
    if(Object.hasOwn(body||{},'trial_ends_at')){
      if(body.trial_ends_at===null||body.trial_ends_at==='')trialEndsAt=null;
      else if(!Number.isFinite(Date.parse(body.trial_ends_at)))throw Object.assign(new Error('Informe uma data de término de teste válida.'),{statusCode:400});
      else trialEndsAt=new Date(body.trial_ends_at).toISOString();
    }
    run('UPDATE company_profiles SET name=?,status=?,plan=?,max_users=?,trial_ends_at=?,updated_at=? WHERE id=?',[name,status,plan,maxUsers,trialEndsAt,now(),companyId]);
    const updated=get('SELECT * FROM company_profiles WHERE id=?',[companyId]);return {...updated,access_url:companyAccessUrl(request,updated)};
  }
  const companySwitch=path.match(/^\/api\/companies\/(\d+)\/activate$/);
  if (companySwitch && (method === 'GET' || method === 'POST')) {
    const companyId = parseId(companySwitch[1]);
    if (method === 'GET') return companyActivationSession(context.user, companyId, context.csrfToken);
    const user = companyActivationUser(context.user, companyId);
    if (Number(user.active_company_id) !== companyId) {
      run('UPDATE users SET active_company_id=? WHERE id=?',[companyId,context.user.id]);
    }
    return {...companyActivationSession(context.user,companyId,context.csrfToken),active_company_id:companyId};
  }
  if (method === 'GET' && path === '/api/invitations') {
    if(platformInvitation)requirePlatformAdmin(context);else requireAccountCapability(context,'view_settings');
    const where=platformInvitation?'':'WHERE i.company_id=?',params=platformInvitation?[]:[context.user.companyId];
    return all(`SELECT i.id,i.invitation_name AS name,i.email,i.role,i.company_id,i.expires_at,i.accepted_at,i.revoked_at,i.created_at,delivery.status AS email_status,delivery.sent_at AS email_sent_at,delivery.last_error AS email_error,
      c.name AS company_name,u.name AS inviter_name
      FROM user_invitations i LEFT JOIN company_profiles c ON c.id=i.company_id JOIN users u ON u.id=i.invited_by LEFT JOIN invitation_email_delivery delivery ON delivery.invitation_id=i.id
      ${where} ORDER BY i.created_at DESC LIMIT 100`,params).filter(invitation=>privateCompanyAllowed(invitation.company_id,context.user));
  }
  const allowedInvitationRoles=()=>platformInvitation?(isGeneralAdmin(context)?['master','admin','manager','agent']:['admin','manager','agent']):accountCapabilities(context).invite_roles;
  if (method === 'POST' && path === '/api/invitations') {
    if(platformInvitation)requirePlatformAdmin(context);else requireAccountCapability(context,'invite');
    const name=String(body?.name||'').trim(),email=String(body?.email||'').trim().toLowerCase(),requestedRole=String(body?.role||'');
    if(name.length<2||name.length>120)throw Object.assign(new Error('Informe o nome da pessoa, com até 120 caracteres.'),{statusCode:400});
    if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Object.assign(new Error('Informe um e-mail válido.'),{statusCode:400});
    if(!requestedRole)throw Object.assign(new Error('Selecione o nível de acesso.'),{statusCode:400});
    if(!allowedInvitationRoles().includes(requestedRole))throw Object.assign(new Error('Você não pode conceder esta permissão.'),{statusCode:403});
    if(email===primaryAdminEmail())throw Object.assign(new Error('O acesso do Administrador Geral é protegido.'),{statusCode:403});
    const companyId=platformInvitation&&requestedRole==='master'&&!body?.company_id?null:parseId(body?.company_id);
    if(!platformInvitation&&Number(companyId)!==Number(context.user.companyId))throw Object.assign(new Error('Você só pode convidar pessoas para a empresa ativa.'),{statusCode:403});
    if(companyId&&!privateCompanyAllowed(companyId,context.user))throw Object.assign(new Error('Este ambiente não aceita outros acessos.'),{statusCode:403});
    return createInvitation({request,name,email,role:requestedRole,companyId,inviterId:context.user.id,inviterName:context.user.name});
  }
  const resendMatch=path.match(/^\/api\/invitations\/(\d+)\/resend$/);
  if(method==='POST'&&resendMatch){
    if(platformInvitation)requirePlatformAdmin(context);else requireAccountCapability(context,'invite');
    const invitation=get('SELECT * FROM user_invitations WHERE id=?',[parseId(resendMatch[1])]);
    if(!invitation||!platformInvitation&&Number(invitation.company_id)!==Number(context.user.companyId)||!privateCompanyAllowed(invitation.company_id,context.user))throw Object.assign(new Error('Convite não encontrado.'),{statusCode:404});
    if(!allowedInvitationRoles().includes(invitation.role))throw Object.assign(new Error('Você não pode conceder esta permissão.'),{statusCode:403});
    if(invitation.role==='master')requireGeneralAdmin(context);
    if(invitation.accepted_at||invitation.revoked_at)throw Object.assign(new Error('Este convite já foi aceito ou revogado.'),{statusCode:409});
    let link=invitationUrl(invitation.id);
    if(!link||new Date(invitation.expires_at)<=new Date()||!invitationIsUsable(invitationByToken(new URL(link).searchParams.get('invite'))))return createInvitation({request,name:invitation.invitation_name,email:invitation.email,role:invitation.role,companyId:invitation.company_id,inviterId:context.user.id,inviterName:context.user.name});
    return deliverInvitation({...invitation,invite_url:link},context.user.name);
  }
  if(method==='GET'&&path==='/api/invitation-email/status'){
    requireAccountCapability(context,'view_settings');return invitationEmailStatus();
  }
  const revokeMatch=path.match(/^\/api\/invitations\/(\d+)\/revoke$/);
  if(method==='POST'&&revokeMatch){
    if(platformInvitation)requirePlatformAdmin(context);else requireAccountCapability(context,'invite');
    const invitation=get('SELECT * FROM user_invitations WHERE id=?',[parseId(revokeMatch[1])]);
    if(!invitation||!platformInvitation&&Number(invitation.company_id)!==Number(context.user.companyId)||!privateCompanyAllowed(invitation.company_id,context.user))throw Object.assign(new Error('Convite não encontrado.'),{statusCode:404});
    if(!allowedInvitationRoles().includes(invitation.role))throw Object.assign(new Error('Você não pode alterar este convite.'),{statusCode:403});
    if(invitation.role==='master')requireGeneralAdmin(context);
    run('UPDATE user_invitations SET revoked_at=? WHERE id=? AND accepted_at IS NULL',[now(),invitation.id]);return {revoked:true};
  }

  const platformUserMatch=path.match(/^\/api\/platform\/users\/(\d+)$/);
  if(method==='PATCH'&&platformUserMatch)return updatePlatformUser(context,parseId(platformUserMatch[1]),body||{});
  if(method==='DELETE'&&platformUserMatch)return deletePlatformUser(context,parseId(platformUserMatch[1]));
  const accessEmailMatch=path.match(/^\/api\/platform\/users\/(\d+)\/resend-access$/);
  if(method==='POST'&&accessEmailMatch){
    const prepared=preparePlatformAccessEmail(context,parseId(accessEmailMatch[1]),body,{idempotencyKey:request.headers?.['idempotency-key']});if(prepared.done)return prepared.result;
    validatePlatformAccessEmail(context,prepared);const result=finishPlatformAccessEmail(prepared,await sendPlatformAccessEmail(prepared));
    if(!result.email_sent)throw Object.assign(new Error(result.message||'Não foi possível confirmar o envio do acesso.'),{statusCode:502,code:result.email_error});return result;
  }
  if(method==='GET'&&path==='/api/platform/users')return platformUsers(context);
  if (method === 'GET' && path === '/api/users') {
    requireScopedCompany(context);
    if(url.searchParams.get('scope')==='owners')return companyOwnerCandidates(context.user.companyId);
    return companyTeam(context.user.companyId,accountCapabilities(context).manage_team).map(user=>companyTeamFlags(context,user));
  }
  if (method === 'POST' && path === '/api/users') {
    requirePlatformAdmin(context);
    if(Array.isArray(body?.users)&&(body.users.length<1||body.users.length>20))throw Object.assign(new Error('Crie de 1 a 20 acessos por vez.'),{statusCode:400});
    const requestedUsers = Array.isArray(body?.users) ? body.users : [body || {}];
    if(requestedUsers.some(item=>!['master','admin','manager','agent'].includes(item?.role)))throw Object.assign(new Error('Selecione um nível de acesso válido para cada pessoa.'),{statusCode:400});
    const normalized = requestedUsers.map(item => ({
      name: String(item.name || '').trim().slice(0, 120),
      email: String(item.email || '').trim().toLowerCase().slice(0, 254),
      password: String(item.password || ''),
      role: ['master', 'admin', 'manager', 'agent'].includes(item.role) ? item.role : 'agent',
      companyId: item.role==='master'&&!item.company_id?null:parseId(item.company_id)
    }));
    if(normalized.some(item=>item.role==='master'))requireGeneralAdmin(context);
    if(normalized.some(item=>item.email===primaryAdminEmail()))throw Object.assign(new Error('O acesso do Administrador Geral é protegido.'),{statusCode:403});
    if (normalized.some(item => item.name.length < 2)) throw Object.assign(new Error('Informe o nome de cada usuário'), { statusCode: 400 });
    const isTestAccess = item => item.email === 'teste' && item.role !== 'master' &&
      get('SELECT slug FROM company_profiles WHERE id=?', [item.companyId])?.slug === 'atenva-testes';
    if (normalized.some(item => !isTestAccess(item) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.email))) throw Object.assign(new Error('Informe um e-mail válido. O usuário teste está disponível apenas no ambiente Atenva Testes.'), { statusCode: 400 });
    normalized.forEach(item => {
      if (isTestAccess(item)) {
        if (item.password.length < 8 || item.password.length > 256 || !/[a-z]/.test(item.password) || !/[A-Z]/.test(item.password) || !/\d/.test(item.password)) throw Object.assign(new Error('A senha de teste precisa ter de 8 a 256 caracteres, letra maiúscula, minúscula e número.'), { statusCode: 400 });
      } else validateNewPassword(item.password);
    });
    if (new Set(normalized.map(item => item.email)).size !== normalized.length) throw Object.assign(new Error('Não repita o mesmo e-mail'), { statusCode: 400 });
    const existingUsers = normalized.map(item => get('SELECT id,is_master FROM users WHERE lower(email)=?', [item.email]));
    if (existingUsers.some(user => user?.is_master)) throw Object.assign(new Error('Um administrador da plataforma não pode ser redefinido por este formulário'), { statusCode: 403 });
    if (existingUsers.some(Boolean) && body.replace_existing !== true) throw Object.assign(new Error('Um dos e-mails já possui acesso. Confirme a redefinição para continuar'), { statusCode: 409 });
    if(normalized.some((item,index)=>item.role==='master'&&existingUsers[index]))throw Object.assign(new Error('Para converter um acesso existente, use a edição explícita na administração da Atenva.'),{statusCode:409});
    if (normalized.some(item => item.companyId&&!get('SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL', [item.companyId]))) throw Object.assign(new Error('Selecione uma empresa válida'), { statusCode: 400 });
    const createdIds = transaction(() => normalized.map(item => {
      const existing = get('SELECT id FROM users WHERE lower(email)=?', [item.email]);
      if(item.role!=='master'){
        const membership=existing&&get(`SELECT m.is_active,u.is_active AS user_active FROM user_company_memberships m JOIN users u ON u.id=m.user_id WHERE m.company_id=? AND m.user_id=?`,[item.companyId,existing.id]);
        ensureCompanyCapacity(item.companyId,membership?.is_active&&membership.user_active?0:1,item.email);
      }
      let userId;
      if (existing) {
        userId = Number(existing.id);
        run(`UPDATE users SET name=?,password_hash=?,role=?,avatar=?,status='online',is_active=1,is_master=?,active_company_id=? WHERE id=?`,
          [item.name, hashPassword(item.password), item.role === 'master' ? 'admin' : item.role, item.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase(), item.role === 'master' ? 1 : 0, item.companyId, userId]);
      } else {
        const created = run(`INSERT INTO users (name,email,password_hash,role,avatar,status,is_active,is_master,active_company_id)
          VALUES (?,?,?,?,?,'online',1,?,?)`, [item.name, item.email, hashPassword(item.password), item.role === 'master' ? 'admin' : item.role, item.name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase(), item.role === 'master' ? 1 : 0, item.companyId]);
        userId = Number(created.lastInsertRowid);
      }
      if(item.companyId)run(`INSERT INTO user_company_memberships (company_id,user_id,role,is_active,invited_by)
        VALUES (?,?,?,1,?) ON CONFLICT(company_id,user_id) DO UPDATE SET role=excluded.role,is_active=1,invited_by=excluded.invited_by`, [item.companyId, userId, item.role === 'master' ? 'owner' : item.role, context.user.id]);
      run(`UPDATE user_invitations SET revoked_at=? WHERE lower(email)=? AND company_id=? AND accepted_at IS NULL AND revoked_at IS NULL`,[now(),item.email,item.companyId]);
      if (existing) {
        run('DELETE FROM sessions WHERE user_id=?',[userId]);
        run(`INSERT INTO security_events (user_id,event_type,details) VALUES (?, 'admin_access_reset', ?)`, [context.user.id, JSON.stringify({ target_user_id:userId,company_id:item.companyId })]);
      }
      return userId;
    }));
    const createdUsers = createdIds.map(id => get('SELECT id,name,email,role,avatar,status,is_active FROM users WHERE id=?', [id]));
    return requestedUsers.length === 1 ? createdUsers[0] : { users: createdUsers };
  }

  match=path.match(/^\/api\/users\/(\d+)$/);
  if((method==='PATCH'||method==='DELETE')&&match){
    requireScopedCompany(context);requireAccountCapability(context,'manage_team');
    if(body?.company_id!==undefined&&Number(body.company_id)!==Number(context.user.companyId))throw Object.assign(new Error('Gerencie os acessos somente da empresa ativa.'),{statusCode:403});
    const id=parseId(match[1]),target=get('SELECT * FROM users WHERE id=?',[id]);
    const membership=get('SELECT * FROM user_company_memberships WHERE user_id=? AND company_id=?',[id,context.user.companyId]);
    if(!target||!membership)throw Object.assign(new Error('Usuário não encontrado nesta empresa.'),{statusCode:404});
    const role=Object.hasOwn(body||{},'role')?body.role:null;
    if(role!==null&&!['admin','manager','agent'].includes(role))throw Object.assign(new Error('Nível de acesso inválido.'),{statusCode:400});
    let active=null;
    if(Object.hasOwn(body||{},'is_active')){
      if(![true,false,0,1].includes(body.is_active))throw Object.assign(new Error('Status de acesso inválido.'),{statusCode:400});
      active=body.is_active?1:0;
    }
    assertCompanyUserChange(context,target,membership,{role,active,remove:method==='DELETE'});
    return transaction(()=>{
      if(method==='DELETE'){
        run('DELETE FROM user_company_memberships WHERE user_id=? AND company_id=?',[id,context.user.companyId]);
        run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'company_user_removed',?)",[context.user.id,JSON.stringify({target_user_id:id,company_id:context.user.companyId})]);
        return {deleted:true};
      }
      if(Object.hasOwn(body||{},'password'))throw Object.assign(new Error('A redefinição de senha é feita pela administração da Atenva ou pelo próprio usuário.'),{statusCode:403});
      if(Object.hasOwn(body||{},'name')||Object.hasOwn(body||{},'email'))updateCompanyUserIdentity(context,id,body);
      if(role)run('UPDATE user_company_memberships SET role=? WHERE user_id=? AND company_id=?',[role,id,context.user.companyId]);
      if(active!==null){
        if(active&&!membership.is_active)ensureCompanyCapacity(context.user.companyId,1);
        run('UPDATE user_company_memberships SET is_active=? WHERE user_id=? AND company_id=?',[active,id,context.user.companyId]);
      }
      run("INSERT INTO security_events(user_id,event_type,details) VALUES(?,'user_access_updated',?)",[context.user.id,JSON.stringify({target_user_id:id,company_id:context.user.companyId,role,is_active:active})]);
      return companyTeam(context.user.companyId,true).map(user=>companyTeamFlags(context,user)).find(user=>Number(user.id)===id);
    });
  }

  if (method === 'POST' && path === '/api/webhooks/whatsapp') {
    const outcomes = await processWebhook(body,{deferAgent:request.deferInboundAgent,onAgentQueued:job=>request.deferredInboundJobs?.push(job)});
    return { received: true, processed: outcomes.length };
  }
  if(method==='POST'&&path==='/api/webhooks/instagram'){const outcomes=await processInstagramWebhook(body);return {received:true,processed:outcomes.length};}
  if (method === 'POST' && path === '/api/webhooks/meta-leads') {
    const outcomes=await processMetaLeadWebhook(body);
    return {received:true,processed:outcomes.length,outcomes};
  }
  throw Object.assign(new Error('Rota não encontrada'), { statusCode: 404 });
}

export { processMetaLeadWebhook, processWebhook };










registerIntelligenceQualificationRefresh(refreshConversationQualification);
registerQualificationAdvancementHandler(applyQualificationWorkflowTransition);
registerWorkflowSummaryHandler((companyId,conversationId,options)=>Boolean(queueConversationSummary(companyId,conversationId,options)));
registerWorkflowOutcomeHandler(({companyId,deal,outcome,actorId})=>{const target=configuredOutcomeTarget(companyId,deal.pipeline_id,outcome);if(target)createOutcomeFollowup(deal,target,outcome,actorId);});
export async function routeApi(...args){
 const activityCursor=['POST','PATCH','PUT','DELETE'].includes(args[0].method)?Number(get('SELECT COALESCE(MAX(id),0) AS id FROM activities').id):null;
 const result=await routeApiHandler(...args),method=args[0].method,path=String(args[2]?.pathname||'');
 const readCompany=args[4]?.user?.companyId;if(method==='GET'&&readCompany&&Array.isArray(result?.deals))result.deals=decorateDealScores(readCompany,result.deals);
 if(method==='GET'&&readCompany&&path==='/api/contacts'&&args[2].searchParams.get('fields')!=='campaign-audience'&&Array.isArray(result)){const scored=new Map(decorateDealScores(readCompany,result.filter(row=>row.deal_status!=null),{contactIdKey:'id'}).map(row=>[row.id,row.score]));for(const row of result)if(scored.has(row.id))row.score=scored.get(row.id);}
 if(['POST','PATCH','PUT','DELETE'].includes(method)){
  const companyId=args[4]?.user?.companyId||null;
  if(companyId&&path!=='/api/company/intelligence'&&!path.startsWith('/api/platform/')&&!path.startsWith('/api/support/')&&!path.startsWith('/api/knowledge/conversation-learning')&&!path.startsWith('/api/chatbots')&&!/^\/api\/conversations\/\d+\/(?:chatbot|summary)$/.test(path)){flushWorkflowEvents({companyId});processSalesAutomation({companyId});flushRevenueDomainEvents({companyId});}
  if(companyId){flushIntelligenceEvidence({companyId,limit:100});flushQualificationAdvancement({companyId,limit:100});}
  if(companyId)identifyNewDealActivities(companyId,activityCursor);
  const business=path.match(/^\/api\/conversations\/(\d+)\/business-fields$/);
  if(business&&companyId&&method==='PATCH')return conversationBusinessFields(companyId,Number(business[1]));
  if(companyId&&method==='PATCH'&&/^\/api\/deals\/\d+$/.test(path)&&result?.workflow_uuid){
   return dealRecords(companyId,[{id:result.id,workflow_uuid:result.workflow_uuid}])[0]||result;
  }
  if(companyId&&method==='POST'&&path==='/api/deals/bulk'&&Array.isArray(result?.deals)){
   result.deals=dealRecords(companyId,result.deals);return result;
  }
  const moved=method==='POST'&&/^\/api\/deals\/\d+\/(?:move|reopen)$/.test(path),approved=method==='POST'&&/^\/api\/pipeline-workflow\/suggestions\/\d+$/.test(path)&&args[3]?.action==='approve';
  if(companyId&&(moved||approved)&&result?.deal?.workflow_uuid){
   const current=get('SELECT d.workflow_uuid FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE d.id=? AND ct.company_id=?',[result.deal.id,companyId]);
   if(current?.workflow_uuid===result.deal.workflow_uuid){
    const detail=workflowDetail(companyId,result.deal.id);
    if(moved)Object.assign(result,{deal:detail.deal,etag:detail.etag,workflow_detail:detail});
    else Object.assign(result,detail);
   }
  }
  if(result?.workflow_uuid){const current=get('SELECT d.*,s.pipeline_id,COALESCE(ps.display_name,s.display_name,s.name) AS stage_name FROM deals d JOIN pipeline_stages s ON s.id=d.stage_id LEFT JOIN pipeline_stage_settings ps ON ps.stage_id=s.id AND ps.company_id=? WHERE d.id=?',[companyId,result.id]);if(current&&current.workflow_uuid===result.workflow_uuid&&current.workflow_version!==result.workflow_version)Object.assign(result,current);}
  const ordered=[result?.workflow_uuid?result:null,result?.deal?.workflow_uuid?result.deal:null].filter(Boolean);
  if(ordered.length)withContactReceivedOrder(companyId,ordered,{sort:false}).forEach((row,index)=>Object.assign(ordered[index],row));
 }
 return result;
}

