import {requestAgentChannel} from './src/agent-workspace-api.js';
import {isAgentKnowledgePath,requireAgentKnowledgeAccess} from './src/agent-knowledge-access.js';
import {preparePadockQuoteReview,completePadockQuoteReview} from './src/padock-quote-assistant.js';
import {padockCompany} from './src/padock-operations.js';
import {agentChannelRowSql,resolveAgentChannel} from './src/agent-channel-scope.js';
import {prepareAgentTranscription,agentTranscriptResult,MAX_AGENT_AUDIO_REQUEST_BYTES} from './src/agent-transcription.js';
import {prepareKnowledgeFile,extractKnowledgeFile} from './src/knowledge-file.js';
import {conversationLearningJob} from './src/conversation-learning.js';
import {createIntelligenceDispatcher} from './src/intelligence-dispatch.js';
import {flushIntelligenceEvidence} from './src/intelligence-evidence.js';
import {setConversationSummaryJobListener,pendingConversationSummaryJobs,processPendingConversationSummaries,seedPendingConversationSummaries} from './src/conversation-summary-jobs.js';
import {flushQualificationAdvancement} from './src/qualification-advancement.js';
import {enrichRevenueAds} from './src/revenue-enrichment.js';
import {publicTrackingConfig,verifyTrackingOrigin,storeAttributionSession,trackingLinkForSlug,revokeAttributionSession} from './src/revenue-tracking.js';
import {trackingParameters} from './src/lead-tracking.js';
import {revenueIntegrationRequest,pruneRevenueData} from './src/revenue-api.js';
import {pipelineWorkflowIntegrationRequest} from './src/pipeline-workflow-api.js';
import {flushWorkflowEvents,checkWorkflowSlas,pruneWorkflowData} from './src/pipeline-workflow.js';
import {processRevenueExports} from './src/revenue-conversions.js';
import {trackingDestination} from './src/lead-tracking.js';
import { authorizeContentUpload, issueContentUpload, signedContentMedia, verifyContentPreview } from './src/content-media.js';
import { processApprovedContent } from './src/content-publishing.js';
import {processConversationLearningJobs,requireConversationLearningAccess} from './src/conversation-learning-worker.js';
import {processConversationSummary} from './src/conversation-summary-worker.js';
import {conversationSummary} from './src/conversation-summary.js';
import {requirePermission} from './src/role-permissions.js';
import {privateCompanyAllowed} from './src/private-company.js';
import {processChatbotJobs} from './src/chatbot-worker.js';
import {setChannelIntelligenceJobListener,seedPendingChannelIntelligence,pendingChannelIntelligenceJobs} from './src/channel-intelligence.js';
import {processChannelIntelligence} from './src/channel-intelligence-worker.js';
import {conversationHasChatbot,cancelConversationChatbot} from './src/chatbots.js';
import {prepareSupportTicket,uploadSupportTicketMedia,finishSupportTicket,cleanupSupportTicketMedia,prepareSupportAttachment,loadSupportAttachment,validateSupportAttachment} from './src/support.js';
import { publicContentApproval } from './src/content-approval.js';
import {isUnknownWebhookPath} from './src/webhook-paths.js';
import {MAX_CHAT_UPLOAD_REQUEST_BYTES} from './public/assets/chat-upload-policy.js';
import {createMediaCache} from './src/media-cache.js';
const conversationMediaCache=createMediaCache();
import {metaReadPaths,prepareMetaRead,validateMetaRead} from './src/meta-read.js';
import {publicForm,submitForm,resolveFormLink} from './src/forms.js';
import {pipeMediaResponse,validateMediaRange,mediaError} from './src/media-stream.js';
import {prepareConversationMediaStream} from './src/api.js';
import {inboundBackgroundDelay} from './src/agent-runtime.js';
import {encodeJsonResponse} from './src/json-response.js';
import {agendaNotices,agendaTasks} from './src/agenda-notices.js';
import {authorizeAutomationRequest} from './src/cron-auth.js';
import {prepareConversationAudioInput,deliverConversationAudio} from './src/outbound-audio.js';
import {logRecentAudioDeliveryFailures} from './src/audio-delivery-diagnostics.js';
import {prepareWhatsAppReceivingDiagnostics} from './src/whatsapp-receiving-diagnostics.js';
import {voiceAudioReady} from './src/voice-audio.js';
import {clientMetaApp,clientMetaWebhook,clientMetaChallenge,verifyClientMetaSignature,statelessClientMetaChallenge} from './src/meta-client-app.js';
import './src/env.js';
import {instagramChallenge,verifyInstagramSignature} from './src/instagram.js';
import { createServer } from 'node:http';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beginAgentCommandMessage, refreshAgentCommandMessage, finishAgentCommandMessage, prepareConversationTextDelivery, finishConversationTextDelivery, prepareConversationAttachmentDelivery, finishConversationAttachmentDelivery, processScheduledMessages, prepareConversationMedia, prepareConversationTranscription, saveConversationTranscription, readConversationPage, readInboxWorkspace, routeApi } from './src/api.js';
import { seed } from './src/seed.js';
import { verifyChallenge, verifySignature, whatsappDeliveryStatus } from './src/whatsapp.js';
import { authenticate, clearCookie, ensureAdminCredentials, prepareLogin, finishLogin, logout, managementAccessError, promoteConfiguredMasters, refreshCookie, requireRole } from './src/auth.js';
import { isManagementApi, managementWorkspaceApi } from './src/management-workspace.js';
import { completeMetaAuthorization, metaConfig, companyForMetaIdentifiers, metaIsConfigured, metaOauthStatus, verifyMetaLeadChallenge, verifyMetaLeadSignature } from './src/integrations.js';
import { recalculateQualifications } from './src/qualification.js';
import { db, databasePath, all, get, run, now, reloadDatabaseFromSnapshot, withChatDatabaseRead } from './src/db.js';
import { canReadSnapshotDuringUpload, persistDatabaseSnapshot, withSynchronizedDatabase } from './src/remote-snapshot.js';
import { completeGoogleAuthorization, prepareGoogleRead, executeGoogleRead, finishGoogleRead } from './src/google-calendar.js';
import { agentModelStatus, completeAgentCommand, completeAgentPreview, prepareAgentPreview, processPendingInboundMessagesWithDatabase, queueInboundMessage } from './src/agent.js';
import {agentBehaviorVersion} from './src/agent-runtime.js';
import {syncConnectedGoogleAds} from './src/google-ads.js';
import { runWithRequestContext } from './src/request-context.js';
import { createStaticAssetHandler } from './src/static-assets.js';
import { managedWhatsAppChallenge } from './src/whatsapp-verification.js';
import { registerBackgroundTask } from './src/background-task.js';
import {preparePasswordRecovery,finishPasswordRecovery,verifyPasswordRecovery,completePasswordRecovery,passwordRecoveryEmailConfigured} from './src/password-recovery.js';
import {sendPasswordRecoveryEmail} from './src/email.js';
import {preparePlatformAccessEmail,validatePlatformAccessEmail,sendPlatformAccessEmail,finishPlatformAccessEmail,prunePlatformAccessEmails} from './src/platform-access-delivery.js';
import {setWorkflowContextJobListener} from './src/workflow-context-queue.js';
import {processWorkflowContextJobs} from './src/workflow-context.js';
import { createConversationSendQueue } from './src/conversation-send-queue.js';
import { createAcceptedMessageWrites } from './src/accepted-message-writes.js';
import { createWhatsAppWebhookBatch } from './src/whatsapp-webhook-batch.js';

export const config = { maxDuration:120 };

const root = dirname(fileURLToPath(import.meta.url));
const publicDir = join(root, 'public');
const port = Number(process.env.PORT || 3210);
seed();
ensureAdminCredentials();
recalculateQualifications();
if(process.env.NODE_ENV==='production')logRecentAudioDeliveryFailures();

const rateBuckets = new Map();
const unsafeMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
let nextRateBucketCleanup = 0;

const intelligenceRead=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);
const intelligenceWrite=callback=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{const result=await callback();await persistDatabaseSnapshot(databasePath,db);return result;});
let receivingDiagnosticsAt=0,receivingDiagnosticsRunning=false;
function scheduleReceivingDiagnostics(){
 const until=Date.parse(process.env.ATENVA_WHATSAPP_RECEIVING_DIAGNOSTICS_UNTIL||'');
 if(process.env.NODE_ENV!=='production'||!Number.isFinite(until)||Date.now()>=until||receivingDiagnosticsRunning||Date.now()-receivingDiagnosticsAt<300_000)return;
 const execute=async()=>{
  try{
   const prepared=await intelligenceRead(()=>prepareWhatsAppReceivingDiagnostics({
    companies:all('SELECT id,name,status,trial_ends_at FROM company_profiles WHERE deleted_at IS NULL'),
    configFor:metaConfig,ownAppFor:clientMetaApp,ownerFor:companyForMetaIdentifiers,
    configPresentFor:companyId=>Boolean(get('SELECT 1 AS present FROM settings WHERE key=? OR (?=1 AND key=?) LIMIT 1',[`integration:meta-whatsapp:${companyId}`,companyId,'integration:meta-whatsapp'])),
    latestReceiptFor:(companyId,phoneNumberId)=>get('SELECT MAX(received_at) AS last_received_at FROM revenue_webhook_receipts WHERE company_id=? AND phone_number_id=?',[companyId,phoneNumberId]),
    publicUrl:process.env.PUBLIC_URL,allowedOrigins:['https://atenva.com.br','https://mais-tracao-atenva.vercel.app']
   }));
   const rows=await prepared.execute();
   await intelligenceRead(()=>prepared.validate());
   for(const row of rows)console.info('[whatsapp-receiving-diagnostics]',JSON.stringify(row));
  }catch(error){console.warn('[whatsapp-receiving-diagnostics]',JSON.stringify({code:/^WHATSAPP_DIAGNOSTIC_[A-Z_]+$/.test(String(error?.code||''))?error.code:'WHATSAPP_DIAGNOSTIC_UNAVAILABLE'}));}
  finally{receivingDiagnosticsRunning=false;}
 };
 // Internal support window only; no new route or public diagnostic response.
 // Provider requests run outside the SQLite read and never occupy its writer.
 try{if(registerBackgroundTask(execute)){receivingDiagnosticsAt=Date.now();receivingDiagnosticsRunning=true;}}catch{/* Diagnostics cannot interrupt the scheduled executor. */}
}
const backgroundRegistrar=task=>registerBackgroundTask(task);
const channelDispatcher=createIntelligenceDispatcher({
 process:({companyId,deadline,limit})=>processChannelIntelligence({read:intelligenceRead,write:intelligenceWrite,companyId,deadline,maxBatches:1,limit:Math.min(1,limit)}),
 hasPending:companyId=>intelligenceRead(()=>pendingChannelIntelligenceJobs({companyId,limit:1}).length>0),
 registerBackgroundTask:backgroundRegistrar,onError:error=>console.error('[channel-intelligence]',error.code||'CHANNEL_INTELLIGENCE_PROCESSING_FAILED')
});
const summaryDispatcher=createIntelligenceDispatcher({
 process:async({companyId,deadline,limit})=>{const result=await processPendingConversationSummaries({read:intelligenceRead,write:intelligenceWrite,companyId,deadline,maxBatches:1,limit:Math.min(1,limit)});return {...result,attempted:Math.max(result.processed,result.completed,result.busy)};},
 hasPending:companyId=>intelligenceRead(()=>pendingConversationSummaryJobs({companyId,limit:1}).length>0),
 registerBackgroundTask:backgroundRegistrar,onError:error=>console.error('[conversation-summary]',error.code||'SUMMARY_PROCESSING_FAILED')
});
function scheduleChannelIntelligence(companyId){if(process.env.NODE_ENV!=='test')return channelDispatcher.schedule(companyId);}
function scheduleConversationSummaries(companyId){if(process.env.NODE_ENV!=='test')return summaryDispatcher.schedule(companyId);}
setChannelIntelligenceJobListener(job=>scheduleChannelIntelligence(job.companyId));
setConversationSummaryJobListener(job=>scheduleConversationSummaries(job.companyId));

const conversationLearningRuns=new Map();
function scheduleConversationLearning(companyId,jobId){
 const key=`${companyId}:${jobId}`;if(conversationLearningRuns.has(key))return;
 const task=async()=>{
  conversationLearningRuns.set(key,true);
  const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);
  const write=callback=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{const result=callback();await persistDatabaseSnapshot(databasePath,db);return result;});
  try{const phoneNumberId=await read(()=>{const job=get('SELECT phone_number_id FROM conversation_learning_jobs WHERE company_id=? AND id=?',[companyId,jobId]);if(!job)throw Object.assign(Error('Análise não encontrada.'),{statusCode:404});return job.phone_number_id==='__legacy_instagram__'?null:job.phone_number_id||null;});await processConversationLearningJobs({read,write,companyId,jobId,phoneNumberId,deadline:Date.now()+70000,maxBatches:2});}
  catch(error){console.error('[conversation-learning]',error.code||'LEARNING_PROCESSING_FAILED');}
  finally{conversationLearningRuns.delete(key);}
 };
 if(!registerBackgroundTask(task)&&!process.env.VERCEL)void task();
}
const chatbotRuns=new Map();
async function runChatbotConversation(companyId,conversationId,control={}){
 const deadline=Date.now()+75000;
 const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);
 const write=callback=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{const value=callback();await persistDatabaseSnapshot(databasePath,db);return value;});
 const summary={processed:0,sent:0,failed:0};
 for(let turn=0;turn<12&&Date.now()+5000<deadline;turn++){
  control.rerun=false;
  const result=await processChatbotJobs({read,write,companyId,conversationId,deadline,maxSteps:20});
  for(const key of ['processed','sent','failed'])summary[key]+=Number(result[key])||0;
  for(const handoff of result.handoffs||[]){
   const queued=await write(()=>{
    queueInboundMessage(handoff.conversation_id,handoff.message_id);
    return Boolean(get("SELECT 1 FROM inbound_agent_jobs WHERE conversation_id=? AND message_id=? AND status='pending'",[handoff.conversation_id,handoff.message_id]));
   });
   if(queued&&Date.now()+45000<deadline)await processPendingInboundMessagesWithDatabase(handoff.company_id,handoff.message_id,deadline,write);
  }
  if(control.rerun)continue;
  const delay=Date.parse(result.next_due_at)-Date.now();
  if(Number.isFinite(delay)&&delay<=0&&result.processed>0)continue;
  if(!(delay>0&&delay<=30000&&Date.now()+delay+25000<deadline))break;
  await new Promise(resolve=>{
   const timer=setTimeout(finish,delay);
   function finish(){clearTimeout(timer);control.wake=null;resolve();}
   control.wake=finish;
   if(control.rerun)finish();
  });
 }
 return summary;
}
function startChatbotConversation(companyId,conversationId){
 const key=`${companyId}:${conversationId}`,existing=chatbotRuns.get(key);
 if(existing){existing.rerun=true;existing.wake?.();return existing.promise;}
 const control={rerun:false,wake:null,promise:null};
 control.promise=Promise.resolve().then(()=>runChatbotConversation(companyId,conversationId,control)).catch(error=>{console.error('[chatbot]',error.code||'CHATBOT_PROCESSING_FAILED');return {failed:1};}).finally(()=>{control.wake?.();if(chatbotRuns.get(key)===control)chatbotRuns.delete(key);});
 chatbotRuns.set(key,control);return control.promise;
}
function scheduleChatbotConversation(companyId,conversationId){
 if(process.env.NODE_ENV==='test')return;
 const task=()=>startChatbotConversation(companyId,conversationId);
 if(!registerBackgroundTask(task)&&!process.env.VERCEL)void task();
}
async function handleConversationSummaryRequest(request,response,url){
 try{
  if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
  if(!allowRate(`conversation-summary:${clientIp(request)}`,30,60000))return sendJson(response,429,{error:'Aguarde antes de atualizar outro resumo.'});
  let body;try{const raw=await readBody(request,{maxBytes:4096});body=raw.length?JSON.parse(raw.toString('utf8')):{};}catch(error){if(error.statusCode)throw error;return sendJson(response,400,{error:'JSON inválido.'});}
  if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>key!=='resume')||body.resume!==undefined&&typeof body.resume!=='boolean')return sendJson(response,400,{error:'Solicitação de resumo inválida.'});
  const conversationId=Number(url.pathname.match(/^\/api\/conversations\/(\d+)\/summary$/)[1]);let actor;
  if(!Number.isSafeInteger(conversationId)||conversationId<1)return sendJson(response,400,{error:'Conversa inválida.'});
  const authorize=()=>{
   const auth=authenticate(request);if(!auth)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});
   if(request.headers['x-csrf-token']!==auth.csrfToken)throw Object.assign(new Error('Atualize a sessão para continuar.'),{statusCode:403});
   const companyId=Number(auth.user.companyId),user=get('SELECT * FROM users WHERE id=? AND is_active=1',[auth.user.id]);
   const company=get("SELECT id FROM company_profiles WHERE id=? AND deleted_at IS NULL AND(status='active' OR(status='trial' AND(trial_ends_at IS NULL OR julianday(trial_ends_at)>julianday('now'))))",[companyId]);
   if(!user||!company||!privateCompanyAllowed(companyId,user)||!user.is_master&&!get('SELECT 1 FROM user_company_memberships WHERE company_id=? AND user_id=? AND is_active=1',[companyId,user.id]))throw Object.assign(new Error('Acesso indisponível nesta empresa.'),{statusCode:403});
   requirePermission(auth,'conversations.edit');
   const identity=`${user.id}:${companyId}:${auth.csrfToken}`;
   if(actor&&actor.identity!==identity)throw Object.assign(new Error('A sessão ou a empresa mudou durante a atualização.'),{statusCode:403});
   actor={identity,companyId};return auth;
  };
  const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);
  const write=callback=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{const value=await callback();await persistDatabaseSnapshot(databasePath,db);return value;});
  await read(authorize);
  const running=await read(()=>{authorize();const job=get("SELECT value FROM settings WHERE key=? AND json_valid(value) AND json_extract(value,'$.status')='processing' AND julianday(json_extract(value,'$.claimed_at'))>julianday('now','-90 seconds')",[`conversation-summary-job:v1:${actor.companyId}:${conversationId}`]);if(!job)return null;const current=conversationSummary(actor.companyId,conversationId);return {...current,summary_progress:{...current.summary_progress,status:'processing',complete:false}};});
  if(running)return sendJson(response,200,running);
  let result;
  try{result=await processConversationSummary({read,write,companyId:actor.companyId,conversationId,authorize,deadline:Date.now()+65000,maxBatches:2,force:body.resume!==true});}
  catch(error){if(error.code!=='SUMMARY_REFRESH_SUPERSEDED')throw error;result=await read(()=>{authorize();return conversationSummary(actor.companyId,conversationId);});}
  await read(authorize);
  return sendJson(response,200,result);
 }catch(error){
  if(!error.statusCode||error.statusCode>=500)console.error('[conversation-summary]',error.code||'SUMMARY_PROCESSING_FAILED');
  return sendJson(response,error.statusCode||503,{error:error.statusCode?error.message:'Não foi possível atualizar o resumo. Tente novamente.',...(error.code==='SUMMARY_EVIDENCE_CHANGED'?{code:error.code}:{})});
 }
}
async function handleConversationLearningRequest(request,response,url){
 try{
  if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
  if(!allowRate(`learning-process:${clientIp(request)}`,30,60000))return sendJson(response,429,{error:'Aguarde antes de retomar a análise.'});
  const raw=await readBody(request,{maxBytes:4096});let body;try{body=raw.length?JSON.parse(raw.toString()):{};}catch{return sendJson(response,400,{error:'JSON inválido.'});}
  const jobId=Number(url.pathname.match(/\/(\d+)\/process$/)[1]);let actor;
  const authorize=(companyId,requestedJobId,jobPhone)=>{
   const auth=authenticate(request);if(!auth)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});
   if(request.headers['x-csrf-token']!==auth.csrfToken)throw Object.assign(new Error('Atualize a sessão para continuar.'),{statusCode:403});
   requireAgentKnowledgeAccess(auth,url.pathname);
   const access=requireConversationLearningAccess(auth),phone=requestAgentChannel(access.companyId,url,body);
   if(actor&&(actor.userId!==access.userId||actor.companyId!==access.companyId||actor.csrfToken!==auth.csrfToken||actor.phoneNumberId!==phone)||companyId&&access.companyId!==companyId||requestedJobId&&requestedJobId!==jobId||jobPhone!==undefined&&jobPhone!==phone)throw Object.assign(new Error('A empresa, o número ou a sessão mudou durante a análise.'),{statusCode:403});
   conversationLearningJob(access.companyId,jobId,phone);actor={...access,csrfToken:auth.csrfToken,phoneNumberId:phone};return access;
  };
  const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);
  const write=callback=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{const result=callback();await persistDatabaseSnapshot(databasePath,db);return result;});
  await read(()=>authorize());
  const result=await processConversationLearningJobs({read,write,companyId:actor.companyId,jobId,phoneNumberId:actor.phoneNumberId,authorize,deadline:Date.now()+65000,maxBatches:1});
  await read(()=>authorize(actor.companyId,jobId,actor.phoneNumberId));return sendJson(response,200,result);
 }catch(error){console.error('[conversation-learning]',error.code||'LEARNING_PROCESSING_FAILED');return sendJson(response,error.statusCode||503,{error:error.statusCode?error.message:'Não foi possível continuar a análise. O progresso anterior foi preservado.',...(error.code==='AGENT_CHANNEL_REQUIRED'?{code:error.code}:{})});}
}

async function handlePadockQuoteReviewRequest(request,response){
 try{
  if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
  if(!allowRate(`padock-quote-review:${clientIp(request)}`,20,60000))return sendJson(response,429,{error:'Aguarde antes de revisar outro orçamento.'});
  const raw=await readBody(request,{maxBytes:128*1024});let body;try{body=raw.length?JSON.parse(raw.toString('utf8')):{};}catch{throw Object.assign(Error('JSON inválido.'),{statusCode:400});}
  let actor;
  const authorize=()=>{
   const auth=authenticate(request);if(!auth)throw Object.assign(Error('Inicie sessão para continuar.'),{statusCode:401});
   if(request.headers['x-csrf-token']!==auth.csrfToken)throw Object.assign(Error('Atualize a sessão para continuar.'),{statusCode:403});
   const companyId=padockCompany(auth),u=auth.user,identity=JSON.stringify([auth.sessionId,auth.csrfToken,u.id,u.email,companyId,u.companySlug,u.companyRole,u.role,u.isMaster,u.isGeneralAdmin,u.isOnboardingManager,u.isPlatformAdmin,u.isPlatformOwner,u.platformRole,u.permissions]);
   if(actor&&actor!==identity)throw Object.assign(Error('O acesso ao orçamento mudou durante a revisão.'),{statusCode:403});
   actor=identity;return auth;
  };
  const prepared=await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},()=>preparePadockQuoteReview({body,context:authorize()}));
  const result=await completePadockQuoteReview(prepared);
  await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},()=>{const auth=authorize();if(auth.user.companyId!==prepared.companyId||auth.user.id!==prepared.userId)throw Object.assign(Error('O acesso ao orçamento mudou durante a revisão.'),{statusCode:403});});
  return sendJson(response,200,result);
 }catch(error){
  if(!error.statusCode||error.statusCode>=500)console.error('[padock-quote-review]',error.code||'QUOTE_REVIEW_UNAVAILABLE');
  return sendJson(response,error.statusCode||503,{error:error.statusCode?error.message:'Não foi possível revisar o orçamento agora.'});
 }
}

async function handleSupportRequest(request,response,url){
 const uploading=request.method==='POST';let prepared,commitStarted=false,durable=false,actor;
 try{
  if(uploading&&!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
  if(!allowRate(`support:${clientIp(request)}`,uploading?20:120,60000))return sendJson(response,429,{error:'Aguarde antes de fazer outra solicitação ao suporte.'});
  const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);
  const authenticateCurrent=()=>{
   const auth=authenticate(request);if(!auth)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});
   if(uploading&&request.headers['x-csrf-token']!==auth.csrfToken)throw Object.assign(new Error('Atualize a sessão para continuar.'),{statusCode:403});
   const identity=`${auth.user.id}:${auth.user.companyId}:${auth.csrfToken}`;
   if(actor&&actor!==identity)throw Object.assign(new Error('A empresa ou sessão mudou durante o envio.'),{statusCode:403});actor=identity;return auth;
  };
  if(uploading){
   let body;try{body=JSON.parse((await readBody(request,{maxBytes:3000000})).toString('utf8'));}catch(error){if(error.statusCode)throw error;return sendJson(response,400,{error:'JSON inválido.'});}
   prepared=await read(()=>prepareSupportTicket(authenticateCurrent(),body));
   if(prepared.existing)return sendJson(response,200,prepared.existing);
   const receipts=await uploadSupportTicketMedia(prepared);
   const ticket=await withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{
    const auth=authenticateCurrent();commitStarted=true;const result=finishSupportTicket(auth,prepared,receipts);
    await persistDatabaseSnapshot(databasePath,db);durable=true;return result;
   });
   // A replay can upload its own attempt before another request wins the
   // durable receipt. Cleanup never touches the winning ticket's objects.
   await cleanupSupportTicketMedia(prepared).catch(()=>{});
   return sendJson(response,200,ticket);
  }
  const match=url.pathname.match(/^\/api\/(platform\/)?support\/tickets\/(\d+)\/attachments\/(\d+)$/);
  prepared=await read(()=>prepareSupportAttachment(authenticateCurrent(),match[2],match[3],{platform:Boolean(match[1])}));
  const attachment=await loadSupportAttachment(prepared);
  await read(()=>validateSupportAttachment(authenticateCurrent(),prepared));
  return sendJson(response,200,attachment);
 }catch(error){
  // After an attempted database commit, an uncertain acknowledgement may
  // still refer to durable objects. Never delete them on that error path.
  if(uploading&&prepared&&(!commitStarted||durable))await cleanupSupportTicketMedia(prepared).catch(()=>{});
  if(!error.statusCode||error.statusCode>=500)console.error('[support]',error.code||'SUPPORT_REQUEST_FAILED');
  return sendJson(response,error.statusCode||503,{error:error.statusCode?error.message:'Não foi possível concluir a solicitação ao suporte. Tente novamente.'});
 }
}

const workflowDispatcher=createIntelligenceDispatcher({
 process:({companyId,deadline,limit})=>processWorkflowContextJobs({companyId,withDatabase:intelligenceWrite,deadline,limit}),
 hasPending:companyId=>intelligenceRead(()=>Boolean(get("SELECT 1 FROM workflow_context_jobs WHERE company_id=? AND(status='pending' AND julianday(available_at)<=julianday('now') OR status='processing' AND julianday(claimed_at)<=julianday('now','-120 seconds')) LIMIT 1",[companyId]))),
 registerBackgroundTask:backgroundRegistrar,onError:error=>console.error('[workflow-context]',error.code||'WORKFLOW_CONTEXT_PROCESSING_FAILED')
});
setWorkflowContextJobListener(job=>{if(process.env.NODE_ENV!=='test')workflowDispatcher.schedule(job.company_id);});

function securityHeaders(contentType = '') {
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(), payment=()',
    // O Embedded Signup da Meta abre um popup e devolve os dados por postMessage.
    // `same-origin` isolava o popup e a CSP impedia o SDK oficial de carregar.
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' https://connect.facebook.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https: blob:; media-src 'self' data: blob: https:; connect-src 'self' https://graph.facebook.com https://www.facebook.com https://vercel.com/api/blob/ https://*.blob.vercel-storage.com; frame-src 'self' https://www.facebook.com https://web.facebook.com; font-src 'self' https://fonts.gstatic.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
  };
  if (process.env.NODE_ENV === 'production') headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  if (contentType) headers['Content-Type'] = contentType;
  return headers;
}

function clientIp(request) {
  if (process.env.TRUST_PROXY === 'true') return String(request.headers['x-forwarded-for'] || '').split(',')[0].trim() || request.socket.remoteAddress || '';
  return request.socket.remoteAddress || '';
}

function allowRate(key, limit, windowMs) {
  const timestamp = Date.now();
  if (timestamp >= nextRateBucketCleanup) {
    for (const [bucketKey, value] of rateBuckets) if (timestamp >= value.resetAt) rateBuckets.delete(bucketKey);
    nextRateBucketCleanup = timestamp + 60_000;
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || timestamp >= bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: timestamp + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= limit;
}

function sameOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.host; }
  catch { return false; }
}

function recordDatabaseTiming(response,name,duration){
 if(response.headersSent||typeof response.setHeader!=='function')return;
 const previous=response.getHeader?.('Server-Timing');
 response.setHeader('Server-Timing',`${previous?previous+', ':''}${name};dur=${Math.max(0,duration).toFixed(1)}`);
}

function sendJson(response, status, payload, additionalHeaders = {}, compression) {
  const encoded=encodeJsonResponse(payload,response.req?.headers?.['accept-encoding'],compression);
  response.writeHead(status, { ...securityHeaders('application/json; charset=utf-8'), 'Cache-Control': 'no-store',Vary:'Accept-Encoding',...(encoded.encoding?{'Content-Encoding':encoded.encoding}:{}), ...additionalHeaders });
  response.end(encoded.body);
}

const requestBodyReads=new WeakMap();
function requestBodyLimit(path,method){
  if(/^\/api\/gestao(?:\/|$)/.test(path))return 32768;
  if(/^\/api\/public\/attribution-revoke\/[A-Za-z0-9_-]{32}$/.test(path))return 2000;
  if(/^\/api\/public\/attribution-sessions\/[A-Za-z0-9_-]{32}$/.test(path)||method==='POST'&&/^\/api\/(?:pipeline-events|revenue)\/inbound\/\d+$/.test(path))return 16000;
  if(method==='POST'&&/^\/api\/conversations\/\d+\/(?:attachments|audio)$/.test(path))return MAX_CHAT_UPLOAD_REQUEST_BYTES;
  return 3_000_000;
}
function readBody(request,{maxBytes=3_000_000}={}) {
  const cached=requestBodyReads.get(request);
  if(cached)return cached.then(bytes=>{if(bytes.length>maxBytes)throw Object.assign(new Error('Corpo da requisição demasiado grande'),{statusCode:413});return bytes;});
  if(request.aborted||request.destroyed)return Promise.reject(Object.assign(new Error('Recebimento da requisição interrompido'),{statusCode:400,code:'REQUEST_ABORTED'}));
  const pending=new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0,settled=false;
    const finish=(error,bytes)=>{
      if(settled)return;settled=true;
      // IncomingMessage can emit error after aborted. Keep this single guarded
      // error listener until the request is collected instead of exposing an
      // unhandled disconnect after the body Promise has already rejected.
      for(const [event,handler]of [['data',onData],['end',onEnd],['aborted',onAbort],['close',onClose]])request.removeListener(event,handler);
      if(error)reject(error);else resolve(bytes);
    };
    const onData=chunk=>{
      size += chunk.length;
      if (size > maxBytes) {
        finish(Object.assign(new Error('Corpo da requisição demasiado grande'), { statusCode: 413 }));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    };
    const onEnd=()=>finish(null,Buffer.concat(chunks));
    const onError=error=>finish(error);
    const onAbort=()=>finish(Object.assign(new Error('Recebimento da requisição interrompido'),{statusCode:400,code:'REQUEST_ABORTED'}));
    const onClose=()=>{if(!request.readableEnded)onAbort();};
    request.on('data',onData);request.on('end',onEnd);request.on('error',onError);request.on('aborted',onAbort);request.on('close',onClose);
  });
  requestBodyReads.set(request,pending);
  return pending;
}

const serveStatic = createStaticAssetHandler(publicDir, securityHeaders);

async function handleRequest(request, response, deferWebhookResponse) {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  const ip = clientIp(request);
  try {
    if (!allowRate(`global:${ip}`, 240, 60_000)) return sendJson(response, 429, { error: 'Muitas solicitações. Aguarde um minuto.' }, { 'Retry-After': '60' });

    if (request.method === 'GET' && url.pathname === '/api/webhooks/whatsapp') {
      const query = Object.fromEntries(url.searchParams);
      const challenge = verifyChallenge(query);
      if (challenge === null) return sendJson(response, 403, { error: 'Token de verificação inválido' });
      response.writeHead(200, securityHeaders('text/plain; charset=utf-8'));
      return response.end(challenge);
    }
    if (request.method === 'GET' && url.pathname === '/api/webhooks/meta-leads') {
      const challenge=verifyMetaLeadChallenge(Object.fromEntries(url.searchParams));
      if(challenge===null)return sendJson(response,403,{error:'Token de verificação inválido'});
      response.writeHead(200,securityHeaders('text/plain; charset=utf-8'));
      return response.end(challenge);
    }

    const sdkMatch=url.pathname.match(/^\/api\/public\/(attribution-config|attribution-sessions|attribution-revoke)\/([A-Za-z0-9_-]{32})$/);
    if(sdkMatch){const origin=String(request.headers.origin||'');verifyTrackingOrigin(sdkMatch[2],origin);const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type','Access-Control-Max-Age':'600','Vary':'Origin','Cache-Control':'no-store'};if(request.method==='OPTIONS'){response.writeHead(204,cors);return response.end();}if(!allowRate(`revenue-sdk:${ip}`,60,60_000))return sendJson(response,429,{error:'Aguarde um minuto.'},cors);if(sdkMatch[1]==='attribution-config'&&request.method==='GET')return sendJson(response,200,publicTrackingConfig(sdkMatch[2],origin),cors);if(sdkMatch[1]==='attribution-revoke'&&request.method==='POST'){const input=JSON.parse((await readBody(request,{maxBytes:2000})).toString());const result=revokeAttributionSession(sdkMatch[2],input.token,origin);await persistDatabaseSnapshot(databasePath,db);return sendJson(response,200,result,cors);}if(sdkMatch[1]==='attribution-sessions'&&request.method==='POST'){let input;try{input=JSON.parse((await readBody(request,{maxBytes:16000})).toString());}catch{return sendJson(response,400,{error:'Dados da sessão inválidos.'},cors);}if(!input||typeof input!=='object'||Array.isArray(input)||!input.consent||typeof input.consent!=='object'||Array.isArray(input.consent))return sendJson(response,400,{error:'Dados da sessão inválidos.'},cors);const result=storeAttributionSession(sdkMatch[2],trackingParameters(input.parameters&&typeof input.parameters==='object'?input.parameters:{}),input.consent,{origin,requireConsent:true});await persistDatabaseSnapshot(databasePath,db);return sendJson(response,200,result,cors);}return sendJson(response,405,{error:'Método não permitido.'},cors);}
    const workflowIntegration=url.pathname.match(/^\/api\/pipeline-events\/inbound\/(\d+)$/);if(workflowIntegration&&request.method==='POST'){const raw=await readBody(request,{maxBytes:16000}),result=pipelineWorkflowIntegrationRequest(request,workflowIntegration[1],raw);await persistDatabaseSnapshot(databasePath,db);return sendJson(response,200,result);}
    const integrationMatch=url.pathname.match(/^\/api\/revenue\/inbound\/(\d+)$/);if(integrationMatch&&request.method==='POST'){const raw=await readBody(request,{maxBytes:16000}),result=revenueIntegrationRequest(request,integrationMatch[1],raw);await persistDatabaseSnapshot(databasePath,db);return sendJson(response,200,result);}
    const friendlyLink=url.pathname.match(/^\/r\/([a-z0-9-]{2,80})\/([a-z0-9-]{2,60})$/);if(friendlyLink&&request.method==='GET'){const token=trackingLinkForSlug(friendlyLink[1],friendlyLink[2]);if(!token)return sendJson(response,404,{error:'Link indisponível.'});let result=trackingDestination(token,Object.fromEntries(url.searchParams));try{await persistDatabaseSnapshot(databasePath,db);}catch(error){console.error('[lead-tracking] origem não persistida:',error.code||'STORAGE_FAILED');result=trackingDestination(token,Object.fromEntries(url.searchParams),{record:false});}response.writeHead(302,{Location:result.url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'});return response.end();}
    const trackingMatch=url.pathname.match(/^\/api\/public\/lead-tracking\/([A-Za-z0-9_-]{32})$/);
    if(request.method==='GET'&&trackingMatch){let target=trackingDestination(trackingMatch[1],Object.fromEntries(url.searchParams));try{await persistDatabaseSnapshot(databasePath,db);}catch(error){console.error('[lead-tracking] origem não persistida:',error.code||'STORAGE_FAILED');target=trackingDestination(trackingMatch[1],Object.fromEntries(url.searchParams),{record:false});}response.writeHead(302,{Location:target.url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'});return response.end();}
    if (url.pathname.startsWith('/api/')) {
      const rawBody = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) ? await readBody(request,{maxBytes:request.method==='POST'&&/^\/api\/conversations\/\d+\/(?:attachments|audio)$/.test(url.pathname)?MAX_CHAT_UPLOAD_REQUEST_BYTES:3_000_000}) : Buffer.alloc(0);
      if(url.pathname==='/api/webhooks/instagram'&&request.method==='POST'&&!verifyInstagramSignature(rawBody,request.headers['x-hub-signature-256']))return sendJson(response,401,{error:'Assinatura do Instagram inválida.'});
      const ownMetaPath=url.pathname.startsWith('/api/webhooks/meta-client/');
      if(ownMetaPath){const hook=clientMetaWebhook(url.pathname);if(!hook)return sendJson(response,404,{error:'Webhook não encontrado.'});if(request.method!=='POST')return sendJson(response,405,{error:'Método não permitido.'});if(!verifyClientMetaSignature(hook,rawBody,request.headers['x-hub-signature-256']))return sendJson(response,401,{error:'Assinatura do aplicativo inválida.'});request.clientMetaWebhook={companyId:hook.companyId,channel:hook.channel};}
      if (url.pathname === '/api/webhooks/whatsapp' && request.method === 'POST' && !verifySignature(rawBody, request.headers['x-hub-signature-256'])) {
        return sendJson(response, 401, { error: 'Assinatura do webhook inválida' });
      }
      if (url.pathname === '/api/webhooks/meta-leads' && request.method === 'POST' && !verifyMetaLeadSignature(rawBody,request.headers['x-hub-signature-256'])) {
        return sendJson(response,401,{error:'Assinatura do webhook de leads inválida'});
      }
      let body = {};
      if (rawBody.length) {
        try { body = JSON.parse(rawBody.toString('utf8')); }
        catch { throw Object.assign(new Error('JSON inválido'), { statusCode: 400 }); }
      }

      if(url.pathname==='/api/public/register'&&request.method==='POST'){
        if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
        if(!allowRate(`register:${ip}`,4,60*60_000))return sendJson(response,429,{error:'Muitas contas criadas. Aguarde uma hora.'},{'Retry-After':'3600'});
      }

      if (url.pathname === '/api/cron/google-ads' && request.method === 'GET') {
        const secret=String(process.env.CRON_SECRET||'');
        if(!secret||request.headers.authorization!==`Bearer ${secret}`)return sendJson(response,401,{error:'Executor não autorizado.'});
        const result=await syncConnectedGoogleAds();
        await persistDatabaseSnapshot(databasePath,db);
        return sendJson(response,200,result);
      }
      if (url.pathname === '/api/cron/scheduled-messages' && request.method === 'GET') {
        if(!await authorizeAutomationRequest(request))return sendJson(response,401,{error:'Executor não autorizado.'});
        const result=await processScheduledMessages();
        await persistDatabaseSnapshot(databasePath,db);
        return sendJson(response,200,result);
      }

      const publicCompanyMatch = url.pathname.match(/^\/api\/public\/companies\/([a-z0-9-]+)$/);
      if (publicCompanyMatch && request.method === 'GET') {
        const company = get(`SELECT name,slug,status,plan FROM company_profiles
          WHERE slug=? AND deleted_at IS NULL AND (status='active' OR (status='trial' AND (trial_ends_at IS NULL OR trial_ends_at>?)))`, [publicCompanyMatch[1],new Date().toISOString()]);
        if (!company) return sendJson(response, 404, { error: 'Ambiente do cliente não encontrado ou indisponível.' });
        return sendJson(response, 200, company);
      }

      if(request.method==='GET'&&url.pathname==='/api/public/forms/resolve'){try{return sendJson(response,200,resolveFormLink(request.headers['x-forwarded-host']||request.headers.host,url.searchParams.get('path')));}catch(error){if(error.statusCode===404)return sendJson(response,404,{error:error.message});throw error;}}
      const approvalMatch = url.pathname.match(/^\/api\/public\/content-approval\/([A-Za-z0-9_-]{43})$/);
      if (approvalMatch) {
        if (request.method === 'GET') return sendJson(response, 200, publicContentApproval(approvalMatch[1]));
        if (request.method !== 'POST') return sendJson(response, 405, { error: 'Método não permitido.' });
        if (!sameOrigin(request)) return sendJson(response, 403, { error: 'Origem da solicitação recusada.' });
        if (!allowRate(`content-review:${ip}`, 60, 60_000)) return sendJson(response, 429, { error: 'Aguarde um minuto para enviar mais decisões.' });
        const result = publicContentApproval(approvalMatch[1], body ?? null);
        await persistDatabaseSnapshot(databasePath, db);
        return sendJson(response, 200, result);
      }

      const publicFormMatch=url.pathname.match(/^\/api\/public\/forms\/([a-f0-9-]{36})$/);
      if(publicFormMatch){
        if(request.method==='GET')return sendJson(response,200,publicForm(publicFormMatch[1]));
        if(request.method!=='POST')return sendJson(response,405,{error:'Método não permitido.'});
        if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
        if(!allowRate(`form-submit:${ip}`,15,60_000))return sendJson(response,429,{error:'Muitos envios. Aguarde um minuto.'},{'Retry-After':'60'});
        const result=submitForm(publicFormMatch[1],body);
        await persistDatabaseSnapshot(databasePath,db);
        return sendJson(response,200,result);
      }

      const auth = authenticate(request);
      if (url.pathname === '/api/integrations/google/callback' && request.method === 'GET') {
        if (!auth) { response.writeHead(302, { Location: '/?integration=google&status=login-required' }); return response.end(); }
        try { const result=await completeGoogleAuthorization({ code: url.searchParams.get('code'), state: url.searchParams.get('state'), user: auth.user }); await persistDatabaseSnapshot(databasePath, db); const sync=result.initial_sync||{}; response.writeHead(302, { Location: `/${encodeURIComponent(auth.user.companySlug||'')}?integration=${result.kind==='google_ads'?'google-ads':'google'}&status=connected&synced=${sync.synced?'1':'0'}&items=${Number(sync.events||0)}${sync.warning?`&message=${encodeURIComponent(sync.warning)}`:''}` }); return response.end(); }
        catch (error) { response.writeHead(302, { Location: `/?integration=google&status=error&message=${encodeURIComponent(error.message)}` }); return response.end(); }
      }
      if (url.pathname === '/api/integrations/meta/callback' && request.method === 'GET') {
        if (!auth) { response.writeHead(302, { Location: '/?integration=meta&status=login-required' }); return response.end(); }
        try { const result=await completeMetaAuthorization({ code:url.searchParams.get('code'), state:url.searchParams.get('state'), user:auth.user }); await persistDatabaseSnapshot(databasePath,db); const sync=result.initial_sync||{}; response.writeHead(302,{Location:`/${encodeURIComponent(auth.user.companySlug||'')}?integration=${result.kind==='instagram'?'instagram':'meta'}&status=${result.authorized?'authorized':'connected'}&synced=${sync.synced?'1':'0'}&items=${Number(sync.accounts||0)}${sync.warning?`&message=${encodeURIComponent(sync.warning)}`:''}`}); return response.end(); }
        catch(error){response.writeHead(302,{Location:`/?integration=meta&status=error&message=${encodeURIComponent(error.message)}`});return response.end();}
      }
      if (url.pathname === '/api/auth/me' && request.method === 'GET') {
        if (!auth) return sendJson(response, 401, { error: 'Sessão não autenticada' });
        const identity = { user: auth.user, csrfToken: auth.csrfToken };
        if (request.headers['x-atenva-workspace'] === 'management' && url.searchParams.get('include') === 'management-workspace') {
          identity.workspace = managementWorkspaceApi('GET', '/api/gestao', null, auth);
        }
        const renewedCookie = refreshCookie(request);
        return sendJson(response, 200, identity, renewedCookie ? { 'Set-Cookie': renewedCookie } : {});
      }
      if (url.pathname === '/api/health' && request.method === 'GET') {
        const companyId=auth?.user?.companyId||1;
        const delivery=whatsappDeliveryStatus(companyId);
        const official=delivery.configured;
        const officialReady=metaOauthStatus().configured;
        const officialState=official?'connected':'awaiting_connection';
        return sendJson(response, 200, {
          status: 'ok',
          demo: process.env.NODE_ENV !== 'production',
          authenticated: Boolean(auth),
          whatsapp: official,
          whatsappDelivery: delivery,
          whatsappProvider: delivery.provider || (officialReady ? 'meta_cloud_api' : null),
          whatsappReachable: officialReady,
          whatsappConnected: official,
          whatsappState: officialReady ? officialState : 'not_configured',
          whatsappLifecycle: officialReady ? officialState : 'not_configured',
          audioReady:voiceAudioReady(),
          ai: agentModelStatus().configured,
          aiModel: agentModelStatus().model,
          time: new Date().toISOString()
        });
      }

      const isWebhook = Boolean(request.clientMetaWebhook) || url.pathname === '/api/webhooks/whatsapp' || url.pathname === '/api/webhooks/instagram' || url.pathname === '/api/webhooks/meta-leads' || /^\/api\/webhooks\/google-ads\/\d+$/.test(url.pathname);
      const isPublicInvitation = /^\/api\/invitations\/[A-Za-z0-9_-]+(?:\/accept)?$/.test(url.pathname);
      const isPublicRegistration=url.pathname==='/api/public/register';
      if (!isWebhook && !isPublicInvitation && !isPublicRegistration && !auth) return sendJson(response, 401, { error: 'Inicie sessão para continuar.' });
      if (!isWebhook && !isPublicInvitation && !isPublicRegistration && unsafeMethods.has(request.method)) {
        if (!sameOrigin(request)) return sendJson(response, 403, { error: 'Origem da solicitação recusada.' });
        if (request.headers['x-csrf-token'] !== auth.csrfToken) return sendJson(response, 403, { error: 'Proteção de sessão inválida. Atualize a página.' });
      }
      if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
        logout(auth, ip);
        await persistDatabaseSnapshot(databasePath, db);
        return sendJson(response, 200, { loggedOut: true }, { 'Set-Cookie': clearCookie(), 'Clear-Site-Data': '"cache"' });
      }

      const payload = isManagementApi(url.pathname)
        ? managementWorkspaceApi(request.method, url.pathname, body, auth)
        : await routeApi(request, response, url, body, auth);
      if (deferWebhookResponse) { deferWebhookResponse(payload); return; }
      if (unsafeMethods.has(request.method)) await persistDatabaseSnapshot(databasePath, db);
      if(request.method==='POST'&&url.pathname==='/api/knowledge/conversation-learning'&&payload?.id&&process.env.NODE_ENV!=='test')scheduleConversationLearning(auth.user.companyId,payload.id);
      const chatbotStart=request.method==='POST'&&url.pathname.match(/^\/api\/conversations\/(\d+)\/chatbot$/);
      if(chatbotStart&&payload?.run)scheduleChatbotConversation(auth.user.companyId,Number(chatbotStart[1]));
      if(request.method==='PUT'&&url.pathname==='/api/company/intelligence'){if(payload?.channel_attribution?.enabled)scheduleChannelIntelligence(auth.user.companyId);if(payload?.conversation_summary?.enabled)scheduleConversationSummaries(auth.user.companyId);}
      return sendJson(response, 200, payload, {}, {allowBrotli:url.pathname==='/api/inbox/bootstrap'});
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') return sendJson(response, 405, { error: 'Método não permitido' });
    const managementPage = /^\/(?:gestao|gest%c3%a3o|atenva-gestao)(?:\/[a-z0-9-]+)?\/?$/i.test(url.pathname);
    serveStatic(request, response, managementPage ? '/gestao/index.html' : url.pathname);
  } catch (error) {
    if (error.code === managementAccessError.code) return sendJson(response, 403, managementAccessError);
    if (isManagementApi(url.pathname) && error.statusCode >= 400 && error.statusCode < 500) {
      return sendJson(response, error.statusCode, { error: error.message });
    }
    // A permanent provider rejection updates only this number's connection
    // health. Save that state before returning the validation error so another
    // worker does not keep reporting the expired credential as connected.
    if (request.method === 'POST' && url.pathname === '/api/meta/test' &&
        error.code === 'WHATSAPP_REAUTHORIZATION_REQUIRED' && error.integrationStatusUpdated === true) {
      try { await persistDatabaseSnapshot(databasePath, db); }
      catch (storageError) {
        console.error('[whatsapp] connection health not persisted:', storageError.code || 'PERSISTENCE_UNAVAILABLE');
        return sendJson(response,503,{error:'Não foi possível atualizar o estado da conexão. Tente novamente.',retryable:true});
      }
    }
    console.error(error);
    sendJson(response, error.statusCode || 500, { error: error.message || 'Erro interno',
      ...(error.code === 'WHATSAPP_REAUTHORIZATION_REQUIRED' ? {code:error.code,requires_reauthorization:true} : {}),
      ...(['PLATFORM_STAFF_EXISTS','LEARNING_MODEL_UNAVAILABLE','AGENT_CHANNEL_REQUIRED'].includes(error.code)?{code:error.code}:{}) });
  }
}

async function handleKnowledgeFileRequest(request,response,url){
 try{
  if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
  if(!allowRate(`knowledge-file:${clientIp(request)}`,20,60000))return sendJson(response,429,{error:'Aguarde um momento antes de importar outro arquivo.'},{'Retry-After':'60'});
  const identity=auth=>JSON.stringify([auth.sessionId,auth.csrfToken,auth.user.id,auth.user.companyId,auth.user.role,auth.user.companyRole,auth.user.permissions]);
  let body,actor;
  const authorize=()=>{
   const auth=authenticate(request);if(!auth)throw Object.assign(Error('Inicie sessão para continuar.'),{statusCode:401});
   requireAgentKnowledgeAccess(auth,'knowledge');
   if(request.headers['x-csrf-token']!==auth.csrfToken)throw Object.assign(Error('Atualize a sessão para continuar.'),{statusCode:403});
   if(body){const phone=requestAgentChannel(auth.user.companyId,url,body);if(actor&&(actor.identity!==identity(auth)||actor.phone!==phone))throw Object.assign(Error('A empresa, o número ou a sessão mudou durante a importação.'),{statusCode:403});actor={identity:identity(auth),phone};}
   return auth;
  };
  await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},authorize);
  const raw=await readBody(request,{maxBytes:3_000_000});try{body=JSON.parse(raw.toString('utf8'));}catch{throw Object.assign(Error('Arquivo inválido. Escolha-o novamente.'),{statusCode:400});}
  await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},authorize);
  // CPU/file work runs without holding the CRM database lease. The result is
  // only a preview; saving is the separate number-scoped Knowledge CRUD route.
  const result=await extractKnowledgeFile(prepareKnowledgeFile(body));
  await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},authorize);
  return sendJson(response,200,{...result,phone_number_id:actor.phone});
 }catch(error){if(!error.statusCode||error.statusCode>=500)console.error('[knowledge-file]',error.code||'IMPORT_FAILED');return sendJson(response,error.statusCode||502,{error:error.statusCode?error.message:'Não foi possível importar o arquivo. Tente novamente.',...(error.code==='AGENT_CHANNEL_REQUIRED'?{code:error.code}:{})});}
}

async function handleAgentTranscriptionRequest(request,response,url){
 try{
  if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
  if(!allowRate(`agent-transcription:${clientIp(request)}`,16,60000))return sendJson(response,429,{error:'Aguarde um momento antes de transcrever outro áudio.'},{'Retry-After':'60'});
  const raw=await readBody(request,{maxBytes:MAX_AGENT_AUDIO_REQUEST_BYTES});let body;try{body=JSON.parse(raw.toString('utf8'));}catch{throw Object.assign(Error('Áudio inválido.'),{statusCode:400});}
  const identity=auth=>JSON.stringify([auth.sessionId,auth.csrfToken,auth.user.id,auth.user.companyId,auth.user.role,auth.user.companyRole,auth.user.permissions]);
  let actor;
  const authorize=()=>{
   const auth=authenticate(request);if(!auth)throw Object.assign(Error('Inicie sessão para continuar.'),{statusCode:401});
   if(request.headers['x-csrf-token']!==auth.csrfToken)throw Object.assign(Error('Atualize a sessão para continuar.'),{statusCode:403});
   requireAgentKnowledgeAccess(auth,url.pathname);
   const phone=requestAgentChannel(auth.user.companyId,url,body);
   if(actor&&(actor.identity!==identity(auth)||actor.phone!==phone))throw Object.assign(Error('A empresa, o número ou a sessão mudou durante a transcrição.'),{statusCode:403});
   if(body.session_id&&!get(`SELECT s.id FROM agent_command_sessions s WHERE s.id=? AND s.company_id=? AND ${agentChannelRowSql(auth.user.companyId,phone,'s')}`,[Number(body.session_id),auth.user.companyId]))throw Object.assign(Error('Conversa do agente não encontrada neste número.'),{statusCode:404});
   actor={identity:identity(auth),phone};return auth;
  };
  const prepared=await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},()=>{authorize();return prepareAgentTranscription(body);});
  const text=agentTranscriptResult(await prepared.transcribe());
  await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},authorize);
  return sendJson(response,200,{text,phone_number_id:actor.phone});
 }catch(error){if(!error.statusCode||error.statusCode>=500)console.error('[agent-transcription]',error.code||'TRANSCRIPTION_FAILED');return sendJson(response,error.statusCode||502,{error:error.statusCode?error.message:'Não foi possível transcrever o áudio. Tente novamente ou escreva sua mensagem.',...(error.code==='AGENT_CHANNEL_REQUIRED'?{code:error.code}:{})});}
}

// O modelo pode levar vários segundos para responder. Mantemos o banco
// sincronizado somente durante a leitura e a gravação, liberando a fila do
// CRM e a reserva distribuída enquanto aguardamos a resposta externa.
async function handleAgentModelRequest(request, response, url) {
  const commandMatch = url.pathname.match(/^\/api\/agent\/command\/sessions\/(\d+)\/messages$/);
  const isCommand = Boolean(commandMatch);
  const authority=auth=>JSON.stringify([auth.sessionId,auth.csrfToken,auth.user.id,auth.user.companyId,auth.user.role,auth.user.companyRole,auth.user.isMaster,auth.user.isGeneralAdmin,auth.user.isPlatformAdmin,auth.user.isPlatformOwner,auth.user.permissions]);
  try {
    if (!allowRate(`global:${clientIp(request)}`, 240, 60_000)) return sendJson(response, 429, { error:'Muitas solicitações. Aguarde um minuto.' }, { 'Retry-After':'60' });
    const rawBody = await readBody(request);
    let body;
    try { body = rawBody.length ? JSON.parse(rawBody.toString('utf8')) : {}; }
    catch { throw Object.assign(new Error('JSON inválido'), { statusCode:400 }); }

    let prepared = await withSynchronizedDatabase({ write:true, reload:reloadDatabaseFromSnapshot }, async () => {
      const auth = authenticate(request);
      if (!auth) throw Object.assign(new Error('Inicie sessão para continuar.'), { statusCode:401 });
      if (!sameOrigin(request)) throw Object.assign(new Error('Origem da solicitação recusada.'), { statusCode:403 });
      if (request.headers['x-csrf-token'] !== auth.csrfToken) throw Object.assign(new Error('Proteção de sessão inválida. Atualize a página.'), { statusCode:403 });
      requireAgentKnowledgeAccess(auth,url.pathname);
      if(!Number.isSafeInteger(Number(auth.user.companyId))||Number(auth.user.companyId)<1)throw Object.assign(Error('Selecione uma empresa para usar o agente.'),{statusCode:403});
      const state = isCommand
        ? beginAgentCommandMessage({sessionId:commandMatch[1],content:body.content,phoneNumberId:requestAgentChannel(auth.user.companyId,url,body),clientRequestId:body.client_request_id,context:auth})
        : prepareAgentPreview({companyId:auth.user.companyId,question:body.question,phoneNumberId:requestAgentChannel(auth.user.companyId,url,body)});
      await persistDatabaseSnapshot(databasePath,db);
      return { state, userId:auth.user.id, companyId:auth.user.companyId,authority:authority(auth) };
    });

    // Somente dados já copiados para a requisição: nenhuma leitura SQLite
    // durante a chamada de rede, mesmo que outra requisição recarregue o DB.
    if(isCommand&&prepared.state.completed)return sendJson(response,200,prepared.state.completed);
    for(let attempt=0;attempt<2;attempt++){
    const generated = isCommand
      ? await completeAgentCommand(prepared.state.prepared)
      : await completeAgentPreview(prepared.state);
    try{
    const result = await withSynchronizedDatabase({ write:isCommand, reload:reloadDatabaseFromSnapshot }, async () => {
      const auth = authenticate(request);
      if (!auth || authority(auth)!==prepared.authority) {
        throw Object.assign(new Error('Sessão alterada durante a solicitação.'), { statusCode:403 });
      }
      requireAgentKnowledgeAccess(auth,url.pathname);
      if(!isCommand){if(agentBehaviorVersion(prepared.companyId,prepared.state.phoneNumberId)!==prepared.state.behaviorVersion)throw Object.assign(Error('As instruções do agente mudaram. A resposta anterior foi descartada.'),{statusCode:409,code:'AGENT_CONFIGURATION_CHANGED'});return generated;}
      const value = finishAgentCommandMessage({ task:prepared.state, plan:generated, context:auth });
      await persistDatabaseSnapshot(databasePath,db);
      return value;
    });
    return sendJson(response, 200, result);
    }catch(error){
      if(error.code!=='AGENT_CONFIGURATION_CHANGED'||attempt!==0)throw error;
      prepared=await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},()=>{
        const auth=authenticate(request);if(!auth||authority(auth)!==prepared.authority)throw Object.assign(Error('Sessão alterada durante a solicitação.'),{statusCode:403});
        requireAgentKnowledgeAccess(auth,url.pathname);
        return {...prepared,state:isCommand?refreshAgentCommandMessage({task:prepared.state,context:auth}):prepareAgentPreview({companyId:auth.user.companyId,question:body.question,phoneNumberId:requestAgentChannel(auth.user.companyId,url,body)})};
      });
    }
    }
  } catch (error) {
    console.error('[agent] falha ao processar solicitação:',error);
    if (!response.headersSent) {
      const restricted = error.code === 'SNAPSHOT_QUOTA';
      const busy = error.code === 'SNAPSHOT_BUSY';
      return sendJson(response,restricted||busy?503:error.statusCode||500,{error:restricted?'O serviço de dados atingiu o limite configurado.':'Não foi possível concluir a solicitação do agente: '+(error.message||'Erro interno.'),code:restricted?'DATA_SERVICE_RESTRICTED':busy?'SERVICE_UNAVAILABLE':error.code==='AGENT_CHANNEL_REQUIRED'?error.code:undefined,retryable:busy});
    }
  }
}

const queueConversationSend=createConversationSendQueue({withSynchronizedDatabase,reloadDatabaseFromSnapshot,authenticateConversationSend,read:withChatDatabaseRead});
const withConversationSend=(request,conversationId,prepare,callback,onTiming)=>queueConversationSend(request,conversationId,auth=>{
 const input=prepare(auth);return {...input,chatbotActive:conversationHasChatbot(auth.user.companyId,conversationId)};
},async(input,auth,helpers)=>{
 if(input.chatbotActive)await withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{
  const current=authenticateConversationSend(request,auth);
  input=prepare(current);
  if(conversationHasChatbot(current.user.companyId,conversationId)){
   cancelConversationChatbot(current.user.companyId,conversationId,'human_message');
   await persistDatabaseSnapshot(databasePath,db);
  }
 });
 return callback(input,auth,helpers);
},onTiming);
function keepConversationSendAlive(operation){
 registerBackgroundTask(()=>operation);
 return operation;
}
function authenticateConversationSend(request,expected=null){
 const auth=authenticate(request);if(!auth)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});
 if(request.headers['x-csrf-token']!==auth.csrfToken)throw Object.assign(new Error('Proteção de sessão inválida. Atualize a página.'),{statusCode:403});
 if(expected&&(auth.user.id!==expected.user.id||auth.user.companyId!==expected.user.companyId||auth.csrfToken!==expected.csrfToken))throw Object.assign(new Error('Sessão alterada antes do envio.'),{statusCode:403});
 return auth;
}

const recordAcceptedText=createAcceptedMessageWrites({
 withWrite:(callback,timing)=>keepConversationSendAlive(withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot,onTiming:timing},callback)),
 finish:finishConversationTextDelivery,
 persist:()=>persistDatabaseSnapshot(databasePath,db)
});

async function handleConversationTextRequest(request,response,url){
 let streaming=false;
 const started=performance.now(),phases={};
 const finish=(status,payload)=>streaming
  ? response.end(JSON.stringify({type:'result',status,payload})+'\n')
  : sendJson(response,status,payload);
 try{
  if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
  if(!allowRate(`global:${clientIp(request)}`,240,60_000))return sendJson(response,429,{error:'Aguarde um momento antes de enviar outra mensagem.'});
  const raw=await readBody(request);let body;try{body=JSON.parse(raw.toString('utf8'));}catch{return sendJson(response,400,{error:'Mensagem inválida.'});}
  const id=Number(url.pathname.match(/^\/api\/conversations\/(\d+)\/messages$/)[1]);
  const timing=(name,duration)=>{phases[name]=Math.round((phases[name]||0)+duration);recordDatabaseTiming(response,name,duration);};
  await withConversationSend(request,id,auth=>prepareConversationTextDelivery(auth.user.companyId,auth.user,id,body),async(input,auth,{completeTicket,handOffToNextSender,writeHistory})=>{
   const providerStart=performance.now();
   phases.before_provider=Math.round(providerStart-started);
   const sent=await input.send().finally(()=>timing('message_provider',performance.now()-providerStart));
   const isWhatsApp=!sent.simulated&&sent.provider!=='instagram';
   if(isWhatsApp&&request.headers.accept==='application/x-ndjson'){
    response.writeHead(200,{...securityHeaders('application/x-ndjson; charset=utf-8'),'Cache-Control':'no-store','Vary':'Accept'});
    streaming=true;
    response.write('{"type":"provider_accepted"}\n');
   }
   if(isWhatsApp)await handOffToNextSender();
   const payload=await writeHistory(()=>recordAcceptedText(input,sent,timing));
   completeTicket();
   return finish(200,payload);
  },timing);
 }catch(error){
  console.error('[text-send]',JSON.stringify({code:error.code||'TEXT_SEND_ERROR',status:error.statusCode||503}));
  if(!response.writableEnded&&(streaming||!response.headersSent))return finish(error.statusCode||503,streaming
   ? {error:'O WhatsApp aceitou a mensagem, mas o Atenva não confirmou a gravação no histórico.',code:'TEXT_HISTORY_UNCONFIRMED'}
   : {error:error.message||'Não foi possível confirmar o envio. Confira o histórico antes de reenviar.',code:error.code||'TEXT_SEND_ERROR'});
 }finally{
  const total=Math.round(performance.now()-started);
  if(total>=1500)console.info('[text-send-timing]',JSON.stringify({total_ms:total,...phases}));
 }
}

async function handleConversationAttachmentRequest(request,response,url){
 let streaming=false;
 const finish=(status,payload)=>streaming?response.end(JSON.stringify({type:'result',status,payload})+'\n'):sendJson(response,status,payload);
 try{
  if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
  if(!allowRate(`global:${clientIp(request)}`,240,60_000))return sendJson(response,429,{error:'Aguarde um momento antes de enviar outro arquivo.'});
  const raw=await readBody(request,{maxBytes:MAX_CHAT_UPLOAD_REQUEST_BYTES});let body;
  try{body=JSON.parse(raw.toString('utf8'));}catch{return sendJson(response,400,{error:'JSON inválido.'});}
  const id=Number(url.pathname.match(/^\/api\/conversations\/(\d+)\/attachments$/)[1]);
  const timing=(name,duration)=>recordDatabaseTiming(response,name,duration);
  await withConversationSend(request,id,auth=>prepareConversationAttachmentDelivery(auth.user.companyId,auth.user,id,body),async(input,auth,{completeTicket,handOffToNextSender,writeHistory})=>{
   const providerStart=performance.now();
   const sent=await input.send().finally(()=>timing('message_provider',performance.now()-providerStart));
   if(!sent.simulated){
    if(request.headers.accept==='application/x-ndjson'){
     response.writeHead(200,{...securityHeaders('application/x-ndjson; charset=utf-8'),'Cache-Control':'no-store','Vary':'Accept'});streaming=true;
     response.write('{"type":"provider_accepted"}\n');
    }
    await handOffToNextSender();
   }
   return writeHistory(()=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot,onTiming:timing},async()=>{
    const payload=finishConversationAttachmentDelivery(input,sent),persistStart=performance.now();
    await persistDatabaseSnapshot(databasePath,db).finally(()=>timing('message_commit',performance.now()-persistStart));
    completeTicket();
    return finish(200,payload);
   }));
  },timing);
 }catch(error){
  console.error('[attachment-send]',JSON.stringify({code:error.code||'ATTACHMENT_SEND_ERROR',status:error.statusCode||503}));
  if(!response.writableEnded&&(streaming||!response.headersSent))return finish(error.statusCode||503,streaming?{error:'O WhatsApp aceitou o arquivo, mas o histórico não foi confirmado.',code:'ATTACHMENT_HISTORY_UNCONFIRMED'}:{error:error.message||'Não foi possível confirmar o envio do arquivo. Confira o histórico antes de reenviar.',code:error.code||'ATTACHMENT_SEND_ERROR'});
 }
}

async function handleConversationAudioRequest(request,response,url){
 try{
  if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
  if(!allowRate(`global:${clientIp(request)}`,240,60_000))return sendJson(response,429,{error:'Aguarde um momento antes de enviar outro áudio.'});
  const raw=await readBody(request,{maxBytes:MAX_CHAT_UPLOAD_REQUEST_BYTES});let body;try{body=JSON.parse(raw.toString('utf8'));}catch{return sendJson(response,400,{error:'Arquivo de áudio inválido.'});}
  const conversationId=Number(url.pathname.match(/^\/api\/conversations\/(\d+)\/audio$/)[1]);
  await withConversationSend(request,conversationId,auth=>prepareConversationAudioInput(auth.user.companyId,auth.user.id,conversationId,body),async(input,auth,{completeTicket,writeHistory})=>{
   const write=callback=>writeHistory(()=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{
    const result=await callback();await persistDatabaseSnapshot(databasePath,db);
    // Final acceptance is durable; lease cleanup continues before this queued
    // operation resolves, without adding its network latency to the HTTP ACK.
    if(result?.message&&result.delivery_pending===false){completeTicket();sendJson(response,200,result);}
    return result;
   }));
   const authorize=()=>authenticateConversationSend(request,auth);
   const result=await deliverConversationAudio(input,{write,authorize});
   if(!response.headersSent){if(result.delivery_pending===false)completeTicket();return sendJson(response,200,result);}
  });
 }catch(error){
  console.error('[audio-send]',JSON.stringify({code:error.code||'AUDIO_SEND_ERROR',status:error.statusCode||503}));
  if(!response.headersSent)return sendJson(response,error.statusCode||503,{error:error.message||'Não foi possível enviar o áudio. Confira o histórico antes de reenviar.',code:error.code||'AUDIO_SEND_ERROR'});
 }
}

async function handleConversationMediaRequest(request,response,url){
 try{
  if(url.searchParams.get('binary')==='1')return await handleBinaryConversationMedia(request,response,url);
  if(!allowRate(`media:${clientIp(request)}`,180,60_000))return sendJson(response,429,{error:'Aguarde um momento para carregar mais arquivos.'});
  const ids=url.pathname.match(/^\/api\/conversations\/(\d+)\/messages\/(\d+)\/media$/);
  const prepared=await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},()=>{const auth=authenticate(request);if(!auth)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});return {auth,download:prepareConversationMedia(auth.user.companyId,ids[1],ids[2],{playback:url.searchParams.get('playback')==='1'})};});
  // Download without holding the database queue or writing media into snapshots.
  const payload=await prepared.download();
  await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},()=>{const auth=authenticate(request);if(!auth||auth.user.id!==prepared.auth.user.id||auth.user.companyId!==prepared.auth.user.companyId)throw Object.assign(new Error('Sessão alterada.'),{statusCode:403});prepareConversationMedia(auth.user.companyId,ids[1],ids[2],{playback:url.searchParams.get('playback')==='1'});});
  return sendJson(response,200,payload);
 }catch(error){if(!response.headersSent)return sendJson(response,error.statusCode||503,{error:error.message||'Não foi possível carregar o arquivo.'});}
}

async function handleBinaryConversationMedia(request,response,url){
 const timing=(name,duration)=>recordDatabaseTiming(response,name,duration);
 const range=validateMediaRange(String(request.headers.range||''));
 if(request.headers['sec-fetch-site']==='cross-site')throw mediaError('Origem da mídia recusada.',403);
 const slug=url.searchParams.get('company')||'';
 if(!/^[a-z0-9-]{1,120}$/.test(slug))throw mediaError('Empresa da mídia inválida.',400);
 if(request.headers['x-atenva-company']&&request.headers['x-atenva-company']!==slug)throw mediaError('Empresa da mídia divergente.',403);
 // Native image/video requests cannot set custom headers. The same membership
 // check used by every API request validates this explicit, non-secret slug.
 const scopedRequest={headers:{...request.headers,'x-atenva-company':slug}};
 const ids=url.pathname.match(/^\/api\/conversations\/(\d+)\/messages\/(\d+)\/media$/);
 const prepared=await withChatDatabaseRead(()=>{
  const auth=authenticate(scopedRequest);if(!auth)throw mediaError('Inicie sessão para continuar.',401);
  if(!allowRate(`media-binary:${auth.user.id}:${auth.user.companyId}:${clientIp(request)}`,360,60_000))throw mediaError('Aguarde um momento para carregar mais arquivos.',429);
  const playback=url.searchParams.get('playback')==='1';
  const media=prepareConversationMediaStream(auth.user.companyId,ids[1],ids[2],{playback});
  const cacheable=['image','sticker'].includes(media.type);
  const cached=cacheable&&(request.headers['if-none-match']!==media.etag||range)?conversationMediaCache.get(media.etag):null;
  return {auth,media,cacheable,cached,playback};
 },timing);
 const headers={...securityHeaders(),'Cache-Control':'private, max-age=0, must-revalidate',Vary:'Cookie',ETag:prepared.media.etag};
 if(request.headers['if-none-match']===prepared.media.etag&&!range){response.writeHead(304,headers);response.end();return;}
 const abort=new AbortController();const disconnect=()=>abort.abort();response.once?.('close',disconnect);
 let upstream;
 try{
  upstream=prepared.cached||await prepared.media.open({range,signal:abort.signal});
  if(!prepared.cached)await withChatDatabaseRead(()=>{
   const auth=authenticate(scopedRequest);
   if(!auth||auth.user.id!==prepared.auth.user.id||auth.user.companyId!==prepared.auth.user.companyId)throw mediaError('Sessão alterada.',403);
   const current=prepareConversationMediaStream(auth.user.companyId,ids[1],ids[2],{playback:prepared.playback});
   if(current.etag!==prepared.media.etag)throw mediaError('A mídia foi alterada. Tente novamente.',409);
  },timing);
  await pipeMediaResponse(upstream,response,{...prepared.media,range,head:request.method==='HEAD',headers,...(prepared.cacheable&&!prepared.cached?{cacheMaxBytes:conversationMediaCache.maxEntryBytes,onComplete:file=>conversationMediaCache.put(prepared.media.etag,file)}:{})});
 }catch(error){if(!response.headersSent)await upstream?.body?.cancel().catch(()=>{});throw error;}
 finally{abort.abort();response.removeListener?.('close',disconnect);}
}

async function handlePlatformAccessEmailRequest(request,response,url){
 if(!allowRate(`platform-access-email:${clientIp(request)}`,30,60000))return sendJson(response,429,{error:'Aguarde antes de reenviar outro acesso.'},{'Retry-After':'60'});
 let body;
 try{body=JSON.parse((await readBody(request,{maxBytes:4096})).toString('utf8'));}catch(error){return sendJson(response,error.statusCode||400,{error:'Informe os dados do acesso.'});}
 const actor=()=>{const auth=authenticate(request);if(!auth)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});if(!sameOrigin(request)||request.headers['x-csrf-token']!==auth.csrfToken)throw Object.assign(new Error('Proteção de sessão inválida. Atualize a página.'),{statusCode:403});return auth;};
 const write=callback=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot,leaseWaitMs:45000},async()=>{const result=callback();await persistDatabaseSnapshot(databasePath,db);return result;});
 const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);
 let prepared;
 try{
  prepared=await write(()=>preparePlatformAccessEmail(actor(),Number(url.pathname.split('/')[4]),body,{idempotencyKey:request.headers['idempotency-key']}));
  if(prepared.done)return sendJson(response,200,prepared.result);
  try{await read(()=>validatePlatformAccessEmail(actor(),prepared));}catch(error){await write(()=>finishPlatformAccessEmail(prepared,{sent:false,reason:'access_changed'}));throw error;}
  // The provider runs outside the database writer. Persist its result even when
  // delivery is unconfirmed so a retry uses the same provider idempotency key.
  const delivery=await sendPlatformAccessEmail(prepared);
  const result=await write(()=>finishPlatformAccessEmail(prepared,delivery));
  return sendJson(response,result.email_sent?200:502,result.email_sent?result:{...result,error:result.message||'Não foi possível confirmar o envio do e-mail. Tente novamente.'});
 }catch(error){const status=error.statusCode||503;return sendJson(response,status,{error:error.statusCode?error.message:'Não foi possível reenviar o acesso agora. Tente novamente.',code:error.code||'ACCESS_EMAIL_UNAVAILABLE'});}
}

async function handleConversationTranscriptionRequest(request,response,url){
 try{
  if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
  if(!allowRate(`transcription:${clientIp(request)}`,12,60_000))return sendJson(response,429,{error:'Aguarde um momento para transcrever mais áudios.'});
  const ids=url.pathname.match(/^\/api\/conversations\/(\d+)\/messages\/(\d+)\/transcription$/);
  const prepared=await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},()=>{
    const auth=authenticate(request);if(!auth)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});
    if(request.headers['x-csrf-token']!==auth.csrfToken)throw Object.assign(new Error('Proteção de sessão inválida.'),{statusCode:403});
    return {auth,transcribe:prepareConversationTranscription(auth.user.companyId,ids[1],ids[2])};
  });
  const result=await prepared.transcribe();
  const payload=await withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{
    const auth=authenticate(request);if(!auth||auth.user.id!==prepared.auth.user.id||auth.user.companyId!==prepared.auth.user.companyId)throw Object.assign(new Error('Sessão alterada.'),{statusCode:403});
    const value=saveConversationTranscription(auth.user.companyId,ids[1],ids[2],result.transcript);
    await persistDatabaseSnapshot(databasePath,db);return value;
  });
  return sendJson(response,200,payload);
 }catch(error){if(!response.headersSent)return sendJson(response,error.statusCode||503,{error:error.message||'Não foi possível transcrever o áudio.'});}
}

const googleReadPaths=new Set(['/api/notifications/agenda','/api/integrations/google/view','/api/integrations/google/events','/api/integrations/google/editor','/api/integrations/google/calendars','/api/email/inbox']);
async function handleMetaReadRequest(request,response,url){
 try{
  const authorization=auth=>JSON.stringify([auth?.sessionId,auth?.csrfToken,auth?.user?.id,auth?.user?.companyId,auth?.user?.role,auth?.user?.companyRole,Boolean(auth?.user?.isMaster),Boolean(auth?.user?.isGeneralAdmin),Object.entries(auth?.user?.permissions||{}).sort(([a],[b])=>a.localeCompare(b))]);
  if(!allowRate(`global:${clientIp(request)}`,240,60000))return sendJson(response,429,{error:'Muitas solicitações. Aguarde um minuto.'},{'Retry-After':'60'});
  const prepared=await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot,onTiming:(name,duration)=>recordDatabaseTiming(response,name,duration)},()=>{
   const auth=authenticate(request);if(!auth)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});
   return {auth,read:prepareMetaRead(auth.user.companyId,url,auth.user)};
  });
  const payload=await prepared.read.execute();
  await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},()=>{const auth=authenticate(request);if(!auth||authorization(auth)!==authorization(prepared.auth))throw Object.assign(new Error('Sessão alterada.'),{statusCode:403});validateMetaRead(prepared.read);});
  return sendJson(response,200,payload);
 }catch(error){if(!response.headersSent)return sendJson(response,error.statusCode||502,{error:error.name==='TimeoutError'?'A Meta demorou para responder. Tente novamente.':error.message||'Não foi possível consultar a Meta.'});}
}

async function handleGoogleReadRequest(request,response,url) {
  try {
    if(!allowRate(`global:${clientIp(request)}`,240,60_000))return sendJson(response,429,{error:'Muitas solicitações. Aguarde um minuto.'},{'Retry-After':'60'});
    const prepared=await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},()=>{
      const auth=authenticate(request);
      if(!auth)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});
      return {auth,state:prepareGoogleRead(auth.user.companyId),...(url.pathname==='/api/notifications/agenda'?{agendaTasks:agendaTasks(auth.user.companyId)}:{})};
    });
    let payload,failure;
    try { payload=await executeGoogleRead(prepared.state,()=>url.pathname==='/api/notifications/agenda'?agendaNotices(prepared.auth.user.companyId,{tasks:prepared.agendaTasks}):routeApi(request,response,url,{},prepared.auth)); }
    catch(error){failure=error;}
    await withSynchronizedDatabase({write:prepared.state.dirty,reload:reloadDatabaseFromSnapshot},async()=>{
      const auth=authenticate(request);
      if(!auth||auth.user.id!==prepared.auth.user.id||auth.user.companyId!==prepared.auth.user.companyId)throw Object.assign(new Error('Sessão alterada durante a solicitação.'),{statusCode:403});
      if(finishGoogleRead(prepared.state))await persistDatabaseSnapshot(databasePath,db);
    });
    if(failure)throw failure;
    return sendJson(response,200,payload);
  }catch(error){
    if(!response.headersSent)return sendJson(response,error.statusCode||503,{error:error.message||'Não foi possível consultar o Google.'});
  }
}

const receiveWhatsAppWebhook=createWhatsAppWebhookBatch({
 // Allow one bounded re-admission when the shared snapshot writer is busy.
 maxWaitMs:45_000,
 // Keep admission within each batch's original deadline. Short retries avoid
 // sleeping through brief free leases while background workers keep writing.
 withWrite:(callback,{leaseWaitMs}={})=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot,leaseWaitMs,leaseRetryMaxMs:500},callback),
 stage:async(process,index)=>{
  const savepoint=`incoming_whatsapp_${index}`;
  db.exec(`SAVEPOINT ${savepoint}`);
  try{
   const result=await process();
   if(!result)db.exec(`ROLLBACK TO ${savepoint}`);
   return result;
  }catch(error){
   db.exec(`ROLLBACK TO ${savepoint}`);
   throw error;
  }finally{
   db.exec(`RELEASE ${savepoint}`);
  }
 },
 persist:()=>persistDatabaseSnapshot(databasePath,db)
});

function sendLoginResult(response,result){
  if(result?.managementDenied)return sendJson(response,403,managementAccessError);
  if(!result||result.locked||result.tenantDenied){
    const status=result?.locked?423:result?.tenantDenied?403:401;
    const error=result?.locked?'Conta temporariamente bloqueada. Aguarde 15 minutos.':result?.tenantDenied?'Este acesso não pertence a esta empresa.':'E-mail ou senha incorretos.';
    return sendJson(response,status,{error});
  }
  return sendJson(response,200,{user:result.user,csrfToken:result.csrfToken},{'Set-Cookie':result.cookie});
}

async function handleLogin(request,response){
  const ip=clientIp(request);
  if(!allowRate(`global:${ip}`,240,60_000))return sendJson(response,429,{error:'Muitas solicitações. Aguarde um minuto.'},{'Retry-After':'60'});
  if(!allowRate(`login:${ip}`,8,15*60_000))return sendJson(response,429,{error:'Muitas tentativas. Tente novamente em 15 minutos.'},{'Retry-After':'900'});
  try{
    let body;
    try{body=JSON.parse((await readBody(request,{maxBytes:requestBodyLimit('/api/auth/login','POST')})).toString('utf8'));}
    catch(error){return sendJson(response,error.statusCode||400,{error:error.statusCode===413?error.message:'JSON inválido'});}
    if(!body||typeof body!=='object'||Array.isArray(body))return sendJson(response,400,{error:'Informe os dados de acesso.'});
    const input={email:body.email,password:body.password,companySlug:body.company_slug,ip,userAgent:request.headers['user-agent'],management:request.headers['x-atenva-workspace']==='management'};
    const timings=(name,duration)=>recordDatabaseTiming(response,name,duration);
    for(let attempt=0;attempt<2;attempt++){
      const prepared=await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot,onTiming:timings},()=>{
        if(String(body.password||'').startsWith('ATV-')&&verifyPasswordRecovery({email:body.email,temporaryPassword:body.password,companySlug:body.company_slug}))return {passwordResetRequired:true};
        return prepareLogin(input);
      });
      if(prepared.passwordResetRequired)return sendJson(response,200,{passwordResetRequired:true});
      if(!prepared.writeRequired)return sendLoginResult(response,prepared.result);
      const result=await withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot,onTiming:timings},async()=>{
        promoteConfiguredMasters();
        const value=finishLogin(prepared);
        // Failure counters and successful sessions both need confirmed storage.
        // No cookie or terminal response is sent until persistence completes.
        await persistDatabaseSnapshot(databasePath,db);
        if(!value?.loginStateChanged)sendLoginResult(response,value);
        return value;
      });
      if(!result?.loginStateChanged)return;
    }
    return sendJson(response,503,{error:'O acesso foi atualizado durante a solicitação. Tente novamente.',code:'SERVICE_UNAVAILABLE',retryable:true});
  }catch(error){
    console.error('[login] solicitação não concluída:',error.code||'LOGIN_UNAVAILABLE');
    if(!response.headersSent){
      const restricted=error.code==='SNAPSHOT_QUOTA';
      return sendJson(response,503,{error:restricted?'O Atenva está temporariamente indisponível por um limite no serviço de dados. A administração precisa regularizar o serviço. Sua sessão foi mantida.':'Dados temporariamente indisponíveis. Tente novamente.',code:restricted?'DATA_SERVICE_RESTRICTED':'SERVICE_UNAVAILABLE',retryable:!restricted});
    }
  }
}

const requestHandler = (request, response) => runWithRequestContext(request, async () => {
  const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
  if (!url.pathname.startsWith('/api/')) return handleRequest(request, response);
  if (isUnknownWebhookPath(url.pathname)) {
    return sendJson(response,404,{error:'Webhook não encontrado.'});
  }
  if(isAgentKnowledgePath(url.pathname)){
    try{
      await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},()=>{
        const auth=authenticate(request);
        if(!auth)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});
        requireAgentKnowledgeAccess(auth,url.pathname);
      });
    }catch(error){
      return sendJson(response,error.statusCode||503,{error:error.statusCode?error.message:'Dados temporariamente indisponíveis. Tente novamente.'});
    }
  }
  if(request.method==='POST'&&url.pathname==='/api/auth/login')return handleLogin(request,response);
  if(request.method==='POST'&&['/api/auth/forgot-password','/api/auth/reset-password'].includes(url.pathname)){
    if(!sameOrigin(request))return sendJson(response,403,{error:'Origem da solicitação recusada.'});
    const forgot=url.pathname==='/api/auth/forgot-password',ip=clientIp(request);
    if(!allowRate(`password-${forgot?'request':'complete'}:${ip}`,forgot?5:8,15*60_000))return sendJson(response,429,{error:'Muitas tentativas. Aguarde 15 minutos para tentar novamente.'},{'Retry-After':'900'});
    let body;
    try{body=JSON.parse((await readBody(request,{maxBytes:4096})).toString('utf8'));}
    catch(error){return sendJson(response,error.statusCode||400,{error:error.statusCode===413?'Requisição muito grande.':'Informe os dados da recuperação.'});}
    if(!body||typeof body!=='object'||Array.isArray(body)||typeof body.email!=='string'||body.email.trim().length>254||!/^\S+@\S+\.\S+$/.test(body.email.trim())||body.company_slug!==undefined&&(typeof body.company_slug!=='string'||body.company_slug.length>100))return sendJson(response,400,{error:'Informe um e-mail válido para recuperar o acesso.'});
    const withDatabase=callback=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{
      const result=callback();await persistDatabaseSnapshot(databasePath,db);return result;
    });
    try{
      if(!forgot){
        if(typeof body.temporary_password!=='string'||body.temporary_password.length>256||typeof body.password!=='string')return sendJson(response,400,{error:'Dados de recuperação inválidos. Solicite uma nova senha temporária.'});
        const result=await withDatabase(()=>completePasswordRecovery({email:body.email,temporaryPassword:body.temporary_password,password:body.password,companySlug:body.company_slug}));
        return sendJson(response,200,result,{'Set-Cookie':clearCookie()});
      }
      // Availability is independent of the submitted address. Never report that
      // an inactive or unknown login exists, and never rotate its current secret.
      if(!passwordRecoveryEmailConfigured())return sendJson(response,503,{error:'A recuperação por e-mail está temporariamente indisponível. Tente novamente mais tarde.'});
      const prepared=await withDatabase(()=>preparePasswordRecovery({email:body.email,companySlug:body.company_slug}));
      if(prepared){
        let delivery;
        try{delivery=await sendPasswordRecoveryEmail(prepared);}
        catch{delivery={sent:false,reason:'email_delivery_failed'};}
        const accepted=await withDatabase(()=>finishPasswordRecovery(prepared,delivery));
        if(!delivery.sent||!accepted)console.error('[password-recovery] envio não confirmado:',delivery.sent?'RECOVERY_CHANGED':'RECOVERY_EMAIL_FAILED');
      }
      return sendJson(response,200,{accepted:true,message:'Se houver um acesso ativo para este e-mail, você receberá uma senha temporária.'});
    }catch(error){
      const invalid=error.statusCode===400||error.statusCode===401;
      if(!invalid)console.error('[password-recovery] solicitação não concluída:',error.code||'RECOVERY_UNAVAILABLE');
      return sendJson(response,invalid?400:503,{error:invalid?error.message:'Não foi possível concluir a recuperação agora. Tente novamente mais tarde.'});
    }
  }
  if (request.method==='POST' && url.pathname==='/api/content-media/upload') {
    try {
      if (!sameOrigin(request)) return sendJson(response,403,{error:'Origem da solicitação recusada.'});
      if (!allowRate(`content-media-upload:${clientIp(request)}`,210,60_000)) return sendJson(response,429,{error:'Aguarde antes de enviar mais arquivos.'});
      const raw = await readBody(request,{maxBytes:4096});
      let body;
      try { body = JSON.parse(raw.toString('utf8')); }
      catch { return sendJson(response,400,{error:'JSON inválido.'}); }
      await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},()=>{
        const auth = authenticate(request);
        if (auth && request.headers['x-csrf-token']!==auth.csrfToken) throw Object.assign(new Error('Atualize a sessão.'),{statusCode:403});
        authorizeContentUpload(auth?.user,body);
      });
      return sendJson(response,200,await issueContentUpload(body));
    } catch (error) {
      return sendJson(response,error.statusCode || 502,{error:error.statusCode?error.message:'Não foi possível autorizar o envio da mídia.'});
    }
  }
  if (request.method==='GET' && url.pathname.startsWith('/api/content-media/')) {
    const asset = url.pathname.slice('/api/content-media/'.length);
    if (!verifyContentPreview(asset,url.searchParams.get('expires'),url.searchParams.get('key'))) return sendJson(response,404,{error:'Mídia indisponível.'});
    try {
      const location = await signedContentMedia(asset);
      response.writeHead(302,{...securityHeaders(),Location:location,'Cache-Control':'private, no-store'});
      return response.end();
    } catch { return sendJson(response,502,{error:'Mídia temporariamente indisponível.'}); }
  }
  if(request.method==='POST'&&/^\/api\/conversations\/\d+\/summary$/.test(url.pathname))return handleConversationSummaryRequest(request,response,url);
  if(request.method==='POST'&&/^\/api\/conversations\/\d+\/messages$/.test(url.pathname))return keepConversationSendAlive(handleConversationTextRequest(request,response,url));
  if(request.method==='POST'&&/^\/api\/conversations\/\d+\/attachments$/.test(url.pathname))return keepConversationSendAlive(handleConversationAttachmentRequest(request,response,url));
  if(request.method==='POST'&&/^\/api\/conversations\/\d+\/audio$/.test(url.pathname))return keepConversationSendAlive(handleConversationAudioRequest(request,response,url));
  if(request.method==='POST'&&/^\/api\/platform\/users\/\d+\/resend-access$/.test(url.pathname))return handlePlatformAccessEmailRequest(request,response,url);
  if(request.method==='POST'&&/^\/api\/conversations\/\d+\/messages\/\d+\/transcription$/.test(url.pathname))return handleConversationTranscriptionRequest(request,response,url);
  if(['GET','HEAD'].includes(request.method)&&/^\/api\/conversations\/\d+\/messages\/\d+\/media$/.test(url.pathname))return handleConversationMediaRequest(request,response,url);
  if(request.method==='GET'&&metaReadPaths.has(url.pathname))return handleMetaReadRequest(request,response,url);
  if(request.method==='GET'&&(googleReadPaths.has(url.pathname)||/^\/api\/email\/messages\/[A-Za-z0-9_-]+$/.test(url.pathname)))return handleGoogleReadRequest(request,response,url);
  if(request.method==='POST'&&url.pathname==='/api/knowledge/extract')return handleKnowledgeFileRequest(request,response,url);
  if(request.method==='POST'&&url.pathname==='/api/agent/transcriptions')return handleAgentTranscriptionRequest(request,response,url);
  if(request.method==='POST'&&url.pathname==='/api/padock/quotes/review')return handlePadockQuoteReviewRequest(request,response);
  if (request.method === 'POST' && (url.pathname === '/api/agent/preview' || /^\/api\/agent\/command\/sessions\/\d+\/messages$/.test(url.pathname))) {
    return handleAgentModelRequest(request,response,url);
  }
  if(request.method==='POST'&&/^\/api\/knowledge\/conversation-learning\/\d+\/process$/.test(url.pathname))return handleConversationLearningRequest(request,response,url);
  if(request.method==='POST'&&url.pathname==='/api/support/tickets'||request.method==='GET'&&/^\/api\/(?:platform\/)?support\/tickets\/\d+\/attachments\/\d+$/.test(url.pathname))return handleSupportRequest(request,response,url);
  if(request.method==='GET'&&url.pathname==='/api/cron/google-ads'){
    const secret=String(process.env.CRON_SECRET||'');
    if(!secret||request.headers.authorization!==`Bearer ${secret}`)return sendJson(response,401,{error:'Executor não autorizado.'});
    try{
      const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);
      const write=callback=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{const changed=callback();if(changed)await persistDatabaseSnapshot(databasePath,db);return changed;});
      return sendJson(response,200,await syncConnectedGoogleAds({read,write,deadline:Date.now()+90_000}));
    }catch(error){console.error('[google-ads] falha na sincronização:',error.code||'GOOGLE_ADS_SYNC_FAILED');return sendJson(response,error.statusCode||503,{error:'Não foi possível sincronizar o Google Ads.',retryable:true});}
  }
  // Receber o WhatsApp e confirmar o webhook exige apenas uma transação curta.
  // A janela de mensagens, Groq e o envio externo acontecem sem ocupar o lock
  // do snapshot. Se a execução for interrompida, o cron retoma jobs pendentes.
  const inboundWebhook=request.method==='POST' &&
    (url.pathname==='/api/webhooks/whatsapp' || /^\/api\/webhooks\/meta-client\/[A-Za-z0-9_-]{32}\/whatsapp$/.test(url.pathname));
  if(inboundWebhook){
    try{await readBody(request,{maxBytes:requestBodyLimit(url.pathname,request.method)});}catch(error){return sendJson(response,error.statusCode||400,{error:error.message||'Requisição interrompida.'});}
    request.deferInboundAgent=true;
    request.deferredInboundJobs=[];
    try{
      await receiveWhatsAppWebhook(async()=>{
        let accepted;
        await handleRequest(request,response,payload=>{accepted={payload};});
        return accepted;
      },result=>sendJson(response,200,result.payload));
      if(!response.headersSent || response.statusCode>=400)return;
      const jobs=[...new Map(request.deferredInboundJobs.map(job=>[job.conversationId,job])).values()];
      if(!jobs.length)return;
      // Cada novo webhook renova a janela persistida. O processamento externo
      // ocorre sem segurar a reserva de escrita do Supabase.
      const backgroundTask=async()=>{
        const withDatabase=callback=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{
          const value=await callback();
          await persistDatabaseSnapshot(databasePath,db);
          return value;
        });
        const bots=jobs.filter(job=>job.chatbot).map(job=>startChatbotConversation(job.companyId,job.conversationId));
        const agentTask=async()=>{
          const agentJobs=jobs.filter(job=>!job.chatbot);
          const remaining=agentJobs.length?inboundBackgroundDelay(agentJobs):0;
          if(remaining)await new Promise(resolve=>setTimeout(resolve,remaining));
          for(const job of agentJobs){
            try{await processPendingInboundMessagesWithDatabase(job.companyId,job.messageId,Date.now()+55_000,withDatabase);}
            catch(error){console.error('[agent] falha ao executar trabalho recebido; job permanece recuperável:',error);}
          }
        };
        await Promise.allSettled([...bots,agentTask()]);
      };
      // Em produção a Vercel mantém a função ativa via waitUntil; localmente
      // aguardamos a conclusão para que os testes e logs sejam determinísticos.
      if(!registerBackgroundTask(backgroundTask))await backgroundTask();
    }catch(error){
      console.error('[webhook] falha no processamento:',error);
      if(!response.headersSent)return sendJson(response,503,{error:'Não foi possível receber a mensagem. Tente novamente.',retryable:true});
    }
    return;
  }
  if(request.method==='GET'&&url.pathname==='/api/cron/scheduled-messages'){
    if(!await authorizeAutomationRequest(request))return sendJson(response,401,{error:'Executor não autorizado.'});
    if(url.searchParams.get('check')==='1')return sendJson(response,200,{authenticated:true});
    scheduleReceivingDiagnostics();
    const withDatabase=callback=>withSynchronizedDatabase({write:true,reload:reloadDatabaseFromSnapshot},async()=>{
      const result=await callback();
      await persistDatabaseSnapshot(databasePath,db);
      return result;
    });
    try{
      // Scheduled follow-ups run first; share one budget with pending AI work.
      const deadline=Date.now()+100_000;
      const workflow=await withDatabase(()=>({events:flushWorkflowEvents({limit:200}),sla:checkWorkflowSlas(),intelligence_evidence:flushIntelligenceEvidence({limit:200}),qualification:flushQualificationAdvancement({limit:100}),intelligence_seed:seedPendingChannelIntelligence({limit:100}),summary_seed:seedPendingConversationSummaries({limit:100}),access_email_receipts_pruned:prunePlatformAccessEmails({limit:100})}));
      const result=await processScheduledMessages(null,{inboundResult:{processed:0,failed:0,results:[]},withDatabase,recordHealth:false});
      result.workflow=workflow;
      if(Date.now()+25000<deadline){
        const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);
        result.chatbots=await processChatbotJobs({read,write:withDatabase,deadline:Math.min(deadline-5000,Date.now()+30000),maxSteps:10});
        for(const handoff of result.chatbots.handoffs||[])await withDatabase(()=>queueInboundMessage(handoff.conversation_id,handoff.message_id));
        result.processed+=result.chatbots.processed;result.failed+=result.chatbots.failed;
      }
      if(Date.now()+28000<deadline){
        const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback),intelligenceDeadline=Math.min(deadline-5000,Date.now()+35000);
        const workers=[['context',()=>processWorkflowContextJobs({withDatabase,deadline:intelligenceDeadline,limit:2})],['channel_intelligence',()=>processChannelIntelligence({read,write:withDatabase,deadline:intelligenceDeadline,maxBatches:1,limit:2})],['conversation_summaries',()=>processPendingConversationSummaries({read,write:withDatabase,deadline:intelligenceDeadline,maxBatches:1,limit:2})]];
        const outcomes=await Promise.allSettled(workers.map(([,execute])=>execute()));
        for(let index=0;index<outcomes.length;index++){const outcome=outcomes[index],name=workers[index][0];if(outcome.status==='fulfilled'){result[name]=outcome.value;result.processed+=outcome.value.processed||0;result.failed+=outcome.value.failed||0;}else{console.error('[intelligence]',name,'PROCESSING_FAILED');result[name]={error:true};}}
      }
      if(Date.now()+65_000<deadline){
        try {
          const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);
          result.content=await processApprovedContent({read,write:withDatabase,deadline:Math.min(deadline-25_000,Date.now()+65_000)});
        } catch(error) {
          console.error('[cron] falha na publicação de conteúdo:',error.code||'CONTENT_PUBLISH_FAILED');
          result.content={error:true};
        }
      }
      if(Date.now()+25_000<deadline){const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);try{result.revenue=await processRevenueExports({read,write:withDatabase,deadline:Math.min(deadline-5000,Date.now()+35000)});if(Date.now()+15000<deadline)result.revenue.enrichment=await enrichRevenueAds({read,write:withDatabase,deadline:deadline-5000});await withDatabase(()=>{const day=new Date().toISOString().slice(0,10);if(get('SELECT value FROM settings WHERE key=?',['revenue-retention-last-run'])?.value!==day){pruneRevenueData();pruneWorkflowData();run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',['revenue-retention-last-run',day]);}});}catch(error){console.error('[revenue] falha no executor:',error.code||'REVENUE_PROCESSING_FAILED');result.revenue={error:true};}}
      if(Date.now()+25_000<deadline){const inbound=await processPendingInboundMessagesWithDatabase(null,null,deadline,withDatabase);result.processed+=inbound.processed;result.failed+=inbound.failed;result.inbound=inbound;}
      if(Date.now()+32000<deadline){const read=callback=>withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},callback);try{result.learning=await processConversationLearningJobs({read,write:withDatabase,deadline:Math.min(deadline-2000,Date.now()+35000),maxBatches:1});}catch(error){console.error('[conversation-learning]',error.code||'LEARNING_PROCESSING_FAILED');result.learning={error:true};}}
      const summary=JSON.stringify({processed:result.processed,failed:result.failed});
      const healthNeedsWrite=()=>{
        const previous=get('SELECT last_run_at,result FROM automation_health WHERE id=1');
        return previous?.result!==summary||!(Date.now()-Date.parse(previous.last_run_at)<5*60_000);
      };
      // An unchanged heartbeat does not need a distributed write every minute.
      if(await withSynchronizedDatabase({reload:reloadDatabaseFromSnapshot},healthNeedsWrite)){
        await withDatabase(()=>{
          if(healthNeedsWrite())run('INSERT INTO automation_health(id,last_run_at,result) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET last_run_at=excluded.last_run_at,result=excluded.result',[now(),summary]);
        });
      }
      return sendJson(response,200,result);
    }catch(error){
      if(error.code==='SNAPSHOT_BUSY')return sendJson(response,200,{processed:0,sent:0,failed:0,skipped:'database_busy'});
      console.error('[cron] falha ao processar agendamentos:',error);
      return sendJson(response,503,{error:'Não foi possível processar os agendamentos.',retryable:true});
    }
  }
  if(request.method==='GET'&&url.pathname.startsWith('/api/webhooks/meta-client/')){const params=Object.fromEntries(url.searchParams);let challenge=statelessClientMetaChallenge(url.pathname,params);if(challenge===null){const hook=clientMetaWebhook(url.pathname);challenge=hook?clientMetaChallenge(hook,params):null;}if(challenge===null)return sendJson(response,403,{error:'Verificação inválida.'});response.writeHead(200,securityHeaders('text/plain; charset=utf-8'));return response.end(challenge);}
  if(request.method==='GET'&&url.pathname==='/api/webhooks/instagram'){const challenge=instagramChallenge(Object.fromEntries(url.searchParams));if(challenge===null)return sendJson(response,403,{error:'Token de verificação inválido.'});response.writeHead(200,securityHeaders('text/plain; charset=utf-8'));return response.end(challenge);}
  if(request.method==='GET'&&url.pathname==='/api/webhooks/whatsapp'){
    // Meta validates the callback while the connection holds the database lease.
    // This signed challenge must not wait behind that pending write.
    const challenge=managedWhatsAppChallenge(Object.fromEntries(url.searchParams));
    if(challenge!==null){response.writeHead(200,securityHeaders('text/plain; charset=utf-8'));return response.end(challenge);}
  }
  const inboxWorkspace=(url.pathname==='/api/inbox/bootstrap'||url.pathname==='/api/inbox/updates')&&canReadSnapshotDuringUpload();
  if(request.method==='GET'&&(inboxWorkspace||/^\/api\/conversations\/\d+$/.test(url.pathname))){
    if(!allowRate(`global:${clientIp(request)}`,240,60000))return sendJson(response,429,{error:'Muitas solicitações. Aguarde um minuto.'},{'Retry-After':'60'});
    try {
      const payload=await withChatDatabaseRead(()=>{
        const auth=authenticate(request);
        if(!auth)throw Object.assign(new Error('Inicie sessão para continuar.'),{statusCode:401});
        return inboxWorkspace?readInboxWorkspace(url,auth):readConversationPage(url,auth);
      },(name,duration)=>recordDatabaseTiming(response,name,duration));
      return sendJson(response,200,payload,{}, {allowBrotli:url.pathname==='/api/inbox/bootstrap'});
    } catch(error) {
      return sendJson(response,error.statusCode||503,{error:error.statusCode?error.message:'Não foi possível carregar a conversa.'});
    }
  }
  const writesDatabase = /^\/r\/[a-z0-9-]+\/[a-z0-9-]+$/.test(url.pathname) || /^\/api\/public\/lead-tracking\/[A-Za-z0-9_-]{32}$/.test(url.pathname) || (unsafeMethods.has(request.method) && url.pathname !== '/api/scheduled-messages/process')
    || url.pathname === '/api/cron/google-ads'
    || url.pathname === '/api/cron/scheduled-messages'
    || url.pathname === '/api/integrations/google/callback'
    || url.pathname === '/api/integrations/meta/callback';
  const managesAccess=unsafeMethods.has(request.method)&&/^\/api\/(?:users(?:\/\d+)?|platform\/users\/\d+|invitations(?:\/\d+\/(?:resend|revoke))?)$/.test(url.pathname);
  try {
    if(unsafeMethods.has(request.method)){
      try{await readBody(request,{maxBytes:requestBodyLimit(url.pathname,request.method)});}catch(error){return sendJson(response,error.statusCode||400,{error:error.message||'Requisição interrompida.'});}
    }
    return await withSynchronizedDatabase(
      { write: writesDatabase, reload: reloadDatabaseFromSnapshot,leaseWaitMs:managesAccess?45_000:20_000,onTiming:(name,duration)=>recordDatabaseTiming(response,name,duration) },
      () => {
        if (writesDatabase) promoteConfiguredMasters();
        return handleRequest(request, response);
      }
    );
  } catch (error) {
    if(request.method==='GET'&&/^\/api\/public\/lead-tracking\/[A-Za-z0-9_-]{32}$/.test(url.pathname)&&['SNAPSHOT_BUSY','SNAPSHOT_QUOTA'].includes(error.code)){try{const target=trackingDestination(url.pathname.split('/').pop(),Object.fromEntries(url.searchParams),{record:false});response.writeHead(302,{Location:target.url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'});return response.end();}catch{}}
    if (url.pathname === '/api/cron/scheduled-messages' && error.code === 'SNAPSHOT_BUSY') {
      return sendJson(response, 200, { processed: 0, sent: 0, failed: 0, skipped: 'database_busy' });
    }
    console.error(error);
    if (!response.headersSent) {
      const restricted=error.code==='SNAPSHOT_QUOTA';
      return sendJson(response,503,{error:restricted?'O Atenva está temporariamente indisponível por um limite no serviço de dados. A administração precisa regularizar o serviço. Sua sessão foi mantida.':'Dados temporariamente indisponíveis. Tente novamente.',code:restricted?'DATA_SERVICE_RESTRICTED':'SERVICE_UNAVAILABLE',retryable:!restricted});
    }
  }
});

export default requestHandler;
const server = createServer(requestHandler);

const host = process.env.HOST || (process.env.VERCEL ? '0.0.0.0' : '127.0.0.1');
if (!process.env.VERCEL) server.listen(port, host, () => {
  console.log(`Atenva disponível em http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
  console.log(`WhatsApp oficial: ${metaIsConfigured() ? 'Meta Cloud API configurada' : metaOauthStatus().configured ? 'aguardando conexão' : 'desconectado'}`);
  console.log(`IA externa: ${agentModelStatus().configured ? agentModelStatus().model : 'motor local de contingência'}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);








