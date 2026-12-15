import {bindPasswordVisibility} from './assets/password-visibility.js';
import {agentChannelPath,createAgentChannelSelection,agentChannelPicker,ensureAgentChannelStyles} from './assets/agent-channel-selection.js';
import {createAgentChannelConfirmation} from './assets/agent-channel-confirmation.js';
import {inboxBusinessPill,openInboxBusiness,contactBusinessFields,originFilterOptions,createOriginCatalog} from './assets/inbox-business.js';
import {dealOriginDetails} from './assets/deal-origin.js';
import {dealPersonName,dealBusinessName,dealLeadFields,leadSourceOptions,temperatureOptions,bindDealLeadControls} from './assets/deal-lead-fields.js';
import {contactName} from './assets/contact-name.js';
import {bindInboxComposer,clearInboxDraftStorage} from './assets/inbox-composer.js';
import {bindInboxProductivity} from './assets/inbox-productivity.js';
import {captureConversationPosition,createConversationViewportMemory,bindConversationViewport} from './assets/conversation-viewport.js';
import {createConversationViewCache} from './assets/conversation-view-cache.js';
import {activeOrganizationOwners,organizationOwnerOptions} from './assets/organization-owner-options.js';
import {contactSortOptions,contactSortValue,sortContactRecords} from './assets/contact-sort.js';
import { CONTENT_APPROVAL_COMPANY_SLUG } from './assets/content-approval-scope.js';
import {canUse} from './assets/role-permission-policy.js';
import {isPlatformOperator,hasActiveCompany,canOpenAccountSettings} from './assets/account-access-policy.js';
import {canAccessAgentKnowledge,isAgentKnowledgeView} from './assets/agent-knowledge-access-policy.js';
import {whatsappNumberLabel} from './assets/whatsapp-number-label.js';
import {bindKnowledgeFileInput,prepareKnowledgeDraft} from './assets/knowledge-file-import.js';
import {applyPermissionControls,observePermissionControls} from './assets/permission-controls.js';
import {lossReasonReport} from './assets/loss-reason-report.js';
import {padockIcons,companyProductTour} from './assets/padock-tour.js';
import {workspaceReadTimeouts,recoverWorkspaceRead} from './assets/workspace-read-recovery.js';
import {createWorkspaceBootstrapReads} from './assets/workspace-bootstrap.js';
import {takeInitialAuthResponse,discardInitialAuth,initialAuthRevision} from './assets/auth-handoff.js';
import {workflowMoveGuard} from './assets/workflow-move.js';
import {mergePipelineMovement} from './assets/pipeline-movement.js';
import {taskActivityPresentation} from './assets/task-activity.js';
import {openRelatedTaskPanel} from './assets/related-tasks.js';
import {bindTaskLinks} from './assets/task-links.js';
import {bindMobileViewport} from './assets/mobile-viewport.js';
import {systemTourSteps,productTourVersion} from './assets/product-tour.js';
import {bindFunnelDropdown} from './assets/funnel-dropdown.js';
import {gmailInboxPath} from './assets/gmail-page.js?v=20261109.5';
import {workspaceReadMaxAge,workspaceReadKey,workspaceIntentMaxAge,mutationAffectedViews,workspaceWarmReads,padockWarmReads,workspaceWarmReadOptions,warmWorkspaceCode,createIdleCodeWarmup,createViewLoads} from './assets/workspace-performance.js';
import {decorateInsights,companyAvatar,bindCompanyAvatarFallbacks} from './assets/workspace-visuals.js';
import {bindTaskCellEditors} from './assets/task-cell-editor.js';
import {taskTable} from './assets/task-table.js';
import {defaultTaskTypes,taskDefinition,taskIcon,taskDeadlineRange,taskMatchesStatus,taskMatchesPeriod,normalizeTaskFilters} from './assets/task-policy.js';
import {taskWorkspaceControls,taskOwnerControl} from './assets/task-filters.js';
const loadTaskTypesEditor=()=>import('./assets/task-types-ui.js');
import {contactTypes,contactType,contactTypeLabel,contactTypeOptions,setContactTypes,resetContactTypes} from './assets/contact-type-policy.js';
import {applyCanonicalContactToState} from './assets/canonical-contact-sync.js';
import {pipelinePeriod} from './assets/pipeline-tools.js';
import {bindOverviewLayout,overviewOperationsMarkup,overviewChartMarkup} from './assets/overview-layout.js';
import {overviewMetricSelection,overviewMetrics,overviewCatalogDetails} from './assets/overview-layout-model.js';
import {overviewPresentationModels,insightPresentationModels} from './assets/dashboard-presentations.js';
import {insightFunnelOrientation} from './assets/insights-layout-model.js';
import {reportFunnelMarkup} from './assets/report-funnel.js';
import {createReportSync,createReportChangeChannel} from './assets/report-sync.js';
import {responseDuration,responseTrendHtml,bindResponseTrendView} from './assets/response-trend.js';
import {overviewReportPeriods,reportPresetRange,selectedReportPeriod,validReportRange,reportPeriodOptions,bindReportPeriodFields,normalizeReportFilter} from './assets/report-periods.js';
import {linkifyMessageText} from './assets/message-links.js';
import {creationPayload,submitCompanyOnce} from './assets/company-creation.js';
import {createSidebarOrderController} from './assets/sidebar-order.js?v=20261113.1';
import {openInboxTagPopover,closeInboxTagPopover,warmInboxTagCatalog,tagSymbol,tagColor,tagStyle} from './assets/inbox-tags.js?v=20261113.2';
import {bindInboxActions} from './assets/inbox-actions.js?v=20261113.2';
import {bindMessageActions,messageExtras,messageToolsBar,messageSummary} from './assets/message-actions.js?v=20261112.7';
import {chatToolsHtml,bindChatTools,attachmentMessageHtml} from './assets/chat-tools.js?v=20261127.1';
import {voicePlayerHtml,bindVoicePlayers} from './assets/voice-player.js?v=20261112.7';
import {bindVoiceRecorder} from './assets/voice-recorder.js?v=20261112.7';
import {richMessageBody,bindChatMedia} from './assets/chat-media.js?v=20261112.7';
import { createReadCache } from './assets/read-cache.js?v=20261110.2';
import { workspaceRoutes, restoredWorkspaceView } from './assets/workspace-navigation.js?v=20261110.1';
import {dealIdFromHash,dealHash} from './assets/deal-navigation.js';
import { funnelStageShape, funnelBarPercent } from './assets/funnel-shape.js?v=20261110.2';
import { filterInboxConversations, inboxFunnelGroups } from './assets/inbox-filters.js?v=20261113.2';
import {createInboxBatches,primeInboxList,reconcileInboxList} from './assets/inbox-list.js';
import {sortInboundActivity,mergeInboundOrder,placeOrderedNodes,createScopedWrites} from './assets/inbound-order.js';
import {mergeInboxListUpdate} from './assets/inbox-list-delta.js';
import { calendarEntryKind, filterCalendarEntries } from './assets/calendar-kind.js?v=20261110.3';
import { bindInboxResize } from './assets/inbox-resize.js?v=20261109.15';
import { bindDisclosureMotion, setAnimatedContactPanel } from './assets/disclosure-motion.js?v=20261109.15';
import { morphFunnel } from './assets/funnel-morph.js?v=20261109.14';
import { readThemePreference, writeThemePreference, preferredTheme } from './assets/theme-preference.js?v=20261109.10';
import { createPollingPolicy } from './polling-policy.js';
import { singleFlight, recoverSession, transientSessionError } from './session-recovery.js?v=20261107.3';
import { calendarRange, moveCalendar, renderCalendar, eventStyle, eventBounds, dateKey } from './calendar.js?v=20261204.1';
import { createRequestPool } from './request-pool.js?v=20261108.1';
import {createWorkspaceIntentReads} from './assets/workspace-intent-reads.js';
import {createChatImageCache} from './assets/chat-image-cache.js';
import {readMessageSendProgress} from './assets/message-send-progress.js';
import { dateFromUtc } from './date-utils.js';
import { bindSidebarHover } from './assets/sidebar.js?v=20261109.3';

bindMobileViewport();
const requestPool = createRequestPool();
requestPool.intentReads=createWorkspaceIntentReads();
const viewLoads=createViewLoads();
const conversationReads=createReadCache({ttl:45000,maxEntries:24});
const conversationSnapshots=createReadCache({ttl:300000,maxEntries:32});
const refreshingConversationSnapshots=new WeakSet();
let conversationSnapshotRevision=0;
const chatImagePreviews=createChatImageCache();
const conversationPrefetches=new Map();
let inboxPreloadTimer=null,inboxDetailPending=null;
const inboxChatPage=id=>`/api/conversations/${id}?message_limit=24&with_summary=0`;
function conversationReadPrefix(id){return `${scopedPreference('conversation-read')}:${id}:`;}
function conversationReadKey(id){
 const row=state.conversations.find(item=>Number(item.id)===Number(id));
 return conversationReadPrefix(id)+JSON.stringify([csrfToken,state.user?.role,state.user?.companyRole,state.user?.permissions,row?.last_message_id,row?.mode,row?.status]);
}
function conversationSnapshotKey(id){return conversationReadPrefix(id)+JSON.stringify([csrfToken,state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),Boolean(state.user?.isPlatformAdmin),Boolean(state.user?.isPlatformOwner),state.user?.permissions]);}
function conversationSnapshot(id){return conversationSnapshots.get(conversationSnapshotKey(id));}
function rememberConversation(conversation){
 if(refreshingConversationSnapshots.has(conversation))return;
 const copy=structuredClone(conversation);
 conversationReads.put(conversationReadKey(conversation.id),copy);
 conversationSnapshots.put(conversationSnapshotKey(conversation.id),copy);
}
function prefetchConversation(id,{background=false}={}){
 if(navigator.connection?.saveData||document.hidden||!state.user||state.view!=='inbox'||state.selectedConversation?.id===id)return;
 const key=conversationReadKey(id),revision=conversationSnapshotRevision;
 if(conversationReads.get(key))return;
 if(conversationPrefetches.has(key))return conversationPrefetches.get(key);
 if(conversationPrefetches.size>=(background?2:3))return;
 const request=conversationReads.load(key,async()=>{
  const value=await api(inboxChatPage(id));
  if(state.view!=='inbox'||revision!==conversationSnapshotRevision||key!==conversationReadKey(id))throw Object.assign(new Error('Ambiente alterado.'),{staleRequest:true});
  rememberConversation(value);
  return value;
 }).catch(()=>{}).finally(()=>{
  if(conversationPrefetches.get(key)===request)conversationPrefetches.delete(key);
 });
 conversationPrefetches.set(key,request);
 return request;
}

function preloadVisibleConversations(list,selectedId){
 clearTimeout(inboxPreloadTimer);
 if(!list||document.hidden||navigator.connection?.saveData||['slow-2g','2g'].includes(navigator.connection?.effectiveType))return;
 const scope=scopedPreference('conversation-read'),session=csrfToken,requestId=state.inboxRequestId;
 const current=()=>list.isConnected&&!document.hidden&&state.view==='inbox'&&scope===scopedPreference('conversation-read')&&session===csrfToken&&requestId===state.inboxRequestId;
 inboxPreloadTimer=setTimeout(async()=>{
  if(!current())return;
  const bounds=list.getBoundingClientRect();
  const visible=[];
  const buttons=list.querySelectorAll('[data-conversation]');let low=0,high=buttons.length;
  while(low<high){const middle=(low+high)>>1;if(buttons[middle].getBoundingClientRect().bottom<=bounds.top)low=middle+1;else high=middle;}
  for(let index=low;index<buttons.length;index++){const button=buttons[index],row=button.getBoundingClientRect();if(row.top>=bounds.bottom)break;visible.push(Number(button.dataset.conversation));}
  const index=visible.indexOf(Number(selectedId));
  const adjacent=index<0?visible:[...visible.slice(index+1),...visible.slice(0,index).reverse()];
  const candidates=adjacent.filter(id=>id&&!conversationReads.get(conversationReadKey(id))).slice(0,2);
  for(let offset=0;offset<candidates.length;offset+=2){
   if(!current())break;
   await Promise.all(candidates.slice(offset,offset+2).map(id=>prefetchConversation(id,{background:true})));
  }
 },250);
}
function conversationMediaUrl(conversationId,messageId,{playback=false}={}){const slug=companyRequestHeaders()['X-Atenva-Company'];return `/api/conversations/${Number(conversationId)}/messages/${Number(messageId)}/media?binary=1&company=${encodeURIComponent(slug||'')}${playback?'&playback=1':''}`;}
const referenceReads = new Set(['/api/users', '/api/pipelines', '/api/pipeline-stages', '/api/dashboard/preferences', '/api/company/profile','/api/loss-reasons']);

const passwordVisibility=bindPasswordVisibility({document});

const state = {
  user: null,
  view: 'overview',
  dashboard: null,
  conversations: [],
  selectedConversation: null,
  inboxDetailsOpen: null,
  inboxFilterScope:'',inboxFilter:'all',inboxTag:'',inboxQuery:'',inboxStages:[],
  pipeline: null,
  contacts: [],
  tasks: [],
  taskOwnerFilter: '',
  taskRange: null,
  users: [],
  pipelines: [],
  selectedPipelineId: null,
  dashboardPreferences: null,
  dashboardRange: null,
  qualification: null,
  knowledge: [],
  agentConfig: null,
  agentRuns: [],
  agentLearning: [],
  agentCommandSessions: [],
  agentCommandSessionId: null,
  agentChannelState: null,
  agentPhoneNumberId: null,
  agentChannelScope: null,
  companies: [],
  invitations: [],
  selectedCampaignId: null,
  selectedContacts: new Set(),
  relationshipSelected: new Set(),
  relationshipFilter: 'all',
  automationTab: 'relationships',
  selectedTasks: new Set(),
  taskView: 'list',
  taskCalendarKind:'all',
  taskCalendarKindScope:'',
  taskListAllDates: true,
  taskCalendarDate: new Date(),
  trafficChart: 'bars',
  funnelOrientation: 'vertical',
  inboxRequestId: 0,
  conversationsLoadedAt: 0,
  inboxListVersion: '',
  sidebarExpanded: false
};
const agentChannelConfirmation=createAgentChannelConfirmation({state,scopedPreference,storage:localStorage,document});
let agentChannelChangeSequence=0;
let scheduledMessageHeartbeat = null;
let voicePlayersCleanup=null;
let voiceRecorderCleanup=null;
let chatMediaCleanup=null;
let chatToolsCleanup=null;
let inboxComposerBinding=null,inboxProductivityBinding=null,inboxProductivityScope=null,conversationViewportBinding=null;
const conversationViewportMemory=createConversationViewportMemory();
const conversationViewCache=createConversationViewCache();let mountedConversationRecord=null,mountedConversationKey=null,mountedConversationSignature=null;
let messageActionsCleanup=null;
let sidebarOrderController=null;
const messageDrafts=new Map(),replyTargets=new Map();
const pendingTextByConversation=new Map();
const draftKey=id=>`${scopedPreference('message-draft')}:${id}`;
let inboxLiveTimer = null;
let inboxLivePending = false;
const inboxPolling=createPollingPolicy();
const pipelinePolling=createPollingPolicy();
let pipelineLiveTimer=null,pipelineLivePending=false,pipelineLiveRevision=0,pipelineSession=0,pipelineOrderVersion='',pipelineLiveKey='';
const pipelineWrites=createScopedWrites();
const reportsSync=createReportSync({isVisible:()=>Boolean(state.user)&&(state.view==='qualification'||state.view==='overview'&&state.user.companySlug!=='padock-camiseteria')&&!document.hidden&&navigator.onLine!==false,canRefresh:()=>state.view==='overview'?canRefreshOverview():canRefreshQualification(),refresh:()=>state.view==='overview'?renderOverview({background:true}):renderQualification({background:true}),pollInterval:5000,onError:error=>{if(!error.staleRequest&&!error.sessionExpired)toast('Não foi possível atualizar os dados',error.message,'error');}});
const reportChanges=createReportChangeChannel({getCompanyId:()=>state.user?.companyId||state.user?.company_id,onChange:refreshOrganizationData});
let refreshVisibleContactPage=null,organizationRefreshPending=false;
function pipelineWriteScope(){return `${scopedPreference('pipeline-write')}:${pipelineSession}`;}
function stopPipelineLive(){
  clearTimeout(pipelineLiveTimer);pipelineLiveTimer=null;
  pipelineLivePending?.controller?.abort();
  pipelineLivePending=false;
}
function schedulePipelineLive(delay=pipelinePolling.delay()){
  clearTimeout(pipelineLiveTimer);pipelineLiveTimer=null;
  if(state.user&&state.view==='pipeline'&&state.pipeline?.pipeline&&!state.pipeline.pipeline.archived_at&&!document.hidden&&navigator.onLine!==false)pipelineLiveTimer=setTimeout(refreshPipelineLive,delay);
}

function stopInboxLive() {
  clearTimeout(inboxLiveTimer);inboxLiveTimer=null;
  if(inboxLivePending)inboxLivePending.abort();
  inboxLivePending=null;
}

function scheduleInboxLive(delay=inboxPolling.delay()) {
  clearTimeout(inboxLiveTimer);inboxLiveTimer=null;
  if(state.user&&state.view==='inbox'&&!document.hidden&&navigator.onLine!==false)inboxLiveTimer=setTimeout(refreshInboxLive,delay);
}

function filteredInboxRows() {
 return sortInboundActivity(filterInboxConversations(state.conversations,{origin:state.inboxOrigin||'',query:state.inboxQuery,unread:state.inboxFilter==='unread',tag:state.inboxTag,tags:state.inboxSelectedTags||[],folder:state.inboxFolder||'inbox'}));
}
const inboxOriginCatalog=createOriginCatalog();
async function initOriginCatalog({fresh=false}={}){
 if(!state.user||state.view!=='inbox')return;
 const scope=scopedPreference('inbox-origin-catalog');if(!fresh&&inboxOriginCatalog.isFresh(scope))return;
 const field=document.querySelector('#inbox-origin-filter'),scopedApi=inboxTagApi();field?.setAttribute('aria-busy','true');
 try{await inboxOriginCatalog.read(scope,()=>scopedApi('/api/lead-sources?catalog=1',{fresh:true}),{fresh});if(state.view!=='inbox'||scope!==scopedPreference('inbox-origin-catalog'))return;document.querySelector('#inbox-origin-filter')?.removeAttribute('title');refreshInboxTags();}
 catch(error){if(!error.staleRequest&&scope===scopedPreference('inbox-origin-catalog'))document.querySelector('#inbox-origin-filter')?.setAttribute('title','Não foi possível atualizar as origens. Abra o filtro para tentar novamente.');}
 finally{if(scope===scopedPreference('inbox-origin-catalog'))document.querySelector('#inbox-origin-filter')?.removeAttribute('aria-busy');}
}
function refreshInboxTags(){const field=document.querySelector('#inbox-origin-filter');if(!field)return;const scope=scopedPreference('inbox-origin-catalog'),markup=originFilterOptions(inboxOriginCatalog.peek(scope),state.inboxOrigin||'');if(field.innerHTML!==markup)field.innerHTML=markup;field.value=state.inboxOrigin||'';field.classList.toggle('active',Boolean(state.inboxOrigin));void initOriginCatalog();}
function syncInboxFunnelStages(stages){if(!Array.isArray(stages))return;const changed=JSON.stringify(state.inboxStages)!==JSON.stringify(stages);state.inboxStages=stages;const value=state.inboxTag||'';if(value.startsWith('stage:')&&!stages.some(s=>String(s.id)===value.slice(6))||value.startsWith('pipeline:')&&!stages.some(s=>String(s.pipeline_id)===value.slice(9)))state.inboxTag='';if(changed)window.dispatchEvent(new Event('inbox-funnels-updated'));refreshInboxTags();}
function inboxTagApi(){const headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};return(path,options={})=>api(path,{...options,headers:{...headers,...options.headers}});}
function bindInboxTagFilter(){const field=document.querySelector('#inbox-origin-filter');if(!field)return;field.onfocus=()=>void initOriginCatalog();field.onchange=()=>{state.inboxOrigin=field.value;refreshInboxTags();const list=document.querySelector('#conversation-list');if(list)updateInboxList(list,filteredInboxRows(),state.selectedConversation?.id);};}
window.addEventListener('lead-sources-updated',()=>{inboxOriginCatalog.invalidate(scopedPreference('inbox-origin-catalog'));if(state.view==='inbox')void initOriginCatalog({fresh:true});});
async function editInboxBusiness(item){
 const scope=scopedPreference('inbox-business'),context=lazyWorkspaceContext('inbox'),businessApi=context.api,current=()=>context.isCurrent()&&scope===scopedPreference('inbox-business');
 await openInboxBusiness({api:businessApi,item,isCurrent:current,canEdit:canUse(state.user,'deals.edit'),canChooseBusiness:canUse(state.user,'conversations.edit'),prepareStageChange:async values=>{const {prepareInboxStageChange}=await import('./assets/inbox-stage-transition.js');return prepareInboxStageChange({...values,api:businessApi,isCurrent:current,canOverride:canUse(state.user,'pipelines.override')});},onSaved:async updated=>{
  if(!current())return;
  const previous=state.conversations.find(c=>c.id===item.id)||item,typeChanged=contactType(previous)!==contactType(updated),commercialPair=['lead','prospect'].includes(contactType(previous))&&['lead','prospect'].includes(contactType(updated));
  const typeFields={commercial_type:updated.commercial_type,lifecycle:updated.lifecycle,qualification:updated.qualification};
  state.conversations=state.conversations.map(c=>{
   if(c.id===item.id||c.contact_id===updated.contact_id&&(typeChanged&&!commercialPair||updated.business_deal_uuid&&c.business_deal_uuid===updated.business_deal_uuid))return {...c,...updated,id:c.id};
   return typeChanged&&c.contact_id===updated.contact_id?{...c,...typeFields}:c;
  });
  state.inboxListVersion='';
  const selected=state.selectedConversation;
  if(selected?.contact_id===updated.contact_id){
   const priorType=contactType(selected),priorBusiness=selected.business_deal_uuid,metadata=state.conversations.find(c=>c.id===selected.id);
   if(metadata)Object.assign(selected,metadata);
   syncContactSummary(selected);
   const typeSelect=document.querySelector('#contact-commercial-type');if(typeSelect)typeSelect.value=contactType(selected);
   const fields=document.querySelector('#contact-business-fields');if(fields)fields.innerHTML=contactBusinessFields(selected,{compact:true});
   if(priorType!==contactType(selected)||priorBusiness!==selected.business_deal_uuid){const context=document.querySelector('#conversation-business-context');if(context){context.innerHTML='';delete context.dataset.loading;void mountBusinessContext();}}
  }
  const list=document.querySelector('#conversation-list');if(list)updateInboxList(list,filteredInboxRows(),state.selectedConversation?.id);
  refreshInboxTags();void refreshInboxLive();
 }});
}

window.addEventListener('inbox-tag-colors-updated',event=>{if(state.view==='inbox'&&event.detail.scope===scopedPreference('inbox-tags'))void refreshInboxTagData({catalog:true});});
async function refreshInboxTagData(change={}){
 const scope=scopedPreference('inbox-tags');
 if(change.rename)state.inboxSelectedTags=(state.inboxSelectedTags||[]).map(name=>name===change.rename.from?change.rename.to:name);
 if(change.removed)state.inboxSelectedTags=(state.inboxSelectedTags||[]).filter(name=>name!==change.removed);
 const local=Boolean(change.contact_id||change.rename||change.removed||change.catalog);
 if(local){
  state.conversations=state.conversations.map(item=>{
   if(change.contact_id&&item.contact_id===change.contact_id)return {...item,tags:[...change.tags]};
   if(change.rename||change.removed)return {...item,tags:[...new Set((item.tags||[]).map(name=>change.rename&&name===change.rename.from?change.rename.to:name).filter(name=>name!==change.removed))]};
   return item;
  });
 }else{
  const conversations=await api('/api/conversations');if(state.view!=='inbox'||scope!==scopedPreference('inbox-tags'))return;state.conversations=conversations;
 }
 refreshInboxTags();const list=document.querySelector('#conversation-list');if(list)updateInboxList(list,filteredInboxRows(),state.selectedConversation?.id);
 if(state.selectedConversation){const item=state.conversations.find(row=>row.id===state.selectedConversation.id);if(item){state.selectedConversation.tags=item.tags;state.selectedConversation.inbox_preferences=item.inbox_preferences;state.selectedConversation.commercial_type=item.commercial_type;state.selectedConversation.lifecycle=item.lifecycle;const typeSelect=document.querySelector('#contact-commercial-type');if(typeSelect)typeSelect.value=contactType(item);}const tags=document.querySelector('#contact-detail .detail-profile .tags');if(tags)tags.innerHTML=(item?.tags||[]).map(tag=>`<span class="tag" style="${tagStyle(tag,scopedPreference('inbox-tags'))}">${escapeHtml(tag)}</span>`).join('');if(!local)redrawMessageHistory();}
}


async function refreshInboxLive() {
  if(inboxLivePending||inboxDetailPending===state.inboxRequestId||!state.user||state.view!=='inbox'||document.hidden||navigator.onLine===false){scheduleInboxLive();return;}
  const companyId=state.user.companyId;const requestId=state.inboxRequestId;
  const permissionSignature=()=>JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),Boolean(state.user?.isPlatformAdmin),Boolean(state.user?.isPlatformOwner),state.user?.permissions]);
  const controller=new AbortController();
  const scope=scopedPreference('inbox-live'),session=csrfToken,navigation=navigationToken,permissions=permissionSignature(),isCurrent=()=>!controller.signal.aborted&&state.view==='inbox'&&state.user?.companyId===companyId&&requestId===state.inboxRequestId&&scope===scopedPreference('inbox-live')&&session===csrfToken&&navigation===navigationToken&&permissions===permissionSignature()&&!document.hidden;
  const selectedId=state.selectedConversation?.id;
  const afterId=Math.max(0,...(state.selectedConversation?.messages||[]).map(message=>Number(message.id)||0));
  inboxLivePending=controller;let retryDelay;
  try{
    const query=new URLSearchParams(selectedId?{conversation_id:String(selectedId),after_id:String(afterId)}:{});
    if(selectedId&&contactDetailsAreOpen())query.set('contact_details','1');
    query.set('list_delta','1');
    const listBaseVersion=state.inboxListVersion||'';if(listBaseVersion)query.set('list_version',listBaseVersion);
    const result=await api(`/api/inbox/updates?${query}`,{timeoutMs:12_000,signal:controller.signal});
    if(!isCurrent())return;
    const listUpdate=mergeInboxListUpdate(state.conversations,state.inboxListVersion||'',result,listBaseVersion),listChanged=listUpdate.changed;
    if(listUpdate.valid)inboxPolling.success(listChanged||result.messages?.length>0);else if(listBaseVersion)retryDelay=1000;
    state.conversations=listUpdate.conversations;state.inboxListVersion=listUpdate.version;state.conversationsLoadedAt=listUpdate.valid?Date.now():0;syncInboxFunnelStages(result.funnel_stages);refreshInboxTags();
    const list=document.querySelector('#conversation-list');
    if(list){if(listChanged)updateInboxList(list,filteredInboxRows(),selectedId);else refreshInboxListClock(list);if(listUpdate.valid){const layout=list.closest('.inbox-layout');if(layout?.classList.contains('inbox-loading')){layout.classList.remove('inbox-loading');const search=document.querySelector('#conversation-search');if(search)search.disabled=false;const count=document.querySelector('.conversation-tools-heading>div>span');if(count)count.textContent=`${state.conversations.length} contatos`;}}}
    if(listChanged)document.querySelector('#nav-unread').textContent=state.conversations.filter(item=>item.unread_count>0).length;
    const label=document.querySelector('[data-inbox-live]');if(label){label.textContent=listUpdate.valid?'Atualizado agora':'Sincronizando…';label.classList.remove('is-offline');}
    if(!selectedId||state.selectedConversation?.id!==selectedId)return;
    const messages=state.selectedConversation.messages;
    const byId=new Map(messages.map(message=>[message.id,message]));
    let changed=false;
    for(const status of result.statuses){const current=byId.get(status.id);if(!current)continue;if(status.whatsapp_message_id)current.whatsapp_message_id=status.whatsapp_message_id;
     const node=document.querySelector(`[data-message-id="${status.id}"]`);
     if(current.status!==status.status){current.status=status.status;const info=node?.querySelector('.message-info');if(info&&current.direction==='outbound'){info.querySelectorAll('.message-delivery,.message-status').forEach(node=>node.remove());info.insertAdjacentHTML('beforeend',messageDeliveryStatus(current));}}
     for(const field of ['reaction','reaction_received'])if((current.metadata?.[field]||'')!==(status[field]||'')){current.metadata={...current.metadata,[field]:status[field]||''};const reactions=node?.querySelector('.message-reactions');if(reactions)reactions.innerHTML=[current.metadata.reaction,current.metadata.reaction_received].filter(Boolean).map(e=>`<span>${escapeHtml(e)}</span>`).join('');}
    }
    const scroll=document.querySelector('#message-scroll'),atBottom=scroll?scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<100:true,incoming=[],hiddenMessages=new Set(state.selectedConversation.message_preferences?.hidden||[]);
    for(const message of result.messages){if(message.id>(state.selectedConversation.inbox_preferences?.clear_before||0)&&!byId.has(message.id)){messages.push(message);byId.set(message.id,message);changed=true;if(scroll&&!state.selectedConversation.message_filter&&!hiddenMessages.has(message.id))incoming.push(message);}}
    if(incoming.length){scroll.insertAdjacentHTML('beforeend',incoming.map(message=>renderMessage(message,state.selectedConversation)).join(''));if(conversationViewportBinding)conversationViewportBinding.notify(incoming.length,{atBottom});else if(atBottom)scroll.scrollTop=scroll.scrollHeight;}
    const previousHistoryPreferences=JSON.stringify([state.selectedConversation.message_preferences,state.selectedConversation.inbox_preferences?.clear_before]);
    Object.assign(state.selectedConversation,result.conversation,{messages});
    const header=document.querySelector('.chat-header'),profile=state.selectedConversation;
    if(header){const title=header.querySelector('.chat-header-copy strong');if(title)title.textContent=contactDisplayName(profile);const avatar=header.querySelector('.contact-avatar');if(avatar&&(avatar.getAttribute('aria-label')!==contactDisplayName(profile)||(avatar.querySelector('img')?.getAttribute('src')||'')!==(profile.profile_picture_url||'')))avatar.outerHTML=contactAvatar(profile);}
    if(previousHistoryPreferences!==JSON.stringify([profile.message_preferences,profile.inbox_preferences?.clear_before]))redrawMessageHistory();
    syncContactIdentity(profile);syncContactSummary(profile);
    syncConversationMode();syncContactOwnerTransfer(profile);const businessFields=document.querySelector('#contact-business-fields');const businessKey=JSON.stringify([profile.business_deal_id,profile.commercial_type,profile.lead_source_id,profile.lead_source?.name,profile.lead_source?.color,profile.lead_source?.icon,profile.lead_temperature,profile.business?.title,profile.business?.pipeline_name,profile.business?.stage_name,profile.business?.currency,profile.business?.value_cents,profile.business?.score,profile.business?.owner_id,profile.business?.owner_name]);if(businessFields&&businessFields.dataset.businessKey!==businessKey&&!businessFields.contains(document.activeElement)){businessFields.innerHTML=contactBusinessFields(profile,{compact:true});businessFields.dataset.businessKey=businessKey;}const stageLabel=document.querySelector('[data-contact-stage]');if(stageLabel)stageLabel.textContent=state.selectedConversation.stage_name?`${state.selectedConversation.pipeline_name} · ${state.selectedConversation.stage_name}`:'Sem etapa no funil';
    if(document.hasFocus()&&state.selectedConversation.unread_count>0)acknowledgeInboxRead(state.selectedConversation);
    if(changed){messages.sort((a,b)=>dateFromUtc(a.created_at)-dateFromUtc(b.created_at)||Number(a.id)-Number(b.id));voicePlayersCleanup=bindVoicePlayers(document.querySelector('#view-inbox'));}

  }catch(error){
    if(!isCurrent())return;
    if(!error.staleRequest&&!error.sessionExpired)inboxPolling.failure(error.retryAfterMs);
    if(!error.staleRequest&&!error.sessionExpired&&state.view==='inbox'){const label=document.querySelector('[data-inbox-live]');if(label){label.textContent='Reconectando…';label.classList.add('is-offline');}}
  }finally{if(inboxLivePending===controller){inboxLivePending=false;scheduleInboxLive(retryDelay);}}
}

document.addEventListener('visibilitychange',()=>{if(document.hidden){stopInboxLive();stopPipelineLive();reportsSync.stop();}else{scheduleInboxLive(0);schedulePipelineLive(0);reportsSync.schedule(0);if(organizationRefreshPending)refreshOrganizationData();}});
window.addEventListener('offline',()=>{stopInboxLive();stopPipelineLive();reportsSync.stop();});
window.addEventListener('online',()=>{inboxPolling.activity();pipelinePolling.activity();scheduleInboxLive(0);schedulePipelineLive(0);reportsSync.schedule(0);if(organizationRefreshPending)refreshOrganizationData();});
window.addEventListener('focus',()=>reportsSync.schedule(0));
for(const event of ['pointerdown','keydown'])document.addEventListener(event,()=>{if(state.view==='inbox'){if(!inboxLivePending&&inboxLiveTimer===null)scheduleInboxLive();}else if(state.view==='pipeline'){if(!pipelineLivePending&&pipelineLiveTimer===null)schedulePipelineLive();}},{passive:true});

function resetCompanyScopedState() {
  passwordVisibility.reset();
  resetCompanyContactTypes();
  invalidateAgentChannelVisit();
  inboxComposerBinding?.destroy();inboxComposerBinding=null;inboxProductivityBinding?.destroy();inboxProductivityBinding=null;inboxProductivityScope=null;conversationViewportBinding?.destroy();conversationViewportBinding=null;conversationViewportMemory.clear();conversationViewCache.clear();mountedConversationRecord=null;mountedConversationKey=null;mountedConversationSignature=null;
  organizationRefreshPending=false;refreshVisibleContactPage=null;
  supportWorkspace?.destroy();
  chatbotsWorkspaceController?.destroy();chatbotsWorkspaceController=null;
  document.querySelectorAll('.agent-settings-dialog, .conversation-learning-dialog').forEach(dialog=>dialog.close());
  integrationsWorkspace?.reset();
  overviewLayoutController?.dispose?.();overviewLayoutController=null;overviewRenderVersion++;
  qualificationLayoutController?.destroy?.();qualificationLayoutController=null;qualificationRevenueController?.destroy?.();qualificationRevenueController=null;qualificationRequestVersion++;qualificationPaintVersion++;
  dealWorkspaceController?.close();dealWorkspaceController=null;state.activeDealId=null;if(state.view==='deal')state.view='pipeline';
  conversationPreviewCleanup?.();conversationPreviewCleanup=null;
  closeInboxTagPopover();sidebarOrderController?.close();
  closeNotifications();notificationVersion++;
  document.querySelector('#notification-list').replaceChildren();
  for(const id of ['notification-badge','nav-task-pending']){
    const badge=document.getElementById(id);badge.hidden=true;badge.textContent='';
    badge.classList.remove('has-count');
  }
  document.querySelector('#nav-unread').textContent='0';
  document.querySelector('#agent-nav-name').textContent='Agente Atenva';
  document.querySelector('[data-view="agent"] em').textContent='Verificando';
  const connection=document.querySelector('#connection-label');
  if(connection)connection.textContent='Verificando conexão…';
  const approvalPanel = document.querySelector('#view-content-approval');
  approvalPanel.querySelector('dialog')?.close();
  approvalPanel.replaceChildren();
  messageActionsCleanup?.();messageActionsCleanup=null;chatToolsCleanup?.();chatToolsCleanup=null;chatMediaCleanup?.();chatMediaCleanup=null;voiceRecorderCleanup?.();voiceRecorderCleanup=null;voicePlayersCleanup?.();voicePlayersCleanup=null;
  stopInboxLive();
  stopPipelineLive();pipelineSession++;pipelineLiveRevision++;pipelineOrderVersion='';pipelineLiveKey='';
  pendingTextByConversation.clear();
  clearTimeout(inboxPreloadTimer);
  conversationPrefetches.clear();
  for(const timer of inboxReadTimers.values())clearTimeout(timer);
  inboxReadTimers.clear();
  requestPool.invalidate();conversationReads.clear();conversationSnapshots.clear();conversationSnapshotRevision++;chatImagePreviews.clear();
  navigationToken += 1;
  invalidateViewData();
  reportsSync.reset();qualificationFilterDraft=false;qualificationSnapshot='';qualificationSnapshotContext=null;qualificationRefreshError='';overviewSnapshot='';overviewSnapshotContext=null;overviewRefreshError='';overviewRenderVersion++;overviewPaintVersion++;
  state.calendarEditor=null;
  state.googleCalendar=null;
  state.dashboard = null;
  state.dashboardPreferences = null;
  state.dashboardRange = null;
  state.conversations = [];
  state.inboxStages=[];state.inboxFilterScope='';
  state.conversationsLoadedAt = 0;state.inboxListVersion='';
  state.inboxRequestId += 1;
  state.selectedConversation = null;inboxSelectionDismissed=false;
  state.pipeline = null;
  state.pipelines = [];
  state.selectedPipelineId = null;
  state.contacts = [];
  state.tasks = [];
  state.taskRange = null;
  state.users = [];
  state.qualification = null;
  state.knowledge = [];
  state.agentConfig = null;
  state.agentRuns = [];
  state.agentLearning = [];
  state.agentCommandSessions = [];
  state.agentCommandSessionId = null;
  state.agentChannelState = null;state.agentPhoneNumberId=null;state.agentChannelScope=null;
  state.invitations = [];
  state.companies = [];
  state.companyProfile = null;
  state.emailMessageId = null;
  state.emailQuery = '';
  document.querySelectorAll('.view').forEach(view => { view.replaceChildren(); });
  state.selectedCampaignId = null;
  state.selectedContacts.clear();
  state.relationshipSelected.clear();
  state.selectedTasks.clear();
}

const entryProfiles = {
  '/mais-tracao': { slug: 'mais-tracao', title: 'Mais Tração · Gestão de Tráfego', description: 'Acesse o CRM da Mais Tração para acompanhar mídia, leads e oportunidades.' },
  '/gestao-mais-tracao': { slug: 'mais-tracao', title: 'Mais Tração · Gestão de Tráfego', description: 'Acesse o CRM da Mais Tração para acompanhar mídia, leads e oportunidades.' },
  '/mais-tracao-gestao-de-trafego': { slug: 'mais-tracao', title: 'Mais Tração · Gestão de Tráfego', description: 'Acesse o CRM da Mais Tração para acompanhar mídia, leads e oportunidades.' },
  '/produtora-mais-tracao': { slug: 'produtora-mais-tracao', title: 'Produtora Mais Tração', description: 'Acesse o CRM da Produtora Mais Tração para acompanhar projetos, leads e oportunidades.' }
};

const reservedEntryPaths = new Set(['api','assets','favicon.ico','login','logout','admin','administracao','integracoes','convites','c','atenva']);

const managementRoot = '/gestao';
const managementPattern = /^\/(?:gestao|gest%c3%a3o|atenva-gestao)(?:\/([a-z0-9-]+))?\/?$/i;
state.managementWorkspace = managementPattern.test(location.pathname);
const managementSlug = () => managementPattern.exec(location.pathname)?.[1]?.toLowerCase() || '';

if (state.managementWorkspace) {
  document.documentElement.dataset.atenvaManagement = 'true';
  const path = managementSlug() ? `${managementRoot}/${managementSlug()}` : managementRoot;
  if (location.pathname !== path) history.replaceState({}, '', path + location.search + location.hash);
  document.title = 'Atenva Gestão';
  document.querySelector('#login-title').textContent = 'Atenva Gestão';
  document.querySelector('#login-description').textContent = 'Acesso exclusivo para Onboarding Managers.';
  document.querySelector('.nav-item[data-view="platform-administration"] span').textContent = 'Administração';
}

function entryProfile() {
  if (state.managementWorkspace) return null;
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (entryProfiles[path]) return entryProfiles[path];
  const legacyDynamic = path.match(/^\/c\/([a-z0-9-]+)$/);
  if (legacyDynamic) return { slug: legacyDynamic[1], title: null, description: null, dynamic: true };
  const cleanDynamic = path.match(/^\/([a-z0-9-]+)$/);
  if (cleanDynamic && !reservedEntryPaths.has(cleanDynamic[1])) return { slug: cleanDynamic[1], title: null, description: null, dynamic: true };
  const hostname=location.hostname.toLowerCase();
  const hostIsIp=/^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname)||hostname.includes(':');
  const hostParts=hostname.split('.');
  const isAtenvaRoot=hostname==='atenva.com.br'||hostname==='www.atenva.com.br';
  if(path==='/'&&!hostIsIp&&!isAtenvaRoot&&hostParts.length>=3&&!hostname.endsWith('.vercel.app')&&!['www','app','api','hooks'].includes(hostParts[0]))return {slug:hostParts[0],title:null,description:null,dynamic:true,subdomain:true};
  if (path === '/' && location.hostname.startsWith('mais-tracao-atenva')) return entryProfiles['/gestao-mais-tracao'];
  return null;
}

const defaultDocumentTitle = document.title;

async function applyEntryProfileBranding() {
  const entryPath = location.pathname;
  const profile = entryProfile();
  if (!profile) return;
  if (profile.dynamic) {
    try {
      const response = await fetch(`/api/public/companies/${encodeURIComponent(profile.slug)}`, { headers: { Accept: 'application/json' } });
      if (response.ok) {
        const company = await response.json();
        profile.title = company.name;
        profile.description = `Acesse o ambiente exclusivo da ${company.name} na Atenva.`;
      }
    } catch { /* a tela de login continua disponível com a marca Atenva */ }
  }
  if (state.user || location.pathname !== entryPath || !profile.title) return;
  document.title = `${profile.title} · Atenva`;
  const title = document.querySelector('#login-title');
  const description = document.querySelector('#login-description');
  if (title) title.textContent = `Bem-vindo à ${profile.title}`;
  if (description) description.textContent = profile.description;
}

let csrfToken = '';
let passwordRecoveryController=null,passwordRecoveryPromise=null,authScreenRevision=0;
function passwordRecoveryScope(){return JSON.stringify([location.host,location.pathname,entryProfile()?.slug||'',authScreenRevision,state.user?.id||null,csrfToken]);}
function clearPasswordRecovery(){authScreenRevision++;passwordRecoveryController?.clear();for(const id of ['forgot-password-form','reset-password-form']){const form=document.querySelector('#'+id);if(form)form.hidden=true;}const success=document.querySelector('#login-success');if(success)success.hidden=true;}
function discardPasswordRecoveryOnPageHide(){
 if(state.user||document.querySelector('#login-screen')?.hidden)return;
 const active=['forgot-password-form','reset-password-form'].map(id=>document.querySelector('#'+id)).find(form=>form&&!form.hidden);if(!active)return;
 const email=active.querySelector('[name=email]')?.value||'';clearPasswordRecovery();const login=document.querySelector('#login-form');login.hidden=false;login.querySelector('[name=email]').value=email;login.querySelector('[name=password]').value='';
}
window.addEventListener('pagehide',discardPasswordRecoveryOnPageHide);
async function getPasswordRecovery(){
 if(!passwordRecoveryPromise)passwordRecoveryPromise=import('./assets/password-recovery.js').then(({createPasswordRecovery})=>passwordRecoveryController=createPasswordRecovery({document,api,getScope:passwordRecoveryScope,getCompanySlug:()=>entryProfile()?.slug||'',isAvailable:()=>!state.user&&!document.querySelector('#login-screen').hidden,
  onBack:email=>{showLogin();document.querySelector('#login-form input[name=email]').value=email;document.querySelector('#login-form input[name=password]').value='';document.querySelector('#login-form input[name=password]').focus();},
  onComplete:email=>{showLogin();document.querySelector('#login-form input[name=email]').value=email;document.querySelector('#login-form input[name=password]').value='';const success=document.querySelector('#login-success');success.textContent='Senha atualizada. Entre com sua nova senha.';success.hidden=false;document.querySelector('#login-form input[name=password]').focus();}
 })).catch(error=>{passwordRecoveryPromise=null;throw error;});
 return passwordRecoveryPromise;
}

const icons = {
  play:'<path d="m8 5 11 7-11 7z"/>',
  bag:'<path d="M5 7h14l2 14H3L5 7ZM8 7V5a4 4 0 0 1 8 0v2"/>',
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
  building: '<path d="M4 21V4h11v17M15 9h5v12M8 8h3M8 12h3M8 16h3M18 13h.01M18 17h.01M2 21h20"/>',
  text: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
  message: '<path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z"/>',
  pipeline: '<path d="M4 4v16M4 7h6a2 2 0 0 1 2 2v0a2 2 0 0 0 2 2h6M4 17h6a2 2 0 0 0 2-2v0a2 2 0 0 1 2-2h6"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  spark: '<path d="m12 3-1.7 4.3L6 9l4.3 1.7L12 15l1.7-4.3L18 9l-4.3-1.7zM5 16l-.8 2.2L2 19l2.2.8L5 22l.8-2.2L8 19l-2.2-.8zM19 14l-.8 2.2L16 17l2.2.8L19 20l.8-2.2L22 17l-2.2-.8z"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 5.5v14M8 7h8M8 11h6"/>',
  whatsapp: '<path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>',
  meta: '<path d="M3.2 15.8c1.8-6 4-9 6.1-9 3.2 0 4.7 10.4 7.8 10.4 1.7 0 3.1-2.1 3.7-4.3"/><path d="M20.8 8.2c-1.8 6-4 9-6.1 9-3.2 0-4.7-10.4-7.8-10.4-1.7 0-3.1 2.1-3.7 4.3"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3M8 22h8"/>',
  pie: '<path d="M21 12a9 9 0 1 1-9-9v9z"/><path d="M12 3a9 9 0 0 1 9 9h-9z"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  send: '<path d="m22 2-7 20-4-9-9-4zM22 2 11 13"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  trend: '<path d="m3 17 6-6 4 4 8-9M15 6h6v6"/>',
  money: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9h.01M17 15h.01M12 9v6M10 11h3a1 1 0 0 1 0 2h-3"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  bot: '<rect x="4" y="7" width="16" height="13" rx="3"/><path d="M12 3v4M8 12h.01M16 12h.01M8 16h8"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  paperclip: '<path d="m21.4 11.6-8.9 8.9a6 6 0 0 1-8.5-8.5l9.5-9.5a4 4 0 0 1 5.7 5.7l-9.5 9.5a2 2 0 0 1-2.8-2.8l8.8-8.8"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
  contact: '<rect x="2" y="4" width="20" height="16" rx="2"/><circle cx="8" cy="10" r="2"/><path d="M5 16v-1a3 3 0 0 1 6 0v1M15 9h4M15 13h4M15 17h2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>'
  ,calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>'
  ,chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'
  ,tag: '<path d="M20 12 12 20 4 12V4h8z"/><path d="M8 8h.01"/>'
  ,settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6 1.7 1.7 0 0 0 10 3v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/>'
  ,moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>'
  ,sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.66 6.34l1.41-1.41"/>'
  ,qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h.01"/>'
  ,refresh: '<path d="M20 11a8 8 0 1 0 2 5M20 4v7h-7"/>'
  ,link: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.1 1.1M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1"/>'
};

const iconTones = {
  home:'lime', whatsapp:'mint', message:'mint', phone:'mint', check:'mint', money:'lime', plus:'mint',
  chart:'sky', search:'sky', info:'sky', contacts:'sky', users:'sky', contact:'sky', link:'sky',
  send:'teal', paperclip:'teal', book:'teal', pipeline:'teal', settings:'teal', sliders:'mint',
  spark:'violet', bot:'violet', moon:'violet', trend:'violet', pie:'violet',
  calendar:'amber', clock:'amber', bell:'amber', sun:'amber', smile:'amber',
  mic:'rose', trash:'rose', tag:'peach', file:'peach', bag:'peach', meta:'sky',
  'padock-orders':'teal', 'padock-quotes':'peach', 'padock-clients':'sky',
  'padock-fiscal':'amber', 'padock-finance':'lime', 'padock-print':'violet'
};

function icon(name) {
  const tone = Object.hasOwn(iconTones,name) ? iconTones[name] : 'neutral';
  const frame = `viewBox="0 0 24 24" aria-hidden="true" data-ui-icon data-icon-tone="${tone}"`;
  if(name==='file')return `<svg ${frame} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>`;
  if(name==='whatsapp')return `<svg ${frame} fill="currentColor" stroke="none">${icons.whatsapp}</svg>`;
  return `<svg ${frame} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${padockIcons[name] || icons[name] || icons.info}</svg>`;
}

document.querySelectorAll('[data-icon]').forEach(element => { element.innerHTML = icon(element.dataset.icon); });

function applyTheme(theme) {
  const selected = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = selected;
  try{localStorage.setItem('atenva-theme',selected);}catch{}
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', selected === 'dark' ? '#0b1510' : '#efefe7');
  document.querySelectorAll('.theme-toggle').forEach(button => {
    const nextLabel = selected === 'dark' ? 'Ativar modo claro' : 'Ativar modo escuro';
    button.setAttribute('aria-label', nextLabel);
    button.setAttribute('title', nextLabel);
    button.innerHTML = icon(selected === 'dark' ? 'sun' : 'moon');
  });
}

const themeStorage={getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value)};
let themeSaveChain=Promise.resolve();
function saveUserTheme(theme) {
  const userId=state.user?.id;if(!userId)return;
  state.user.themePreference=theme;
  const revision=crypto.randomUUID();writeThemePreference(themeStorage,userId,theme,true,revision);
  themeSaveChain=themeSaveChain.catch(()=>{}).then(async()=>{
    if(state.user?.id!==userId)return;
    try{
      await api('/api/user/preferences/theme',{method:'PUT',body:{theme,user_id:userId},suppressSessionExpiry:true});
      const current=readThemePreference(themeStorage,userId);
      if(current?.revision===revision)writeThemePreference(themeStorage,userId,theme,false,revision);
    }catch{
      if(state.user?.id===userId)toast('Tema mantido neste navegador','A preferência será sincronizada quando a conexão retornar.','error');
    }
  });
}
window.addEventListener('online',()=>{const preference=readThemePreference(themeStorage,state.user?.id);if(preference?.pending)saveUserTheme(preference.theme);});

const textSizeOptions = {
  standard: { label: 'Padrão', zoom: 1, description: 'Tamanho original da plataforma' },
  large: { label: 'Grande', zoom: 1.12, description: 'Textos 12% maiores' },
  extra: { label: 'Muito grande', zoom: 1.22, description: 'Textos 22% maiores' },
  double: { label: '200%', zoom: 2, description: 'Textos com o dobro do tamanho' }
};

function textSizeStorageKey() {
  const identity = state.user?.id || state.user?.email || 'usuario';
  const company = state.user?.companyId || 'geral';
  return `atenva-text-size:${identity}:${company}`;
}

function applyTextSize(size = 'standard', persist = true) {
  const selected = textSizeOptions[size] ? size : 'standard';
  const zoom = textSizeOptions[selected].zoom;
  document.documentElement.style.setProperty('--text-scale', String(zoom));
  document.documentElement.dataset.textSize = selected;
  if (persist) localStorage.setItem(textSizeStorageKey(), selected);
}

function loadTextSizePreference() {
  applyTextSize(localStorage.getItem(textSizeStorageKey()) || 'standard', false);
}

function openTextSizeSettings() {
  const current = textSizeOptions[document.documentElement.dataset.textSize] ? document.documentElement.dataset.textSize : 'standard';
  const host = document.querySelector('#detail-modal-content');
  host.innerHTML = `<div class="modal-icon">${icon('settings')}</div><p class="overline">Acessibilidade</p><h2>Tamanho dos textos</h2><p class="text-size-intro">Escolha o tamanho mais confortável. A preferência fica salva para este usuário e perfil de empresa.</p><div class="text-size-options">${Object.entries(textSizeOptions).map(([key,option]) => `<button type="button" class="text-size-option ${key === current ? 'active' : ''}" data-text-size="${key}" aria-pressed="${key === current}"><span class="text-size-sample ${key}">Aa</span><span><strong>${option.label}</strong><small>${option.description}</small></span><i aria-hidden="true"></i></button>`).join('')}</div><div class="text-size-preview"><small>Prévia</small><strong>Assim ficará a leitura no sistema.</strong><p>Contatos, conversas, tarefas e métricas acompanham o tamanho escolhido.</p></div>`;
  host.querySelectorAll('[data-text-size]').forEach(button => button.addEventListener('click', () => {
    applyTextSize(button.dataset.textSize);
    host.querySelectorAll('[data-text-size]').forEach(option => { option.classList.toggle('active', option === button); option.setAttribute('aria-pressed', String(option === button)); });
    toast('Tamanho atualizado', `${textSizeOptions[button.dataset.textSize].label} foi aplicado ao sistema.`);
  }));
  openModal('detail-modal');
}

bindDisclosureMotion();
applyTheme(document.documentElement.dataset.theme);
applyEntryProfileBranding().catch(() => {});
document.querySelectorAll('.theme-toggle').forEach(button => button.addEventListener('click', () => {
  const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';applyTheme(theme);saveUserTheme(theme);
}));

let sessionRefreshPromise = null;

function companyRequestHeaders() {
  if (state.managementWorkspace) {
    const slug = state.user?.companySlug || managementSlug();
    return { 'X-Atenva-Workspace': 'management', ...(slug ? {'X-Atenva-Company': slug} : {'X-Atenva-Context': 'platform'}) };
  }
  if(isPlatformOperator(state.user)&&!hasActiveCompany(state.user))return {'X-Atenva-Context':'platform'};
  const slug = state.user?.companySlug || entryProfile()?.slug;
  return slug ? { 'X-Atenva-Company': slug } : {};
}

async function refreshSession() {
  if(typeof window!=='undefined')discardInitialAuth(window);
  if (!sessionRefreshPromise) {
    const scope = scopedPreference('session-refresh'), token = csrfToken;
    sessionRefreshPromise = recoverSession(timeoutMs => apiRequest('/api/auth/me', {timeoutMs, suppressSessionExpiry:true}), {timeouts:[20_000,35_000]})
      .then(payload => {
        if (scope !== scopedPreference('session-refresh') || token !== csrfToken) {
          throw Object.assign(new Error('A sessão mudou durante a atualização.'), { staleRequest: true });
        }
        csrfToken = payload.csrfToken;
        state.user = payload.user;
        return payload;
      })
      .finally(() => { sessionRefreshPromise = null; });
  }
  return sessionRefreshPromise;
}

function api(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  if(!['GET','HEAD'].includes(method))requestPool.intentReads?.clear();
  if(method!=='GET'&&state.view==='pipeline'){const scope=pipelineWriteScope(),finish=pipelineWrites.start(scope);pipelineLiveRevision++;return apiRequest(path,options).finally(()=>{finish();if(scope===pipelineWriteScope())pipelineLiveRevision++;});}
  if (method !== 'GET') return apiRequest(path, options);
  const headers = { ...companyRequestHeaders(), ...(options.headers || {}) };
  const readScope=()=>JSON.stringify([scopedPreference('api-read'),typeof csrfToken==='string'?csrfToken:'',state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),Boolean(state.user?.isPlatformAdmin),Boolean(state.user?.isPlatformOwner),state.user?.permissions]);
  const scope=readScope(),isReadCurrent=()=>scope===readScope(),stale=()=>Object.assign(new Error('O ambiente foi alterado.'),{staleRequest:true});
  const settle=promise=>Promise.resolve(promise).then(value=>{if(!isReadCurrent())throw stale();return value;},error=>{if(!isReadCurrent())throw stale();throw error;});
  const timeouts=workspaceReadTimeouts(path,options);
  const execute=signal=>recoverWorkspaceRead(async timeoutMs=>{
    if(!isReadCurrent())throw stale();
    try{const value=await apiRequest(path,{...options,headers,signal,timeoutMs,isReadCurrent});if(!isReadCurrent())throw stale();return value;}
    catch(error){if(!isReadCurrent())throw stale();throw error;}
  },{timeouts,signal});
  // Bypassing sharing or supplying cancellation does not disable recovery.
  if(options.signal||options.dedupe===false)return settle(execute(options.signal));
  const history=path.match(/^\/api\/conversations\/(\d+)\?message_limit=50$/),row=history?state.conversations.find(item=>Number(item.id)===Number(history[1])):null;
  const version=row?[row.last_message_id,row.unread_count,row.mode]:null;
  const key = workspaceReadKey(path,{headers,scope,timeouts,suppressSessionExpiry:options.suppressSessionExpiry,version});
  const read=()=>requestPool.read(key,execute,{maxAge:options.fresh||options.warmIntent&&workspaceIntentMaxAge(path)>0?0:Math.max(workspaceReadMaxAge(path),referenceReads.has(path)?15000:history?6000:0)});
  if(options.warmIntent&&requestPool.intentReads&&workspaceIntentMaxAge(path)>0)return settle(requestPool.intentReads.warm(key,read,{maxAge:workspaceIntentMaxAge(path)}));
  if(requestPool.intentReads&&typeof viewLoads!=='undefined'&&viewLoads.navigation?.()===navigationToken){const warmed=requestPool.intentReads.consume(key);if(warmed)return settle(warmed);}
  if(options.fresh)requestPool.intentReads?.discard(key);
  return settle(read());
}

async function apiRequest(path, options = {}) {
  const method = options.method || 'GET';
  if(typeof window!=='undefined'&&((path==='/api/auth/me'&&state.user)||(method!=='GET'&&(path.startsWith('/api/auth/')||path==='/api/public/register'||/^\/api\/invitations\/[^/]+\/accept$/.test(path)))))discardInitialAuth(window);
  if((method==='DELETE'&&/^\/api\/deals\/\d+$/.test(path))||(method==='POST'&&path==='/api/deals/bulk'&&options.body?.action==='delete'))options={...options,headers:{...options.headers,'Idempotency-Key':options.headers?.['Idempotency-Key']||crypto.randomUUID()}};
  if(method==='POST'&&path==='/api/deals/bulk'&&state.pipeline?.deals&&['stage','won','lost'].includes(options.body?.action)&&!options.body.workflow_versions){options={...options,headers:{...options.headers,'Idempotency-Key':options.headers?.['Idempotency-Key']||crypto.randomUUID()},body:{...options.body,workflow_versions:Object.fromEntries(options.body.ids.map(id=>{const deal=state.pipeline.deals.find(d=>d.id===id);if(!deal?.workflow_uuid||!Number.isSafeInteger(Number(deal.workflow_version)))throw new Error('Atualize a lista de negócios antes de mover.');return [id,`${deal.workflow_uuid}:${deal.workflow_version}`];}))}};}
  const workflowMutation=method==='PATCH'&&path.match(/^\/api\/deals\/(\d+)$/);
  if(workflowMutation&&options.body&&typeof options.body==='object'&&(options.body.stage_id||options.body.status)&&!options.body.workflow_expected_version){
    const context=workflowContext(),prepared=await prepareWorkflowMutation(Number(workflowMutation[1]),options.body);if(!context.isCurrent())throw Object.assign(new Error('A sessão foi alterada.'),{staleRequest:true});options={...options,body:prepared,headers:{...options.headers,'Idempotency-Key':options.headers?.['Idempotency-Key']||crypto.randomUUID()}};
  }
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),Number(options.timeoutMs)||12_000);
  const {timeoutMs,dedupe,fresh,warmIntent,isReadCurrent,_authRetried=false,suppressSessionExpiry=false,onProviderAccepted,...fetchOptions}=options;
  const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
  const initialUser=state.user,initialCsrf=csrfToken;
  const handoff=state.managementWorkspace||typeof window==='undefined'?null:takeInitialAuthResponse({target:window,path,method,headers:options.headers,user:state.user,signal,isCurrent:()=>state.user===initialUser&&csrfToken===initialCsrf});
  let response;
  let payload;
  let status;
  try{response=await(handoff?handoff.response:fetch(path, {
    ...fetchOptions,
    credentials:'same-origin',
    signal,
    headers: { 'Content-Type': 'application/json', ...companyRequestHeaders(), ...(csrfToken && !['GET', 'HEAD'].includes(method) ? { 'X-CSRF-Token': csrfToken } : {}), ...(options.headers || {}) },
    body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body
  }));status=response.status;if(onProviderAccepted&&response.headers.get('content-type')?.startsWith('application/x-ndjson'))({payload,status}=await readMessageSendProgress(response.body,onProviderAccepted));else payload=await response.json().catch(()=>null);handoff?.assertCurrent();if(status>=200&&status<300&&!payload)throw Object.assign(new Error('O servidor retornou uma resposta incompleta.'),{status:502});}catch(error){if(error.name==='AbortError' && !options.signal?.aborted){const timeoutError=new Error('A conexão demorou demais. Tente novamente.');timeoutError.status=408;throw timeoutError;}throw error;}finally{clearTimeout(timeout);handoff?.release();}
  options.signal?.throwIfAborted();
  if(isReadCurrent&&!isReadCurrent())throw Object.assign(new Error('O ambiente foi alterado.'),{staleRequest:true});
  if (response.status === 401 && !suppressSessionExpiry && path !== '/api/auth/login' && path !== '/api/auth/me') {
    if (!_authRetried) {
      try {
        await refreshSession();
        return apiRequest(path, { ...options, _authRetried: true });
      } catch (refreshError) {
        // A timeout or provider outage does not revoke the authenticated session.
        if (![401,403].includes(refreshError.status)) throw refreshError;
      }
    }
    const error = new Error('Sua sessão expirou. Entre novamente para continuar.');
    error.status = 401;
    error.sessionExpired = true;
    showLogin(error.message);
    throw error;
  }
  if (status<200 || status>=300) {
    const error = new Error(payload?.error || `Erro ${status}`);
    error.status = status;
    error.code = payload?.code;
    if (state.managementWorkspace && state.user && error.code === 'MANAGEMENT_ACCESS_REQUIRED') showLogin(error.message);
    error.retryable = payload?.retryable;
    const retryAfter=response.headers.get('Retry-After');
    error.retryAfterMs=retryAfter?(Number.isFinite(Number(retryAfter))?Number(retryAfter)*1000:Math.max(0,Date.parse(retryAfter)-Date.now())):0;
    throw error;
  }
  if(!['GET','HEAD'].includes(method)){invalidateViewData(path);if(state.user&&/^\/api\/tasks(?:\/|$)/.test(path))queueMicrotask(()=>refreshNotifications(false));}
  return payload;
}

function showLogin(message = '') {
  inboxComposerBinding?.destroy();inboxComposerBinding=null;clearInboxDraftStorage();messageDrafts.clear();replyTargets.clear();
  clearPasswordRecovery();
  if(typeof window!=='undefined')discardInitialAuth(window);
  resetCompanyScopedState();
  clearInterval(scheduledMessageHeartbeat);scheduledMessageHeartbeat=null;
  state.user = null;
  csrfToken = '';
  document.documentElement.style.setProperty('--text-scale', '1');
  document.querySelector('#app-boot').hidden = true;
  document.querySelector('#app-shell').hidden = true;
  document.querySelector('#login-screen').hidden = false;
  document.querySelector('#invite-accept-form').hidden = true;
  document.querySelector('#register-form').hidden = true;
  document.querySelector('#login-form').hidden = false;
  const errorBox = document.querySelector('#login-error');
  errorBox.textContent = message;
  errorBox.hidden = !message;
  document.querySelector('#login-form input[name=email]').focus();
}

let padockWorkspace;
function configurePadockNavigation(user){
 const enabled=user?.companySlug==='padock-camiseteria';
 document.body.classList.toggle('is-padock',enabled);
 document.querySelectorAll('.padock-nav').forEach(el=>el.hidden=!enabled);
 const tourLabel=document.querySelector('#system-tour-button span');if(tourLabel){tourLabel.dataset.originalLabel ||= tourLabel.textContent;tourLabel.textContent=enabled?'Tour da Padock':tourLabel.dataset.originalLabel;}
 for(const [view,label] of [['inbox','WhatsApp'],['pipeline','CRM']]){
  const span=document.querySelector(`.nav-item[data-view="${view}"] span`);
  if(span){span.dataset.originalLabel ||= span.textContent;span.textContent=enabled?label:span.dataset.originalLabel;}
 }
 for(const view of ['contacts','meta-ads','email','pipeline','qualification','forms','automations','tasks']){
  const button=document.querySelector(`.nav-item[data-view="${view}"]`);if(button)button.hidden=enabled;
 }
 if(!enabled){padockWorkspace?.close();document.querySelectorAll('.padock-workspace').forEach(el=>el.classList.remove('padock-workspace'));}
}
async function renderPadock(view){
 const context=lazyWorkspaceContext(view);
 if(!padockWorkspace){
  const {createPadockWorkspace}=await import('./assets/padock-workspace.js');
  if(!context.isCurrent())return;
  padockWorkspace ||= createPadockWorkspace({api,toast,icon,navigate,getUser:()=>state.user,isCurrent:view=>state.view===view});
 }
 if(context.isCurrent())return padockWorkspace.render(view);
}

function syncCompanyAddress(user = state.user) {
  if (state.managementWorkspace) {
    const slug = String(user?.companySlug || '');
    const path = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? `${managementRoot}/${slug}` : managementRoot;
    if (location.pathname !== path) history.replaceState({}, '', path + location.search + location.hash);
    return;
  }
  if(isPlatformOperator(user)&&!hasActiveCompany(user)){
    if(location.pathname!=='/')history.replaceState({},'',`/${location.search}${location.hash}`);
    return;
  }
  const slug = String(user?.companySlug || '');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return;
  const profile = entryProfile();
  if (profile?.subdomain && profile.slug === slug) return;
  const path = `/${slug}`;
  if (location.pathname !== path) history.replaceState({}, '', `${path}${location.search}${location.hash}`);
}

function showApp(user,{switchingCompany=false}={}) {
  clearPasswordRecovery();
  inboxPolling.activity();
  state.user = user;
  const appScope=scopedPreference('app-session');
  const bootstrapIdentity=()=>JSON.stringify([scopedPreference('workspace-bootstrap'),csrfToken,state.user?.companySlug,state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),Boolean(state.user?.isPlatformAdmin),Boolean(state.user?.isPlatformOwner),state.user?.permissions]);
  const bootstrapScope=bootstrapIdentity();
  const hasCompany=hasActiveCompany(user),platform=isPlatformOperator(user);
  const isCurrent=()=>state.user===user&&appScope===scopedPreference('app-session')&&bootstrapScope===bootstrapIdentity();
  const startup=hasCompany&&!state.managementWorkspace?createWorkspaceBootstrapReads({load:async()=>{
    if(switchingCompany)await new Promise(resolve=>setTimeout(resolve,0));
    if(!isCurrent())throw Object.assign(new Error('O ambiente foi alterado.'),{staleRequest:true});
    return api('/api/workspace/bootstrap',{timeoutMs:20000});
  },userId:user.id,companyId:user.companyId,isCurrent}):null;
  document.querySelectorAll('.nav-item').forEach(button=>{button.hidden=false;});
  configurePadockNavigation(user);
  document.querySelector('[data-view="content-approval"]').hidden = user.companySlug !== CONTENT_APPROVAL_COMPANY_SLUG;
  syncCompanyAddress(user);
  applyCompanyBrand(user);
  document.querySelector('#app-boot').hidden = true;
  loadTextSizePreference();
  document.querySelector('#login-screen').hidden = true;
  document.querySelector('#app-shell').hidden = false;
  state.sidebarExpanded = state.managementWorkspace;
  applySidebarState();
  const role = state.managementWorkspace ? 'Onboarding Manager' : platform ? 'Administrador da Plataforma' : { admin: 'Administrador', manager: 'Gestor', agent: 'Atendente' }[user.role] || user.role;
  document.querySelector('#profile-name').textContent=user.companyName||(platform?'Administração Atenva':'Empresa');
  const companyIdentity=document.querySelector('#profile-company-avatar');companyIdentity.innerHTML=companyAvatar({name:user.companyName||(platform?'Atenva':'Empresa'),logo_url:user.companyLogoUrl},escapeHtml);bindCompanyAvatarFallbacks(companyIdentity);
  document.querySelector('#sidebar-user-name').textContent = user.name;
  document.querySelector('#sidebar-user-role').textContent = role;
  document.querySelector('#sidebar-user-avatar').textContent = initials(user.name);
  document.querySelector('#profile-role').textContent = platform ? 'Administração da plataforma' : 'Perfil atual';
  document.querySelector('#profile-context-label').textContent = platform ? 'Contas de clientes' : 'Perfil da empresa';
  document.querySelectorAll('.admin-only').forEach(element => { element.hidden = !(hasCompany&&(user.role === 'admin' || ['owner','admin'].includes(user.companyRole))); });
  document.querySelectorAll('.account-settings-only').forEach(element=>{element.hidden=Boolean(state.managementWorkspace)||!canOpenAccountSettings(user);});
  document.querySelectorAll('.platform-only').forEach(element=>{element.hidden=!platform;});
  document.querySelectorAll('.company-support-only').forEach(element=>{element.hidden=!hasCompany;});
  document.querySelectorAll('.nav-item').forEach(button=>{if(isAgentKnowledgeView(button.dataset.view))button.hidden=button.hidden||!canAccessAgentKnowledge(user,button.dataset.view);});
  if(!hasCompany)document.querySelectorAll('.nav-item').forEach(button=>{button.hidden=button.dataset.view!=='platform-administration';});
  document.querySelectorAll('[data-nav-group]').forEach(group=>{
    group.hidden=!hasCompany&&!(state.managementWorkspace&&group.dataset.navGroup==='main');
    const label=group.previousElementSibling;
    if(label?.classList.contains('nav-label'))label.hidden=!hasCompany;
  });
  document.querySelector('.notification-wrap').hidden=!hasCompany;
  document.querySelector('#new-company-button').hidden = !platform;
  document.querySelector('#add-organization-button').hidden = Boolean(state.managementWorkspace)||!hasCompany||!['owner','admin'].includes(user.companyRole);
  if(state.managementWorkspace)document.querySelector('.nav-item[data-view="tasks"]').hidden=false;
  else sidebarOrderController?.load(user,()=>startup?startup.read('/api/user/preferences/sidebar-order'):api('/api/user/preferences/sidebar-order'));
  applyPermissionControls(document,user);
  document.querySelector('#organize-sidebar').hidden=!hasCompany||!canUse(user,'menu.organize');
  document.querySelector('#eyebrow').textContent = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }).format(new Date());
  loadCompanySwitcher(()=>startup?startup.read('/api/companies'):api('/api/companies'));
  if(startup){
    if(canAccessAgentKnowledge(user,'agent'))startup.read('/api/agent/config').then(config=>{if(state.user!==user||appScope!==scopedPreference('app-session'))return;state.agentConfig=config;updateAgentNavigation(config);}).catch(()=>{});
    refreshNotifications(false,()=>startup.read('/api/notifications/summary'));
    void loadHealth(()=>startup.read('/api/notifications/summary'));
  }
  clearInterval(scheduledMessageHeartbeat);
  scheduledMessageHeartbeat=null;
}

function updateAgentNavigation(config) {
 document.querySelector('#agent-nav-name').textContent=`Agente ${config.name}`;
 const badge=document.querySelector('[data-view="agent"] em');
 if(badge)badge.textContent=Number(config.autonomy_level)>0?'Habilitado':'Desativado';
}

function applyCompanyBrand(user=state.user){
  document.title = state.managementWorkspace ? 'Atenva Gestão' : user?.companyName ? `${user.companyName} · Atenva` : defaultDocumentTitle;
  const root=document.documentElement;const primary=(!state.managementWorkspace&&user?.companyPrimaryColor)||'#103923';const accent=(!state.managementWorkspace&&user?.companyAccentColor)||'#a8ee32';
  root.style.setProperty('--green-950',primary);root.style.setProperty('--lime',accent);
  const defaultBrandSrc=(document.querySelector('link[data-default-brand]')||document.querySelector('link[rel="icon"]'))?.getAttribute?.('href')||'/assets/atenva-mark-green.png';
  const src=state.managementWorkspace||!user?.companyLogoUrl||['/assets/atenva-mark-green.png','/assets/atenva-mark-green.webp'].includes(user.companyLogoUrl)?defaultBrandSrc:user.companyLogoUrl;
  document.querySelectorAll('.brand-mark-image').forEach(image=>{if(image.getAttribute('src')!==src)image.src=src;});
  const preference=readThemePreference(themeStorage,user?.id);
  const mode=preferredTheme(user,preference,matchMedia('(prefers-color-scheme: dark)').matches);applyTheme(mode);
  if(preference?.pending)saveUserTheme(preference.theme);else if(user?.themePreference)writeThemePreference(themeStorage,user.id,mode,false);
}

let notificationFilter='all',notificationVersion=0;
const noticeKinds={conversation:'Conversas',task:'Tarefas',meeting:'Reuniões',integration:'Integrações'};
function notificationItem({iconName='info',title,text,view,conversationId='',tone='',kind='integration',dueAt='',taskId='',status=''}) {
  return `<button type="button" class="notification-item ${tone}" data-notification-view="${escapeHtml(view)}" data-notification-kind="${kind}" ${conversationId?`data-notification-conversation="${Number(conversationId)}"`:''} ${dueAt?`data-notification-date="${escapeHtml(dueAt)}"`:''} ${taskId?`data-notification-task="${escapeHtml(taskId)}"`:''}><span class="notification-item-icon">${icon(iconName)}</span><span><span class="notice-tags"><span class="notice-tag ${kind}">${noticeKinds[kind]}</span>${status?`<span class="notice-tag ${tone==='urgent'?'late':'soon'}">${escapeHtml(status)}</span>`:''}</span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(text)}</small></span>${icon('chevron')}</button>`;
}
function paintNotifications(items,pendingCount,loading=false,syncError=false){
 const badge=document.querySelector('#notification-badge'),list=document.querySelector('#notification-list'),tasksBadge=document.querySelector('#nav-task-pending');
 badge.hidden=!items.length;badge.textContent=items.length>9?'9+':String(items.length);badge.classList.toggle('has-count',Boolean(items.length));
 tasksBadge.hidden=!pendingCount;tasksBadge.textContent=pendingCount>99?'99+':String(pendingCount);
 if(document.querySelector('#notification-panel').hidden)return;
 const selected=notificationFilter==='all'?items:items.filter(item=>item.kind===notificationFilter);
 list.innerHTML=`<div class="notice-filters" role="group" aria-label="Filtrar avisos">${[['all','Todos'],...Object.entries(noticeKinds)].map(([key,label])=>`<button type="button" data-notice-filter="${key}" aria-pressed="${notificationFilter===key}">${label}<b>${key==='all'?items.length:items.filter(item=>item.kind===key).length}</b></button>`).join('')}</div>${loading?'<p class="notice-sync" role="status">Verificando próximas reuniões…</p>':''}${syncError?'<p class="notice-sync" role="status">Não foi possível atualizar as reuniões. Os avisos de tarefas continuam disponíveis.</p>':''}${selected.length?selected.map(notificationItem).join(''):`<div class="notification-empty">${icon('check')}<strong>${notificationFilter==='all'?'Tudo em dia':'Nenhum aviso nesta categoria'}</strong><span>Os avisos incluem tarefas com prazo e reuniões nas próximas 24 horas.</span></div>`}`;
 list.querySelectorAll('[data-notice-filter]').forEach(button=>button.onclick=()=>{notificationFilter=button.dataset.noticeFilter;paintNotifications(items,pendingCount,loading,syncError);});
 list.querySelectorAll('[data-notification-view]').forEach(button=>button.onclick=async()=>{
   closeNotifications();
   if(button.dataset.notificationView==='tasks'){
     state.taskView=button.dataset.notificationKind==='meeting'?'day':'list';state.taskListAllDates=true;
     if(button.dataset.notificationDate)state.taskCalendarDate=dateFromUtc(button.dataset.notificationDate);
   }
   await navigate(button.dataset.notificationView,button.dataset.notificationConversation?Number(button.dataset.notificationConversation):undefined,{force:true});
 });
}
async function refreshNotifications(renderPanel=true,readSummary=()=>api('/api/notifications/summary')){
  if(state.managementWorkspace)return;
 if(!state.user)return;
 const version=++notificationVersion,scope=scopedPreference('notifications');
 const valid=()=>version===notificationVersion&&scope===scopedPreference('notifications');

 if(renderPanel)document.querySelector('#notification-list').innerHTML='<p class="notification-loading">Carregando avisos…</p>';
 try{
   const summary=await readSummary();const {google,inbox:inboxNotices}=summary;const health={whatsappReachable:summary.whatsapp.reachable,whatsappConnected:summary.whatsapp.connected};
   if(!valid())return;
   const base=[],unread=inboxNotices.conversations,shown=unread.slice(0,4);
   (summary.workflow||[]).forEach(item=>base.push({iconName:'clock',title:item.title,text:item.description,view:'pipeline',kind:'integration',tone:item.severity==='danger'?'urgent':''}));
   const preview=text=>({'[unsupported]':'Mensagem em formato ainda não disponível','[image]':'Imagem recebida','[sticker]':'Figurinha recebida'})[text]||text||'Nova conversa';
   shown.forEach(item=>base.push({iconName:'whatsapp',title:item.name,text:`${item.unread_count} mensagem${Number(item.unread_count)===1?'':'s'} não lida${Number(item.unread_count)===1?'':'s'} · ${preview(item.last_message)}`,view:'inbox',conversationId:item.id,kind:'conversation'}));
   const extra=Math.max(0,Number(inboxNotices.total||0)-shown.length);if(extra)base.push({iconName:'whatsapp',title:`Mais ${extra} conversa${extra===1?'':'s'} não lida${extra===1?'':'s'}`,text:'Abra a caixa de entrada para revisar.',view:'inbox',kind:'conversation'});
   if(!health.whatsappReachable)base.push({iconName:'whatsapp',title:'WhatsApp indisponível',text:'Revise a conexão do WhatsApp.',view:'meta',tone:'urgent',kind:'integration'});
   else if(!health.whatsappConnected)base.push({iconName:'link',title:'WhatsApp ainda não conectado',text:'Confira a integração para receber as mensagens.',view:'meta',kind:'integration'});
   if(google.configured&&!google.connected)base.push({iconName:'calendar',title:'Google Agenda desconectado',text:'Conecte a agenda para acompanhar suas reuniões.',view:'meta',kind:'integration'});
   const convert=items=>items.map(item=>({iconName:item.kind==='meeting'?'calendar':'check',title:item.title,text:item.overdue?`Prazo vencido ${relativeTime(item.due_at)}`:item.ongoing?'Compromisso em andamento':`Começa ou vence ${relativeTime(item.due_at)}`,view:'tasks',kind:item.kind,dueAt:item.due_at,taskId:item.kind==='task'?item.id:'',tone:item.overdue?'urgent':'',status:item.overdue?'Vencida':item.ongoing?'Em andamento':'Próximas 24h'}));
   const preliminary=summary.agenda.items;
   const syncCalendar=google.connected!==false;
   paintNotifications([...convert(preliminary),...base],summary.agenda.pending_count,syncCalendar);
   if(!syncCalendar)return;
   const result=await api('/api/notifications/agenda',{timeoutMs:20000,suppressSessionExpiry:true}).catch(()=>null);if(!valid())return;
   paintNotifications([...convert(result?.items||preliminary),...base],result?.pending_count??summary.agenda.pending_count,false,Boolean(result?.sync_error||!result));
 }catch(error){if(!error.staleRequest&&valid()&&renderPanel)document.querySelector('#notification-list').innerHTML=`<div class="notification-empty error">${icon('info')}<strong>Não foi possível carregar</strong><span>${escapeHtml(error.message)}</span></div>`;}
}

function closeNotifications() {
  const panel = document.querySelector('#notification-panel'); const button = document.querySelector('#notification-button');
  panel.hidden = true; button.setAttribute('aria-expanded', 'false');
}

document.querySelector('#notification-button').addEventListener('click', async event => {
  event.stopPropagation(); const panel = document.querySelector('#notification-panel'); const opening = panel.hidden;
  panel.hidden = !opening; event.currentTarget.setAttribute('aria-expanded', String(opening));
  if (opening) await refreshNotifications(true);
});
document.querySelector('#close-notifications').addEventListener('click', closeNotifications);
document.querySelector('#notification-panel').addEventListener('click', event => event.stopPropagation());
document.addEventListener('click', event => { if (!event.target.closest('.notification-wrap')) closeNotifications(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeNotifications(); });

let companySelectionWrite = Promise.resolve();
let companySwitchInProgress = false;

async function enterPlatformContext({repaint=true}={}){
  if(!isPlatformOperator(state.user))throw new Error('Acesso exclusivo da Administração Atenva.');
  if(!hasActiveCompany(state.user))return;
  if(companySwitchInProgress)throw new Error('Aguarde a troca de organização em andamento.');
  const userId=state.user.id,sessionToken=csrfToken,companyId=state.user.companyId;
  companySwitchInProgress=true;invalidateAgentChannelVisit();
  try{
    const path='/api/platform/context';
    const session=await api(path,repaint?{dedupe:false,suppressSessionExpiry:true}:{method:'POST',body:{},suppressSessionExpiry:true});
    if(state.user?.id!==userId||state.user?.companyId!==companyId||csrfToken!==sessionToken)throw Object.assign(new Error('A sessão mudou durante a troca.'),{staleRequest:true});
    if(!isPlatformOperator(session.user)||hasActiveCompany(session.user)||session.csrfToken!==sessionToken)throw new Error('Não foi possível confirmar o contexto da plataforma.');
    resetCompanyScopedState();
    state.view='platform-administration';
    if(repaint){
      showApp(session.user,{switchingCompany:true});
      saveCompanySelection(path,companyRequestHeaders(),userId,sessionToken,null);
    }else state.user=session.user;
    closeProfilePopover();
  }finally{companySwitchInProgress=false;}
}

async function activatePlatformCompany(companyId){
  if(!isPlatformOperator(state.user)||companySwitchInProgress)return;
  if(state.view==='deal'&&dealWorkspaceController&&!dealWorkspaceController.canLeave())return;
  const userId=state.user.id,sessionToken=csrfToken,previousCompany=state.user.companyId;
  companySwitchInProgress=true;invalidateAgentChannelVisit();
  const path=`/api/companies/${Number(companyId)}/activate`;
  const view=state.managementWorkspace?'tasks':'overview';
  try{
    const session=await api(path,{dedupe:false,suppressSessionExpiry:true});
    if(state.user?.id!==userId||state.user?.companyId!==previousCompany||csrfToken!==sessionToken)throw Object.assign(new Error('A sessão mudou durante a troca.'),{staleRequest:true});
    if(session.user?.id!==userId||Number(session.user?.companyId)!==Number(companyId)||session.csrfToken!==sessionToken)throw new Error('Não foi possível confirmar a organização selecionada.');
    resetCompanyScopedState();
    state.view=view;
    showApp(session.user,{switchingCompany:true});
    closeProfilePopover();
  }finally{companySwitchInProgress=false;}
  const opening=navigate(view);
  saveCompanySelection(path,companyRequestHeaders(),userId,sessionToken,state.user.companyId);
  await opening;
}

function saveCompanySelection(path, headers, userId, sessionToken, companyId=state.user?.companyId) {
  companySelectionWrite = companySelectionWrite.catch(() => {}).then(async () => {
    // Give the confirmed workspace's first read priority over remembering it.
    await new Promise(resolve=>setTimeout(resolve,0));
    const isCurrent = () => state.user?.id === userId && csrfToken === sessionToken && (state.user.companyId??null) === companyId;
    if (!isCurrent()) return;
    try {
      await apiRequest(path, { method: 'POST', headers:{'X-Atenva-Company':'','X-Atenva-Context':'',...headers,'X-CSRF-Token':sessionToken}, body: {}, keepalive: true, timeoutMs: 45000, suppressSessionExpiry: true });
    } catch {
      if (isCurrent()) {
        toast('Perfil aberto', 'Não foi possível salvar este perfil como o último acessado.', 'error');
      }
    }
  });
}

let companySwitcherRead=0;
async function loadCompanySwitcher(read=()=>api('/api/companies'),{background=false}={}) {
  const host=document.querySelector('#company-switcher');
  const authority=()=>JSON.stringify([state.user?.id,state.user?.companyId,csrfToken,state.user?.role,state.user?.companyRole,state.user?.isPlatformAdmin,state.user?.isPlatformOwner,state.user?.isMaster,state.user?.permissions]);
  const load=++companySwitcherRead,identity=authority(),isCurrent=()=>Boolean(state.user)&&load===companySwitcherRead&&identity===authority();
  if(!state.user){host.innerHTML='';return;}
  const keepVisible=background&&Boolean(host.querySelector?.('[data-company-switch]'));
  if(!keepVisible)host.innerHTML='<small>Empresas ativas</small><p role="status">Carregando empresas…</p>';
  host.setAttribute?.('aria-busy','true');
  try {
    const companies=await read();
    if(!isCurrent())return;
    if(!Array.isArray(companies))throw new Error('Catálogo de empresas indisponível.');
    state.companies=companies;
    const active = state.companies.find(company => Number(company.id) === Number(state.user?.companyId));
    if (active) {
      document.querySelector('#profile-name').textContent = active.name;
      const avatar=document.querySelector('#profile-company-avatar');avatar.innerHTML=companyAvatar(active,escapeHtml);bindCompanyAvatarFallbacks(avatar);
    }
    const activeCompanies=state.companies.filter(company=>company.status==='active'||company.status==='trial'&&(!company.trial_ends_at||Date.parse(company.trial_ends_at)>Date.now()));
    host.innerHTML = `<small>Empresas ativas</small>${activeCompanies.map(company => `<button type="button" class="company-option ${Number(company.id) === Number(state.user?.companyId) ? 'active' : ''}" data-company-switch="${company.id}"><span class="company-switch-avatar">${companyAvatar(company,escapeHtml)}</span><strong>${escapeHtml(company.name)}</strong>${Number(company.id) === Number(state.user?.companyId) ? '<em>Atual</em>' : ''}</button>`).join('')||'<p>Nenhuma empresa ativa disponível.</p>'}`;
    bindCompanyAvatarFallbacks(host);
    host.querySelectorAll('[data-company-switch]').forEach(button => button.addEventListener('click', async event => {
      event.stopPropagation();
      if (!state.user || companySwitchInProgress) return;
      const companyId = Number(button.dataset.companySwitch);
      if (companyId === Number(state.user?.companyId)) {
        syncCompanyAddress(state.user);
        closeProfilePopover();
        return;
      }
      if(isPlatformOperator(state.user)){
        button.disabled=true;
        try{await activatePlatformCompany(companyId);}catch(error){if(!error.staleRequest)toast('Não foi possível abrir a organização',error.message,'error');}
        finally{button.disabled=false;}
        return;
      }
      button.disabled=true;button.setAttribute('aria-busy','true');
      try{await activateMemberCompany(companyId);}
      finally{button.disabled=false;button.removeAttribute('aria-busy');}
    }));
  }
  catch {if(isCurrent()&&!keepVisible)host.innerHTML='<p role="status">Não foi possível carregar as empresas.</p>';}
  finally{if(isCurrent())host.removeAttribute?.('aria-busy');}
}

async function activateMemberCompany(companyId){
 if(!state.user||companySwitchInProgress)return false;
 if(isPlatformOperator(state.user)){await activatePlatformCompany(companyId);return true;}
 if(state.view==='deal'&&dealWorkspaceController&&!dealWorkspaceController.canLeave())return false;
 const userId=state.user.id,previousCompanyId=state.user.companyId,sessionToken=csrfToken;
 const headers={...companyRequestHeaders(),'X-CSRF-Token':sessionToken};
 const path=`/api/companies/${Number(companyId)}/activate`;
 const isSourceCurrent=()=>state.user?.id===userId&&state.user?.companyId===previousCompanyId&&csrfToken===sessionToken;
 companySwitchInProgress=true;invalidateAgentChannelVisit();
 let session;
 try{
  session=await api(path,{headers,dedupe:false,suppressSessionExpiry:true});
  if(!isSourceCurrent())return false;
  if(Number(session.user?.companyId)!==Number(companyId)||session.user?.id!==userId||session.csrfToken!==sessionToken)throw new Error('A sessão mudou durante a troca de perfil.');
 }catch(error){
  if(isSourceCurrent())toast('Não foi possível trocar o perfil',error.message,'error');
  return false;
 }finally{companySwitchInProgress=false;}
 resetCompanyScopedState();
 showApp(session.user,{switchingCompany:true});
 closeProfilePopover();
 toast('Perfil trocado',`Você está no perfil ${session.user.companyName||'selecionado'}.`);
 void navigate(state.view||'overview');
 saveCompanySelection(path,companyRequestHeaders(),userId,sessionToken,session.user.companyId);
 return true;
}

async function applyEntryProfile() {
  if (state.managementWorkspace) return;
  const profile = entryProfile();
  if(state.user&&isPlatformOperator(state.user)&&!profile&&hasActiveCompany(state.user)){
    await enterPlatformContext({repaint:false});
    return;
  }
  if (!state.user || !profile || profile.slug === state.user.companySlug) return;
  const companies = state.companies.length ? state.companies : await api('/api/companies');
  const target = profile ? companies.find(company => company.slug === profile.slug) : companies.find(company => Number(company.id) === Number(state.user.companyId));
  if (profile && !target) throw Object.assign(new Error('Você não possui acesso à empresa deste endereço.'), { status: 403 });
  if (!target || Number(target.id) === Number(state.user.companyId)) return;
  if(state.view==='deal'&&dealWorkspaceController&&!dealWorkspaceController.canLeave())return;
  const userId=state.user.id,sessionToken=csrfToken;
  const session=await api(`/api/companies/${target.id}/activate`,{method:'POST',body:{}});
  if(state.user?.id!==userId||csrfToken!==sessionToken)throw Object.assign(new Error('A sessão mudou durante a troca.'),{staleRequest:true});
  if(session.user?.id!==userId||Number(session.user?.companyId)!==Number(target.id)||session.csrfToken!==sessionToken)throw new Error('Não foi possível confirmar a organização deste endereço.');
  csrfToken = session.csrfToken;
  resetCompanyScopedState();
  state.user = session.user;
}

const moneyFormats={standard:new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'standard',maximumFractionDigits:0}),compact:new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',notation:'compact',maximumFractionDigits:0})};
const relativeTimeFormat=new Intl.RelativeTimeFormat('pt-BR',{numeric:'auto'});
function money(cents = 0, compact = false) {
  return moneyFormats[compact?'compact':'standard'].format(cents/100);
}
function relativeTime(date) {
  if (!date) return '—';
  const seconds = Math.round((dateFromUtc(date).getTime() - Date.now()) / 1000);
  const units = [[86400, 'day'], [3600, 'hour'], [60, 'minute']];
  for (const [amount, unit] of units) if (Math.abs(seconds) >= amount) return relativeTimeFormat.format(Math.round(seconds / amount), unit);
  return 'agora';
}

function initials(name = '') {
  return String(name || '').match(/[\p{L}\p{N}]+/gu)?.slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'WA';
}
function contactDisplayName(contact = {}) {
  const name = contactName(contact);
  if (/[\p{L}\p{N}]/u.test(name)) return name;
  const digits = String(contact.phone || '').replace(/\D/g, '');
  return digits ? `Contato • ${digits.slice(-4)}` : 'Contato do WhatsApp';
}
function syncContactIdentity(conversation){
 if(Number(state.selectedConversation?.id)!==Number(conversation.id))return;
 const panel=document.querySelector('#contact-detail');if(!panel)return;
 const profile=panel.querySelector('.detail-profile');
 if(profile){const name=profile.querySelector('h3'),company=profile.querySelector('p'),avatar=profile.querySelector('.contact-avatar');if(name)name.textContent=contactDisplayName(conversation);if(company)company.textContent=conversation.company||'Sem empresa informada';if(avatar&&(avatar.getAttribute('aria-label')!==contactDisplayName(conversation)||(avatar.querySelector('img')?.getAttribute('src')||'')!==(conversation.profile_picture_url||'')))avatar.outerHTML=contactAvatar(conversation);}
 const fields=panel.querySelectorAll('#contact-detail-values .detail-field strong');
 const personal=parseJson(conversation.custom_fields);
 for(const [index,value] of [conversation.channel==='instagram'||String(conversation.phone||'').startsWith('instagram:')?'Instagram Direct':/^(?:manual:|import:|meta-lead:)/.test(String(conversation.phone||''))?'':conversation.phone,conversation.email,conversation.social??personal.social,conversation.job_title??personal.job_title,conversation.address??personal.address??conversation.location].entries())if(fields[index])fields[index].textContent=value||'Não informado';
 const companySummary=panel.querySelector('[data-contact-company-summary]');if(companySummary){const key=JSON.stringify(conversation.company_record||conversation.company||null);if(companySummary.dataset.recordKey!==key){companySummary.innerHTML=contactCompanySummaryMarkup(conversation);companySummary.dataset.recordKey=key;}}
 const form=panel.querySelector('#contact-side-form');
 if(form?.hidden)for(const key of ['name','company','phone','email','segment','location','profile_picture_url'])if(form.elements[key])form.elements[key].value=conversation[key]||'';
}
function contactAvatar(contact, className='conversation-avatar') {
  const name = contactDisplayName(contact || {});
  const identity = String(contact?.phone || contact?.id || name);
  const tone = [...identity].reduce((value, character) => (value * 31 + character.codePointAt(0)) % 6, 0);
  let image = '';
  try { const url = new URL(String(contact?.profile_picture_url || '')); if (url.protocol === 'https:' && !url.username && !url.password) image = url.href; } catch {}
  const demoPortrait = /^demo-([1-6])$/.exec(contact?.whatsapp_id || '');
  if (!image && demoPortrait) image = `/assets/demo-portraits/${demoPortrait[1]}.jpg`;
  return `<span class="${escapeHtml(className)} contact-avatar${image ? ' photo' : ''}" data-avatar-tone="${tone}" role="img" aria-label="${escapeHtml(name)}"><span class="contact-avatar-initials" aria-hidden="true">${escapeHtml(initials(name))}</span>${image ? `<img data-contact-photo width="64" height="64" src="${escapeHtml(image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" />` : ''}</span>`;
}

// Capture image events because they do not bubble. Keep the initials visible
// until the image loads, and avoid inline handlers blocked by the site's CSP.
document.addEventListener('load', event => {
  if (event.target?.matches?.('img[data-contact-photo]')) event.target.closest('.contact-avatar')?.classList.add('is-photo-ready');
}, true);
document.addEventListener('error', event => {
  if (!event.target?.matches?.('img[data-contact-photo]')) return;
  event.target.closest('.contact-avatar')?.classList.remove('photo', 'is-photo-ready');
  event.target.remove();
}, true);
function robustBarHeight(value, maximum) {
  const amount = Number(value || 0);
  return Math.max(0, Math.min(100, amount / Math.max(1, maximum) * 100));
}
function agentLabel(conversation=state.selectedConversation){ return String(conversation?.agent_name||'').trim() || 'Atenva'; }

function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
}
function parseJson(value, fallback={}) { try { return value ? JSON.parse(value) : fallback; } catch { return fallback; } }

function toast(title, message, type = 'success') {
  const item = document.createElement('div');
  item.className = `toast ${type}`;
  item.innerHTML = `${icon(type === 'error' ? 'info' : 'check')}<div><strong>${escapeHtml(title)}</strong><span>${escapeHtml(message)}</span></div>`;
  document.querySelector('#toasts').append(item);
  setTimeout(() => item.remove(), 4200);
}

function setLoading(id) {
  const host = document.querySelector(id);
  if (!host.firstElementChild && !host.textContent.trim()) host.innerHTML = '<div class="skeleton" style="height:120px"></div><div class="skeleton" style="height:280px;margin-top:14px"></div>';
  host.classList.add('is-loading');
}

async function loadHealth(readSummary=()=>api('/api/notifications/summary')) {
  if(!state.user)return;
  const scope=scopedPreference('connection-status');
  try {
    const summary = await readSummary();
    if(!state.user||scope!==scopedPreference('connection-status'))return;
    const label = document.querySelector('#connection-label');
    if (label) label.textContent = summary.whatsapp.connected ? 'Cloud API conectada' : 'WhatsApp desconectado';
  } catch(error) { if(error.staleRequest||!state.user||scope!==scopedPreference('connection-status'))return;const label = document.querySelector('#connection-label'); if (label) label.textContent = 'Servidor indisponível'; }
}

let overviewLayoutController=null,overviewRenderVersion=0,overviewPaintVersion=0;
let overviewSnapshot='',overviewSnapshotContext=null,overviewRefreshError='';
function canRefreshOverview(){
  const root=document.querySelector('#view-overview');if(!root||overviewLayoutController?.isEditing?.()||overviewLayoutController?.isDirty?.()||document.querySelector('dialog[open],.modal-backdrop:not([hidden])'))return false;
  const active=document.activeElement;return !root.contains(active)||!active?.matches('input,select,textarea,[contenteditable="true"]');
}
function overviewQuery(){
  if (!state.dashboardRange) {
    state.dashboardRange=reportPresetRange('last30');state.dashboardPeriod='last30';
  }
  return new URLSearchParams({...state.dashboardRange,include:'preferences'});
}
async function renderOverview({background=false,reuseRead=false}={}) {
  const version=++overviewRenderVersion,scope=scopedPreference('overview-layout'),context=lazyWorkspaceContext('overview'),dataRevision=reportsSync.revision();
  if(!context.isCurrent())return;
  if(background&&!canRefreshOverview()){reportsSync.schedule();return;}
  reportsSync.stop();
  const previous=overviewLayoutController,hadEdits=previous?.isDirty();
  if(previous&&!background){const ok=!hadEdits||await previous.flush();if(version!==overviewRenderVersion||!context.isCurrent())return;if(!ok){if(state.dashboard?.range){state.dashboardRange={...state.dashboard.range};state.dashboardPeriod=selectedReportPeriod(state.dashboardRange,overviewReportPeriods,'custom');for(const [id,value]of [['dashboard-start',state.dashboardRange.start],['dashboard-end',state.dashboardRange.end],['dashboard-period',state.dashboardPeriod]]){const field=document.getElementById(id);if(field)field.value=value;}}return;}}
  if(!background)setLoading('#view-overview');
  const query = overviewQuery();
  let dashboard;
  try{dashboard=await context.api(`/api/dashboard?${query}`,{fresh:!reuseRead||background,...(hadEdits?{dedupe:false}:{})});}
  catch(error){
    if(version!==overviewRenderVersion||!context.isCurrent()||error.staleRequest||error.sessionExpired)return;
    if(!background)throw error;
    const host=document.querySelector('#view-overview');host.classList.remove('is-loading');
    if([401,403].includes(error.status)){previous?.dispose();overviewLayoutController=null;overviewPaintVersion++;overviewSnapshot='';overviewSnapshotContext=null;overviewRefreshError='';state.dashboard=null;state.dashboardPreferences=null;recentViews.delete('overview');reportsSync.reset();host.innerHTML=`<section class="panel" role="alert"><h3>Visão geral indisponível</h3><p>${escapeHtml(error.message)}</p></section>`;}
    else{if(overviewRefreshError!==error.message)toast('A visão geral ainda não foi atualizada',error.message,'error');overviewRefreshError=error.message;if(!error.status||error.status>=500||[408,429].includes(error.status))reportsSync.schedule(Math.max(30000,Number(error.retryAfterMs)||0));}
    return;
  }
  if(version!==overviewRenderVersion||!context.isCurrent())return;
  if(!reportsSync.isCurrent(dataRevision)||background&&!canRefreshOverview()){reportsSync.schedule();return;}
  overviewRefreshError='';
  const host=document.querySelector('#view-overview'),snapshot=JSON.stringify([scope,query.toString(),dashboard]);
  if(background&&overviewLayoutController&&snapshot===overviewSnapshot&&overviewSnapshotContext?.isCurrent()){reportsSync.commit(dataRevision);host.classList.remove('is-loading');return;}
  const scrollTop=host.scrollTop,scrollLeft=host.scrollLeft,paintVersion=++overviewPaintVersion;
  const scrollableLists=['.conversation-preview-list','.activity-list'];
  const listOffsets=background?scrollableLists.map(selector=>host.querySelector(selector)?.scrollTop||0):[];
  previous?.dispose();if(overviewLayoutController===previous)overviewLayoutController=null;
  state.dashboard=dashboard;state.dashboardPreferences=dashboard.preferences;
  const { metrics, recentActivities, tasks, conversations } = state.dashboard;
  document.querySelector('#nav-unread').textContent = metrics.unread_conversations;
  const cardDefinitions = {
    sales_value_cents: ['trend','Valor de vendas',money(metrics.sales_value_cents||0),'negócios ganhos no período selecionado'],
    new_contacts: ['users', 'Novos leads', metrics.new_contacts, 'no período selecionado'],
    open_conversations: ['message', 'Conversas em andamento', metrics.open_conversations, `${metrics.handoffs} com atendimento humano`],
    unanswered_conversations: ['clock', 'Não respondidas', metrics.unanswered_conversations, 'aguardando sua equipe'],
    response_minutes: ['clock', 'Tempo médio de resposta', responseDuration(metrics.response_minutes), 'média por atendimento respondido'],
    pending_tasks: ['calendar', 'Tarefas pendentes', metrics.pending_tasks||0, 'com prazo ou criação no período'],
    received_messages: ['message','Mensagens recebidas',metrics.received_messages||0,'mensagens do contato, sem reações'],
    sent_messages: ['send','Mensagens enviadas',metrics.sent_messages||0,'confirmadas, sem recusas ou fila'],
    completed_tasks: ['check','Tarefas concluídas',metrics.completed_tasks||0,'concluídas dentro do período'],
    overdue_tasks: ['clock','Tarefas atrasadas',metrics.overdue_tasks||0,'pendentes com prazo vencido no período'],
    undated_tasks: ['calendar','Tarefas sem prazo',metrics.undated_tasks||0,'pendentes criadas no período'],
    human_conversations: ['users','Atendimento humano',metrics.human_conversations||0,'em modo humano no período'],
    ai_conversations: ['spark','Conversas em modo de IA',metrics.ai_conversations||0,'automático ou copiloto, no período'],
    closed_conversations: ['check','Atendimentos encerrados',metrics.closed_conversations||0,'com entrada ou atividade no período'],
    unread_in_period: ['message','Conversas não lidas',metrics.unread_in_period||0,'em andamento, com atividade no período'],
    active_days: ['calendar','Dias com atendimento',metrics.active_days||0,'dias com mensagens no período']
  };
  const visibleCards=overviewMetricSelection(state.dashboardPreferences.cards);if(!visibleCards.includes('sales_value_cents')&&state.dashboardPreferences.layout?.sales_value_cents?.hidden!==true)visibleCards.push('sales_value_cents');const allCards=[...visibleCards,...overviewMetrics.filter(key=>!visibleCards.includes(key))];
  const overviewModels=overviewPresentationModels(state.dashboard);
  const maxTrend = Math.max(1, ...dashboard.trend.flatMap(item => [item.inbound, item.outbound]));
  const trendStep = Math.max(1, Math.ceil(maxTrend / 4));
  const trendTop = trendStep * 4;
  document.querySelector('#view-overview').innerHTML = `
    <div class="section-head dashboard-head"><div><h2>Bom trabalho, ${escapeHtml((state.user?.name || 'Ana').split(' ')[0])}.</h2><p>Atendimentos, tarefas e vendas no período selecionado.</p></div><div class="dashboard-actions"><label>Período<select id="dashboard-period">${overviewReportPeriods.map(([value,label])=>`<option value="${escapeHtml(value)}" ${value===selectedReportPeriod(state.dashboardRange,overviewReportPeriods,state.dashboardPeriod)?'selected':''}>${escapeHtml(label)}</option>`).join('')}</select></label><label>De <input id="dashboard-start" type="date" value="${state.dashboardRange.start}"></label><label>Até <input id="dashboard-end" type="date" value="${state.dashboardRange.end}"></label><button class="ghost-button" id="customize-dashboard">${icon('sliders')} Personalizar</button></div></div>
    <div class="metric-grid">
      ${allCards.map(key=>metricCard(key,...cardDefinitions[key],key==='sales_value_cents').replace('data-metric=',`data-default-hidden="${!visibleCards.includes(key)}" data-metric=`)).join('')}
    </div>
    <div class="chart-grid">
      <div class="panel interactive-chart" data-chart-panel data-overview-section="traffic"><div class="panel-header"><div><h3>Volume de mensagens</h3><span>Mensagens recebidas e enviadas em cada dia do período</span></div><div class="chart-tools"><div class="chart-legend"><i class="received"></i>Recebidas <i class="sent"></i>Enviadas</div></div></div>${state.trafficChart === 'bars' ? `<div class="overview-traffic-plot"><div class="overview-traffic-axis" aria-hidden="true">${[4,3,2,1,0].map(step=>`<span>${(step*trendStep).toLocaleString('pt-BR')}</span>`).join('')}</div><div class="bar-chart">${dashboard.trend.map(item => { const label=new Date(`${item.day}T12:00:00`).toLocaleDateString('pt-BR',{day:'2-digit',month:'short'}); const peak=Math.max(Number(item.inbound||0),Number(item.outbound||0))===maxTrend&&maxTrend>4; return `<div class="bar-group chart-hover-target ${peak?'is-peak':''}" tabindex="0" data-chart-tip="${label} · ${item.inbound} recebidas · ${item.outbound} enviadas" ${peak?`data-peak-label="Pico ${maxTrend}"`:''}><div class="bars"><i class="received" style="height:${robustBarHeight(item.inbound,trendTop)}%"></i><i class="sent" style="height:${robustBarHeight(item.outbound,trendTop)}%"></i></div><span>${label}</span></div>`;}).join('')}</div></div>` : trafficPie(state.dashboard.trend)}</div>
      <div class="panel" data-overview-section="operations"><div class="panel-header"><div><h3>Andamento da operação</h3><span>Atendimentos e atividades vinculados ao período selecionado</span></div></div>${overviewOperationsMarkup(metrics)}</div>
    </div>
    <div class="overview-grid">
      <div>
        <div class="panel" data-overview-section="conversations" style="margin-bottom:17px">
          <div class="panel-header"><div><h3>Conversas para acompanhar</h3><span>Atendimentos abertos com atividade no período</span></div><button class="link-button" data-view-link="inbox">Abrir caixa de entrada</button></div>
          <div class="conversation-preview-list" tabindex="0" role="region" aria-label="Conversas para acompanhar">
            ${conversations.map(c => `<button class="conversation-preview conversation-row" data-open-conversation="${c.id}">
              ${contactAvatar(c)}
              <span><strong>${escapeHtml(contactDisplayName(c))} <small style="color:var(--muted);font-weight:500">· ${escapeHtml(c.company || '')}</small></strong><p>${escapeHtml(c.last_message)}</p></span>
              <span class="conversation-meta"><time>${relativeTime(c.last_message_at)}</time>${c.unread_count ? `<b class="unread">${c.unread_count}</b>` : `<span class="stage-badge" style="margin-top:7px">${escapeHtml(c.stage_name || 'Novo')}</span>`}</span>
            </button>`).join('')}
          </div>
        </div>
        <div class="panel" data-overview-section="automation"><div class="panel-header"><div><h3>Automações</h3><span>Avanço por etapas e acompanhamento da equipe</span></div><button class="link-button" data-view-link="automations">Abrir automações</button></div><div class="automation-summary">Configure o avanço dos negócios, as tarefas e os próximos contatos da equipe. Confira as regras e o histórico antes de alterar o fluxo.</div></div>
      </div>
      <div>
        <div class="panel" data-overview-section="tasks" style="margin-bottom:17px">
          <div class="panel-header"><div><h3>Próximas tarefas</h3><span>Pendentes com prazo no período; sem prazo, pela criação</span></div></div>
          <div class="task-list">${tasks.length ? tasks.map(task => `<div class="task-item"><button class="task-check" data-complete-task="${task.id}" aria-label="Concluir"></button><div><button type="button" class="link-button" data-overview-task="${task.id}">${escapeHtml(task.title)}</button><span>${escapeHtml(task.contact_name || 'Tarefa interna')} · ${escapeHtml(task.company || '')}</span></div><time>${relativeTime(task.due_at)}</time></div>`).join('') : '<div class="empty-state"><p>Nenhuma tarefa pendente.</p></div>'}</div>
        </div>
        <div class="panel" data-overview-section="activity">
          <div class="panel-header"><div><h3>Atividade recente</h3><span>Decisões e alterações registradas no período</span></div></div>
          <div class="activity-list" tabindex="0" role="region" aria-label="Atividade recente">${recentActivities.map(item => `<div class="activity-item">${item.contact_id ? contactAvatar({name:item.contact_name,phone:item.phone,whatsapp_id:item.whatsapp_id,profile_picture_url:item.profile_picture_url},'conversation-avatar activity-contact-avatar') : `<span class="activity-icon">${icon(item.actor_type === 'ai' ? 'spark' : 'check')}</span>`}<div><strong>${escapeHtml(item.contact_name ? contactDisplayName({name:item.contact_name,phone:item.phone}) : 'Sistema')}</strong><span>${escapeHtml(item.description)}</span></div><time>${relativeTime(item.created_at)}</time></div>`).join('')}</div>
        </div>
      </div>
    </div>
    <div class="overview-optional-charts">${[['task_status','Situação das tarefas','Pendentes pelo prazo ou criação; concluídas pela conclusão.'],['service_modes','Modos de atendimento','Conversas em andamento com atividade no período.'],['lead_channels','Novos leads por canal','Entradas do período, pelo canal registrado no contato ou negócio.'],['contacts_daily','Entrada de leads por dia','Quantidade de novos leads em cada dia do período.']].map(([key,title,caption])=>`<section class="panel" data-overview-section="${key}"><div class="panel-header"><div><h3>${title}</h3><span>${caption}</span></div></div>${overviewChartMarkup(overviewModels[key],key==='service_modes'?'pie':'bars')}</section>`).join('')}</div>`;
  const overviewHeaders={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};
  overviewLayoutController=bindOverviewLayout({root:document.querySelector('#view-overview'),layout:state.dashboardPreferences.layout||{},models:overviewModels,isCurrent:()=>paintVersion===overviewPaintVersion&&context.isCurrent(),onSave:async layout=>{await context.api('/api/dashboard/preferences',{method:'PUT',body:{layout},headers:overviewHeaders});if(paintVersion===overviewPaintVersion&&context.isCurrent()&&state.dashboardPreferences)state.dashboardPreferences.layout=layout;},onError:message=>toast('Não foi possível salvar a personalização',message,'error')});
  bindViewLinks();
  bindPieTooltips(document.querySelector('#view-overview'));

  document.querySelector('#dashboard-start').addEventListener('change', updateDashboardRange);
  document.querySelector('#dashboard-end').addEventListener('change', updateDashboardRange);
  document.querySelector('#dashboard-period').addEventListener('change',event=>{const preset=event.currentTarget.value,range=reportPresetRange(preset);state.dashboardPeriod=preset;if(!range){document.querySelector('#dashboard-start').focus();return;}state.dashboardRange=range;void renderOverview();});
  document.querySelector('#customize-dashboard').addEventListener('click', openDashboardPreferences);
  document.querySelectorAll('[data-overview-task]').forEach(button=>button.onclick=async()=>{try{const task=await api('/api/tasks/'+button.dataset.overviewTask);await openTaskModal(null,task);}catch(error){toast('Não foi possível abrir a tarefa',error.message,'error');}});
  document.querySelectorAll('[data-complete-task]').forEach(button => button.addEventListener('click', () => completeTask(button.dataset.completeTask)));
  document.querySelectorAll('[data-open-conversation]').forEach(button => button.addEventListener('click', () => navigate('inbox', Number(button.dataset.openConversation))));
  reportsSync.commit(dataRevision);overviewSnapshot=snapshot;overviewSnapshotContext=context;host.classList.remove('is-loading');if(background){host.scrollTop=scrollTop;host.scrollLeft=scrollLeft;for(const [index,offset] of listOffsets.entries()){const list=host.querySelector(scrollableLists[index]);if(list)list.scrollTop=offset;}}
}

function updateDashboardRange() {
  const start=document.querySelector('#dashboard-start'),end=document.querySelector('#dashboard-end');end.setCustomValidity('');
  if(!start.value||!end.value)return;
  if(!validReportRange(start.value,end.value)){end.setCustomValidity('Escolha um período válido de até 12 meses, com início anterior ao fim.');end.reportValidity();return;}
  state.dashboardRange={start:start.value,end:end.value};state.dashboardPeriod='custom';void renderOverview();
}

function openDashboardPreferences() {
  if(!overviewLayoutController)return;
  setSidebarExpanded(false);overviewLayoutController.setEditing(true);
  document.querySelector('.overview-layout-toolbar')?.scrollIntoView({block:'nearest',behavior:'smooth'});
}

function bindDashboardOrdering() {
  const list = document.querySelector('#dashboard-card-options');
  let draggedRow = null;
  const moveRow = (row, target, clientY) => {
    if (!row || !target || row === target) return;
    const bounds = target.getBoundingClientRect();
    list.insertBefore(row, clientY < bounds.top + bounds.height / 2 ? target : target.nextElementSibling);
  };
  list.querySelectorAll('[data-card-up],[data-card-down]').forEach(button => button.addEventListener('click', () => {
    const row = button.closest('.dashboard-order-item');
    if (button.dataset.cardUp && row.previousElementSibling) list.insertBefore(row, row.previousElementSibling);
    if (button.dataset.cardDown && row.nextElementSibling) list.insertBefore(row.nextElementSibling, row);
  }));
  list.querySelectorAll('.dashboard-order-item').forEach(row => {
    row.addEventListener('dragstart', event => { draggedRow = row; row.classList.add('is-dragging'); event.dataTransfer.effectAllowed = 'move'; });
    row.addEventListener('dragover', event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; moveRow(draggedRow, row, event.clientY); });
    row.addEventListener('drop', event => { event.preventDefault(); });
    row.addEventListener('dragend', () => { row.classList.remove('is-dragging'); draggedRow = null; });
  });
  let pointerRow = null;
  const finishPointerDrag = () => { pointerRow?.classList.remove('is-dragging'); pointerRow = null; };
  list.querySelectorAll('[data-drag-handle]').forEach(handle => {
    handle.addEventListener('pointerdown', event => { pointerRow = handle.closest('.dashboard-order-item'); pointerRow.classList.add('is-dragging'); handle.setPointerCapture?.(event.pointerId); });
    handle.addEventListener('pointermove', event => {
      if (!pointerRow) return;
      const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.dashboard-order-item');
      moveRow(pointerRow, target, event.clientY);
    });
    handle.addEventListener('pointerup', finishPointerDrag);
    handle.addEventListener('pointercancel', finishPointerDrag);
  });
}

function trafficPie(trend) {
  const received = trend.reduce((sum,item)=>sum+item.inbound,0); const sent = trend.reduce((sum,item)=>sum+item.outbound,0); const total = Math.max(1, received + sent); const receivedPercent = received / total * 100; const sentPercent = sent / total * 100;
  return `<div class="pie-chart-wrap"><div class="pie-chart" aria-label="${received} mensagens recebidas e ${sent} enviadas"><svg viewBox="0 0 42 42" role="img"><circle class="pie-track" cx="21" cy="21" r="15.9155"></circle><circle class="pie-sector received" tabindex="0" cx="21" cy="21" r="15.9155" pathLength="100" stroke-dasharray="${receivedPercent} ${100-receivedPercent}" data-pie-tip="Recebidas · ${received} mensagens · ${Math.round(receivedPercent)}%"></circle><circle class="pie-sector sent" tabindex="0" cx="21" cy="21" r="15.9155" pathLength="100" stroke-dasharray="${sentPercent} ${100-sentPercent}" stroke-dashoffset="-${receivedPercent}" data-pie-tip="Enviadas · ${sent} mensagens · ${Math.round(sentPercent)}%"></circle></svg><div class="pie-center"><strong>${received + sent}</strong><span>mensagens</span></div><output class="pie-floating-tip" aria-live="polite"></output></div><div class="pie-legend-list"><p class="chart-hover-target" tabindex="0" data-chart-tip="${Math.round(receivedPercent)}% do volume total"><i class="received"></i><strong>${received}</strong> recebidas</p><p class="chart-hover-target" tabindex="0" data-chart-tip="${Math.round(sentPercent)}% do volume total"><i class="sent"></i><strong>${sent}</strong> enviadas</p></div></div>`;
}

function bindPieTooltips(root=document){
  root.querySelectorAll('.pie-chart').forEach(chart=>{const tooltip=chart.querySelector('.pie-floating-tip');chart.querySelectorAll('[data-pie-tip]').forEach(sector=>{const show=event=>{tooltip.textContent=sector.dataset.pieTip;tooltip.hidden=false;const bounds=chart.getBoundingClientRect();tooltip.style.left=`${Math.max(12,Math.min(bounds.width-12,event.clientX-bounds.left))}px`;tooltip.style.top=`${Math.max(8,event.clientY-bounds.top-12)}px`;};sector.addEventListener('pointerenter',show);sector.addEventListener('pointermove',show);sector.addEventListener('focus',()=>{tooltip.textContent=sector.dataset.pieTip;tooltip.hidden=false;tooltip.style.left='50%';tooltip.style.top='8px';});const hide=()=>{tooltip.hidden=true;};sector.addEventListener('pointerleave',hide);sector.addEventListener('blur',hide);});});
}

function openMetricSummary(key, definition) {
  if(key==='response_minutes'){void openResponseTrend();return;}
  const [,label,value,change] = definition;
  const descriptions = { sales_value_cents:'Soma em BRL dos negócios comerciais ganhos pela organização, pela data de fechamento no período selecionado. Vendas históricas continuam contabilizadas após a classificação do contato como cliente.',new_contacts:'Leads adicionados no período selecionado. Contatos classificados como clientes, colaboradores, fornecedores, parceiros ou outros ficam fora da prospecção automática.',open_conversations:'Conversas abertas que ainda exigem acompanhamento.',unanswered_conversations:'Conversas cuja última mensagem veio do contato.',response_minutes:'Tempo médio até a primeira resposta da equipe.',pending_tasks:'Tarefas internas pendentes com prazo no período selecionado; sem prazo, pela data de criação.',pipeline_value:'Soma das oportunidades comerciais abertas.',won_deals:'Negócios marcados como ganhos.',active_leads:'Leads ativos em acompanhamento.',handoffs:'Conversas transferidas da IA para pessoas.',mqls:'Leads que atingiram os critérios de marketing.',sqls:'Leads prontos para abordagem comercial.' };
  const items=state.dashboard?.metricDetails?.[key]||[];
  const links={sales_value_cents:['qualification','Ver resultados em Relatórios'],new_contacts:['contacts','Abrir contatos'],open_conversations:['inbox','Abrir conversas'],unanswered_conversations:['inbox','Ver não respondidas'],pending_tasks:['tasks','Abrir tarefas'],completed_tasks:['tasks','Abrir tarefas'],overdue_tasks:['tasks','Abrir tarefas'],undated_tasks:['tasks','Abrir tarefas'],received_messages:['inbox','Abrir conversas'],sent_messages:['inbox','Abrir conversas'],human_conversations:['inbox','Abrir conversas'],ai_conversations:['inbox','Abrir conversas'],closed_conversations:['inbox','Abrir conversas'],unread_in_period:['inbox','Abrir conversas'],pipeline_value:['pipeline','Abrir funis']};
  const rows=items.map(item=>{const isPipeline=key==='pipeline_value'||key==='sales_value_cents';const primary=key==='pending_tasks'?item.title:isPipeline?(item.contact_name||item.title):(item.name||item.contact_name||item.title||'Sem nome');const secondary=isPipeline?[item.title,item.stage_name].filter(Boolean).join(' · '):(item.company||item.stage_name||item.source||'');return `<button class="metric-detail-row ${isPipeline?'pipeline-summary-row':''}" type="button" ${item.id&&key.includes('conversations')?`data-open-metric-conversation="${item.id}"`:item.id&&key==='sales_value_cents'?`data-open-metric-deal="${item.id}"`:''}><span><strong>${escapeHtml(primary)}</strong><small>${escapeHtml(secondary)}</small></span><span>${isPipeline?`<strong class="metric-detail-money">${money(item.value_cents)}</strong>`:`<small>${escapeHtml(item.last_message||'')}</small>`}<time>${relativeTime(item.closed_at||item.last_message_at||item.due_at||item.created_at)}</time></span></button>`;}).join('');
  const link=links[key];
  document.querySelector('#detail-modal-content').innerHTML = `<div class="modal-icon">${icon('trend')}</div><p class="overline">Resumo da métrica</p><h2>${escapeHtml(label)}</h2><div class="metric-detail-value">${value}</div><p>${escapeHtml(descriptions[key] || overviewCatalogDetails[key] || '')}</p>${rows?`<div class="metric-detail-list">${rows}</div>`:''}<div class="metric-insight">${icon('spark')}<span>${escapeHtml(change)}. Use o período do dashboard para recalcular esta leitura.</span></div>${link?`<div class="modal-actions"><button class="primary-button" data-metric-link="${link[0]}">${link[1]} →</button></div>`:''}`;
  openModal('detail-modal');
  document.querySelector('[data-metric-link]')?.addEventListener('click',event=>{closeModals();navigate(event.currentTarget.dataset.metricLink);});
  document.querySelectorAll('[data-open-metric-conversation]').forEach(button=>button.addEventListener('click',()=>{closeModals();navigate('inbox',Number(button.dataset.openMetricConversation));}));
  document.querySelectorAll('[data-open-metric-deal]').forEach(button=>button.addEventListener('click',()=>{closeModals();navigate('deal',{dealId:Number(button.dataset.openMetricDeal)});}));
}

async function openResponseTrend(){
 const scope=scopedPreference('response-trend'),range={...state.dashboardRange},content=document.querySelector('#detail-modal-content'),token=String(Date.now())+Math.random();content.dataset.responseRequest=token;
 const heading=`<div data-response-trend-heading><div class="modal-icon">${icon('clock')}</div><p class="overline">Evolução diária</p><h2>Tempo de resposta</h2><p>${escapeHtml(new Date(range.start+'T12:00:00').toLocaleDateString('pt-BR'))} a ${escapeHtml(new Date(range.end+'T12:00:00').toLocaleDateString('pt-BR'))}</p></div>`;
 content.innerHTML=heading+'<p role="status">Carregando a evolução diária…</p>';openModal('detail-modal');
 const load=async()=>{try{const data=await api(`/api/dashboard/response-trend?${new URLSearchParams(range)}`);if(scope!==scopedPreference('response-trend')||content.dataset.responseRequest!==token||!content.querySelector('[data-response-trend-heading]')||document.querySelector('#detail-modal').hidden)return;content.innerHTML=heading+responseTrendHtml(data,{singleView:true});bindResponseTrendView(content,data,{isCurrent:()=>scope===scopedPreference('response-trend')&&content.dataset.responseRequest===token&&!document.querySelector('#detail-modal').hidden});}catch(error){if(scope!==scopedPreference('response-trend')||content.dataset.responseRequest!==token||!content.querySelector('[data-response-trend-heading]')||document.querySelector('#detail-modal').hidden)return;content.innerHTML=heading+`<p role="alert">${escapeHtml(error.message)}</p><button type="button" class="ghost-button" data-retry-response>Tentar novamente</button>`;content.querySelector('[data-retry-response]').onclick=load;}};await load();
}

function metricCard(key, iconName, label, value, change, highlight = false) {
  return `<article class="metric-card ${highlight ? 'highlight' : ''}" data-metric="${key}"><span class="metric-icon">${icon(iconName)}</span><span class="metric-label">${label}</span><div class="metric-row"><strong class="metric-value">${value}</strong><span class="metric-change">${change}</span></div></article>`;
}

function inboxLoadingRows() {
  return Array.from({ length: 7 }, () => '<div class="conversation-row-skeleton"><i></i><span><b></b><small></small></span></div>').join('');
}

function conversationViewSignature(conversation){return JSON.stringify([contactDisplayName(conversation),contactAvatar(conversation),conversation.channel,conversation.mode,conversation.agent_available,conversation.agent_name,conversation.rich_media_enabled,conversation.messages,conversation.message_filter,conversation.filtered_messages,conversation.message_preferences,conversation.inbox_preferences?.clear_before,conversation.message_page,pendingTextByConversation.get(draftKey(conversation.id))||[],agentLabel(conversation),contactDetailsAreOpen()]);}
function markRenderedConversation(){if(mountedConversationRecord===state.selectedConversation&&mountedConversationRecord)mountedConversationSignature=conversationViewSignature(mountedConversationRecord);}
function ensureConversationViewportStyles(){
 if(!document.head)return;
 for(const name of ['conversation-viewport','inbox-productivity']){if(document.getElementById(name+'-style'))continue;const link=document.createElement('link');link.id=name+'-style';link.rel='stylesheet';link.href='/assets/'+name+'.css?v=20261130.1';document.head.append(link);}
}
function mountInboxExperience(){
 const root=document.querySelector('#view-inbox'),id=state.selectedConversation?.id,scope=scopedPreference('inbox-experience'),session=csrfToken;
 const current=()=>state.view==='inbox'&&scope===scopedPreference('inbox-experience')&&session===csrfToken;
 if(inboxProductivityScope!==scope+session){inboxProductivityBinding?.destroy();inboxProductivityBinding=bindInboxProductivity({root,isCurrent:current,getConversationIds:()=>filteredInboxRows().map(item=>item.id),getSelectedId:()=>state.selectedConversation?.id,onSelect:selectInboxConversation});inboxProductivityScope=scope+session;}
 inboxProductivityBinding?.refresh();
 const form=root.querySelector('#message-form'),scroll=root.querySelector('#message-scroll');if(!id||!form||!scroll)return;
 const selected=()=>current()&&state.selectedConversation?.id===id,key=draftKey(id);
 inboxComposerBinding=bindInboxComposer({form,scopeKey:key,isCurrent:selected,getDraft:()=>messageDrafts.get(key),onDraft:value=>messageDrafts.set(key,value),canSend:selected,canAttach:()=>selected()&&state.selectedConversation?.channel!=='instagram',onFiles:files=>{if(!selected())return;if(files.length!==1){toast('Anexar arquivo','Escolha um arquivo por vez para conferir a prévia.','error');return;}return chatToolsCleanup?.previewFile?.(files[0]);}});
 conversationViewportBinding=bindConversationViewport({scroll,key:scopedPreference('conversation-position')+':'+id+':'+(state.selectedConversation.message_filter||''),memory:conversationViewportMemory,isCurrent:selected,hasOlder:()=>!state.selectedConversation?.message_filter&&Boolean(state.selectedConversation?.message_page?.has_older),loadOlder:loadOlderMessages});
}

let inboxResize=null,inboxSelectionDismissed=false,conversationPreviewCleanup=null;
const inboxBatches=createInboxBatches();
function inboxVisibleRows(items,selectedId){return inboxBatches.view(items,{selectedId,filterKey:JSON.stringify([scopedPreference('inbox-filters'),state.inboxQuery,state.inboxFilter,state.inboxTag,state.inboxOrigin,state.inboxFolder,state.inboxSelectedTags])});}
function inboxMoreMarkup(batch){return batch.total?`<div class="inbox-filter-empty inbox-load-more"><span role="status" aria-live="polite" data-inbox-count>Exibindo ${batch.shown} de ${batch.total} conversas${batch.extra?'. A conversa selecionada está incluída.':'.'}</span><button type="button" class="ghost-button" data-load-inbox ${batch.remaining?'':'hidden'}>Carregar mais conversas (${batch.remaining})</button></div>`:'';}
function updateInboxMore(list,batch){list.dataset.inboxRemaining=String(batch.remaining);let footer=list.querySelector('.inbox-load-more');if(!batch.total){footer?.remove();return;}if(!footer){const template=list.ownerDocument.createElement('template');template.innerHTML=inboxMoreMarkup(batch);footer=template.content.firstElementChild;list.append(footer);}const count=footer.querySelector('[data-inbox-count]'),text=`Exibindo ${batch.shown} de ${batch.total} conversas${batch.extra?'. A conversa selecionada está incluída.':'.'}`;if(count.textContent!==text)count.textContent=text;const button=footer.querySelector('[data-load-inbox]'),wasFocused=document.activeElement===button;button.textContent=`Carregar mais conversas (${batch.remaining})`;button.hidden=!batch.remaining;if(!batch.remaining&&wasFocused)[...list.querySelectorAll('[data-conversation]')].at(-1)?.focus({preventScroll:true});}
function loadMoreInboxRows(list){if(!list?.isConnected||state.view!=='inbox'||list.closest('.inbox-layout')?.dataset.inboxScope!==scopedPreference('inbox-filters')||!Number(list.dataset.inboxRemaining))return;inboxBatches.more();updateInboxList(list,filteredInboxRows(),state.selectedConversation?.id);}
function paintInbox(selectedId = null, options = {}) {
  const { listLoading = false, detailLoading = false } = options;
  inboxComposerBinding?.destroy();inboxComposerBinding=null;conversationViewportBinding?.destroy();conversationViewportBinding=null;
  ensureConversationViewportStyles();
  const scope=scopedPreference('inbox-filters');if(state.inboxFilterScope!==scope){state.inboxFilterScope=scope;state.inboxFilter='all';state.inboxTag='';state.inboxQuery='';state.inboxOrigin='';state.inboxStages=[];state.inboxFolder='inbox';state.inboxSelectedTags=[];}
  const selected = Number(state.selectedConversation?.id) === Number(selectedId) ? state.selectedConversation : null;
  const host = document.querySelector('#view-inbox');
  if (!host) return;
  const oldComposer=host.querySelector('#message-form'),oldText=oldComposer?.querySelector('textarea'),wasTyping=oldText===document.activeElement;
  if(oldComposer?.dataset.draftKey&&oldText)messageDrafts.set(oldComposer.dataset.draftKey,{value:oldText.value,start:oldText.selectionStart,end:oldText.selectionEnd});
  const oldChat=document.querySelector('#view-inbox .chat-column');if(oldChat&&mountedConversationRecord&&mountedConversationKey&&!oldChat.hasAttribute('aria-busy')&&!olderMessageRequest&&!oldChat.querySelector('.voice-recording-panel:not([hidden]),.chat-popover:not([hidden])'))conversationViewCache.put(mountedConversationKey,mountedConversationSignature,oldChat,{messageCount:mountedConversationRecord.messages?.length||0,currentSignature:conversationViewSignature(mountedConversationRecord)});
  mountedConversationRecord=null;mountedConversationKey=null;mountedConversationSignature=null;
  const layout=host.querySelector('.inbox-layout'),preserveList=Boolean(layout&&layout.dataset.inboxScope===scope&&!listLoading&&!layout.classList.contains('inbox-loading')),items=filteredInboxRows(),batch=inboxVisibleRows(items,selectedId);
  const layoutClass=`inbox-layout ${selectedId ? 'chat-open' : 'list-open'} ${listLoading ? 'inbox-loading' : ''} ${contactDetailsAreOpen() ? '' : 'details-hidden'}`;
  const loadingName=detailLoading?state.conversations.find(item=>Number(item.id)===Number(selectedId)):null;
  const cachedChat=selected?conversationViewCache.take(conversationSnapshotKey(selected.id),conversationViewSignature(selected)):null;
  const detailMarkup=`${selected ? cachedChat?'<div data-cached-chat></div>':renderChat(selected) : detailLoading ? `<section class="chat-column chat-loading" aria-busy="true" aria-label="Carregando conversa"><div class="chat-loading-header"><i></i><span>${loadingName?`<strong>${escapeHtml(contactDisplayName(loadingName))}</strong>`:'<b></b>'}<small></small></span></div><div class="chat-loading-body"><span></span><span></span><span></span></div></section>` : '<div class="empty-state inbox-empty"><h3>Selecione uma conversa</h3><p>Escolha um contato para abrir o atendimento.</p></div>'}${selected ? renderContactDetail(selected) : ''}`;
  const markup = preserveList?detailMarkup:`
    <div data-inbox-scope="${escapeHtml(scope)}" class="${layoutClass}">
      <aside class="conversation-column">
        <div class="conversation-tools"><div class="conversation-tools-heading"><div><strong>Conversas</strong><span>${listLoading ? 'Carregando contatos…' : `${state.conversations.length} contatos`}</span></div><button type="button" class="primary-button new-manual-conversation" id="new-manual-conversation" data-permission="conversations.create" aria-label="Nova conversa">${icon('plus')} Nova</button></div><div class="inbox-search">${icon('search')}<input id="conversation-search" value="${escapeHtml(state.inboxQuery)}" placeholder="Pesquisar nome, número ou mensagem" aria-label="Pesquisar conversas por nome, número ou mensagem" ${listLoading ? 'disabled' : ''} /></div><div class="inbox-filters"><button class="filter-chip ${state.inboxFilter==='all'?'active':''}" data-filter="all" aria-pressed="${state.inboxFilter==='all'}">Todas</button><button class="filter-chip ${state.inboxFilter==='unread'?'active':''}" data-filter="unread" aria-pressed="${state.inboxFilter==='unread'}">Não lidas</button><label class="inbox-origin-filter"><select id="inbox-origin-filter" aria-label="Filtrar conversas por origem"><option value="">Todas as origens</option></select></label><details class="inbox-folder-control" ${state.inboxFolder!=='inbox'?'open':''}><summary aria-label="Escolher lista de conversas" title="Listas de conversas">${icon('sliders')}</summary><label class="inbox-folder-label">Lista<select id="inbox-folder">${[['inbox','Caixa de entrada'],['favorites','Favoritas'],['archived','Arquivadas'],['hidden','Ocultas para mim']].map(([value,label])=>`<option value="${escapeHtml(value)}" ${(state.inboxFolder||'inbox')===value?'selected':''}>${escapeHtml(label)}</option>`).join('')}</select></label></details></div></div>
        <div class="conversation-list" id="conversation-list">${listLoading ? inboxLoadingRows() : conversationRows(batch.items, selectedId)+inboxMoreMarkup(batch)}</div>
      </aside>
      <div class="inbox-divider" role="separator" tabindex="0" aria-label="Ajustar largura da caixa de entrada" aria-orientation="vertical" aria-controls="conversation-list" title="Arraste para ajustar a conversa. Clique duas vezes para restaurar."></div>
      ${detailMarkup}
    </div>`;
  if(preserveList){
    const template=document.createElement('template');template.innerHTML=markup;
    layout.className=layoutClass;
    for(const child of [...layout.children])if(!child.matches('.conversation-column,.inbox-divider'))child.remove();
    layout.append(...template.content.children);
    updateInboxList(layout.querySelector('#conversation-list'),items,selectedId);
  }else{host.innerHTML=markup;if(!listLoading){const list=host.querySelector('#conversation-list');primeInboxList(list,batch.items,{revision:inboxRowRevision});list.dataset.inboxRemaining=String(batch.remaining);}}
  if(cachedChat)host.querySelector('[data-cached-chat]')?.replaceWith(cachedChat);
  mountedConversationRecord=selected;mountedConversationKey=selected?conversationSnapshotKey(selected.id):null;
  bindInbox({bindList:!preserveList,bindChat:!cachedChat});
  if(!listLoading&&!detailLoading)preloadVisibleConversations(host.querySelector('#conversation-list'),selectedId);
  if(preserveList)inboxResize?.reflow();
  else {inboxResize?.destroy();const resizeScope=scopedPreference('inbox-width');inboxResize=bindInboxResize({root:host.querySelector('.inbox-layout'),key:resizeScope,isCurrent:()=>resizeScope===scopedPreference('inbox-width')});}
  const composer=host.querySelector('#message-form'),textarea=composer?.querySelector('textarea'),saved=selectedId?messageDrafts.get(draftKey(selectedId)):null;
  if(composer)composer.dataset.draftKey=draftKey(selectedId);if(textarea&&saved){textarea.value=saved.value;if(wasTyping&&oldComposer?.dataset.draftKey===composer.dataset.draftKey){textarea.focus({preventScroll:true});textarea.setSelectionRange(saved.start,saved.end);}}
  updateReplyPreview();mountInboxExperience();markRenderedConversation();
  const live=document.createElement('small');live.dataset.inboxLive='';live.className='inbox-live-state';live.textContent='Atualização automática';if(!host.querySelector('[data-inbox-live]'))host.querySelector('.conversation-tools-heading > div')?.append(live);

}

const inboxReadRequests=new Map(),inboxReadTimers=new Map();
function acknowledgeInboxRead(conversation,startedAt=performance.now()){
 if(!conversation||(!conversation.unread_count&&!conversation.inbox_preferences?.manual_unread))return;
 const scope=scopedPreference('inbox-read'),session=csrfToken,id=conversation.id,key=`${scope}:${id}`;
 if(inboxReadTimers.has(key)||inboxReadRequests.has(key))return;
 const timer=setTimeout(()=>{
  inboxReadTimers.delete(key);
  if(state.view!=='inbox'||state.selectedConversation?.id!==id||scope!==scopedPreference('inbox-read')||session!==csrfToken)return;
  const sending=(pendingTextByConversation.get(draftKey(id))||[]).some(message=>message.status==='pending');
  const loadingVisibleImage=performance.now()-startedAt<5000&&document.querySelector('#message-scroll [data-chat-media][aria-busy="true"] img[fetchpriority="high"]');
  if(sending||loadingVisibleImage){
   acknowledgeInboxRead(state.selectedConversation,startedAt);return;
  }
  confirmInboxRead(state.selectedConversation);
 },1400);
 inboxReadTimers.set(key,timer);
}

function confirmInboxRead(conversation){
 if(!conversation||(!conversation.unread_count&&!conversation.inbox_preferences?.manual_unread))return;
 const scope=scopedPreference('inbox-read'),id=conversation.id,key=`${scope}:${id}`;
 if(inboxReadRequests.has(key))return;
 const through=Number(conversation.last_message_id)||Math.max(0,...(conversation.messages||[]).map(message=>Number(message.id)||0));
 const apply=(count,preferences)=>{
  if(scope!==scopedPreference('inbox-read'))return;
  for(const row of [conversation,state.selectedConversation,...state.conversations])if(row?.id===id){row.unread_count=count;row.inbox_preferences={...row.inbox_preferences,...preferences};}
  const list=document.querySelector('#conversation-list');if(list)updateInboxList(list,filteredInboxRows(),state.selectedConversation?.id);
  const badge=document.querySelector('#nav-unread');if(badge)badge.textContent=state.conversations.filter(row=>row.unread_count>0).length;
 };
 const previous={count:conversation.unread_count,preferences:{...conversation.inbox_preferences}};
 apply(0,{manual_unread:false});
 const request=api(`/api/conversations/${id}/list-actions`,{method:'POST',timeoutMs:90000,body:{action:'read',unread:false,through_message_id:through}})
  .then(result=>{apply(result.unread_count,result.preferences);refreshNotifications(false);})
  .catch(error=>{if(scope!==scopedPreference('inbox-read'))return;apply(previous.count,previous.preferences);toast('Leitura não confirmada',error.message,'error');scheduleInboxLive(0);})
  .finally(()=>inboxReadRequests.delete(key));
 inboxReadRequests.set(key,request);
}

function dismissInboxConversation(){
  if(state.view!=='inbox')return;
  inboxComposerBinding?.flush();
  if(state.selectedConversation)rememberConversation(state.selectedConversation);
  state.inboxRequestId++;inboxSelectionDismissed=true;state.selectedConversation=null;
  paintInbox(null);
  document.querySelector('#conversation-search')?.focus({preventScroll:true});
}
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||event.repeat||state.view!=='inbox'||!document.querySelector('#view-inbox .chat-column'))return;
  // Let dialogs, menus and native selectors handle Escape before leaving the chat.
  const layers='dialog[open],.modal-backdrop:not([hidden]),[role="dialog"],[role="menu"],.chat-popover:not([hidden]),.notification-panel:not([hidden]),.tour-overlay,.voice-recording-panel:not([hidden])';
  if(event.target.closest?.('select,[role="combobox"]')||[...document.querySelectorAll(layers)].some(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden'))return;
  event.preventDefault();event.stopImmediatePropagation();
  if(event.target.id==='conversation-search'&&state.inboxQuery){event.target.value='';state.inboxQuery='';const list=document.querySelector('#conversation-list');if(list)updateInboxList(list,filteredInboxRows(),state.selectedConversation?.id);return;}
  dismissInboxConversation();
},true);

function selectInboxConversation(id){inboxComposerBinding?.flush();if(state.selectedConversation?.id===id&&document.querySelector('#message-form')&&!document.querySelector('#view-inbox .chat-column[aria-busy="true"]')){acknowledgeInboxRead(state.selectedConversation);document.querySelector('#message-form textarea')?.focus({preventScroll:true});return;}if(state.selectedConversation)rememberConversation(state.selectedConversation);return renderInbox(id);}

function inboxBootstrapPath(selectedId,mobile){
  const query=new URLSearchParams(selectedId?{conversation_id:String(selectedId)}:{open_first:mobile||inboxSelectionDismissed?'0':'1'});
  query.set('list_delta','1');
  return `/api/inbox/bootstrap?${query}`;
}

async function renderInbox(preselectedId, {loadContactTypes = false} = {}) {
  if(!state.user||state.view!=='inbox')return;
  if(preselectedId)inboxSelectionDismissed=false;
  const requestId = ++state.inboxRequestId;
  const permissionSignature=()=>JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),Boolean(state.user?.isPlatformAdmin),Boolean(state.user?.isPlatformOwner),state.user?.permissions]);
  const scope=scopedPreference('inbox-load'),session=csrfToken,navigation=navigationToken,permissions=permissionSignature(),isCurrent=()=>requestId===state.inboxRequestId&&state.view==='inbox'&&scope===scopedPreference('inbox-load')&&session===csrfToken&&navigation===navigationToken&&permissions===permissionSignature();
  const mobile = window.matchMedia('(max-width: 820px)').matches;
  const listIsFresh = state.conversations.length && Date.now() - state.conversationsLoadedAt < 30000;
  const refreshListFirst = !listIsFresh && (!preselectedId || !state.conversations.length);
  let selectedId = preselectedId || (!mobile&&!inboxSelectionDismissed ? state.selectedConversation?.id || state.conversations[0]?.id : null);

  let bootstrapRead;
  if(loadContactTypes){
    const catalogRead=ensureContactTypes();
    if(refreshListFirst){
      bootstrapRead=api(inboxBootstrapPath(selectedId,mobile)).then(value=>({value}),error=>({error}));
    }
    await catalogRead;
    if(!isCurrent())return;
  }

  const fresh=selectedId?conversationReads.get(conversationReadKey(selectedId)):null;
  const warm=fresh||(selectedId?conversationSnapshot(selectedId):null);
  if(warm){
    state.selectedConversation=structuredClone(warm);
    if(!fresh)refreshingConversationSnapshots.add(state.selectedConversation);
    paintInbox(selectedId);
    if(preselectedId&&fresh){
      acknowledgeInboxRead(state.selectedConversation);
      scheduleInboxLive(0);
      return;
    }
    const label=document.querySelector('[data-inbox-live]');if(label)label.textContent='Atualizando mensagens…';
  }
  const currentChat=document.querySelector('#view-inbox .chat-column');
  const keepChat=Boolean(!warm&&currentChat&&state.selectedConversation?.id===selectedId);
  if(keepChat){currentChat.inert=true;currentChat.setAttribute('aria-busy','true');const list=document.querySelector('#conversation-list');if(list)updateInboxList(list,filteredInboxRows(),selectedId);}
  else if(!warm)paintInbox(selectedId, { listLoading: !state.conversations.length, detailLoading: Boolean(selectedId && Number(state.selectedConversation?.id) !== Number(selectedId)) });

  let loadedConversation=null;
  if (refreshListFirst) {
    try {
      const result=bootstrapRead?await bootstrapRead:{value:await api(inboxBootstrapPath(selectedId,mobile))};
      if(result.error)throw result.error;
      const bootstrap=result.value;
      if(!isCurrent())return;
      state.conversations=sortInboundActivity(bootstrap.conversations);state.inboxListVersion=bootstrap.list_version||'';loadedConversation=bootstrap.conversation;
      state.conversationsLoadedAt = Date.now();
    } catch (error) {
      if(isCurrent()){if(currentChat){currentChat.inert=false;currentChat.removeAttribute('aria-busy');}toast('Não foi possível carregar as conversas',error.message,'error');}
      return;
    }
    if(!isCurrent())return;
    selectedId = preselectedId || (!mobile&&!inboxSelectionDismissed ? state.selectedConversation?.id || state.conversations[0]?.id : null);
  }

  const cached = Number(state.selectedConversation?.id) === Number(selectedId) ? state.selectedConversation : null;
  if(refreshListFirst&&!keepChat&&!warm&&!loadedConversation)paintInbox(selectedId, { detailLoading: Boolean(selectedId && !cached) });

  if (!selectedId) return;

  inboxDetailPending=requestId;
  try {
    const conversation=loadedConversation||await conversationReads.load(conversationReadKey(selectedId),()=>api(inboxChatPage(selectedId),warm?{dedupe:false}:{}),{force:Boolean(warm),joinPending:true});
    if(!isCurrent())return;
    if(warm&&!conversation.message_filter&&warm.messages?.length>conversation.messages?.length&&conversation.messages.some(message=>warm.messages.some(old=>old.id===message.id))){const oldest=Math.min(...conversation.messages.map(message=>message.id));const earlier=warm.messages.filter(message=>message.id<oldest);if(earlier.length){conversation.messages=[...earlier,...conversation.messages];conversation.message_page={...conversation.message_page,oldest_id:warm.message_page?.oldest_id||earlier[0].id,has_older:warm.message_page?.has_older??true};}}
    const unchanged=warm&&JSON.stringify(state.selectedConversation)===JSON.stringify(conversation);
    state.selectedConversation = conversation;rememberConversation(conversation);
    if(!unchanged)paintInbox(selectedId);
    if(contactDetailsAreOpen()&&!Object.hasOwn(conversation,'tasks')){
      setTimeout(async()=>{
        if(!isCurrent()||state.selectedConversation?.id!==selectedId||!contactDetailsAreOpen())return;
        const snapshot=state.selectedConversation;
        try{
          const details=await api(`/api/conversations/${selectedId}?contact_summary=1`);
          if(!isCurrent()||state.selectedConversation!==snapshot||Object.hasOwn(snapshot,'tasks'))return;
          Object.assign(snapshot,details);syncContactSummary(snapshot);rememberConversation(snapshot);
        }catch{} // The regular inbox refresh can recover the side panel.
      },200);
    }
    acknowledgeInboxRead(conversation);
    if(!listIsFresh&&!refreshListFirst)scheduleInboxLive(0);
  } catch (error) {
    if(!isCurrent())return;
    if([401,403,404].includes(error.status)){
      conversationReads.invalidatePrefix(conversationReadPrefix(selectedId));conversationSnapshots.invalidatePrefix(conversationReadPrefix(selectedId));conversationSnapshotRevision++;
      state.selectedConversation=null;paintInbox(null);
    }else if(warm){const label=document.querySelector('[data-inbox-live]');if(label){label.textContent='Reconectando…';label.classList.add('is-offline');}}
    else if(keepChat){currentChat.inert=false;currentChat.removeAttribute('aria-busy');}else paintInbox(null);
    toast('Não foi possível abrir a conversa', error.message, 'error');
  } finally {
    if(inboxDetailPending===requestId)inboxDetailPending=null;
    if(warm&&isCurrent())scheduleInboxLive(0);
  }
}

async function previewInboxConversation(item){
 const scope=scopedPreference('conversation-preview'),current=()=>state.view==='inbox'&&scope===scopedPreference('conversation-preview');
 const {openConversationPreview}=await import('./assets/conversation-preview.js');if(!current())return;
 conversationPreviewCleanup?.();
 conversationPreviewCleanup=openConversationPreview({item:{...item,name:contactDisplayName(item)},api:inboxTagApi(),isCurrent:current,onOpen:selectInboxConversation,renderHistory:conversation=>conversationHistory(conversation,true),escapeHtml,avatar:contactAvatar,icon,restoreFocus:()=>document.querySelector(`[data-inbox-row="${Number(item.id)}"] [data-inbox-menu]`)?.focus({preventScroll:true}),bindMedia:(root,conversation,isCurrent)=>bindChatMedia({root,scope,conversationId:conversation.id,api:inboxTagApi(),mediaUrl:conversationMediaUrl,isCurrent}),bindPlayers:bindVoicePlayers});
}

function bindInboxList(list){if(!list)return;if(!list.dataset.businessBound){list.dataset.businessBound='1';list.addEventListener('click',event=>{const more=event.target.closest('[data-load-inbox]');if(more){event.preventDefault();loadMoreInboxRows(list);return;}const business=event.target.closest('[data-edit-business]');if(business){event.preventDefault();event.stopPropagation();const item=state.conversations.find(c=>c.id===Number(business.dataset.editBusiness));if(item)void editInboxBusiness(item);return;}const button=event.target.closest('[data-conversation]');if(button)selectInboxConversation(Number(button.dataset.conversation));});const prefetch=event=>{const button=event.target.closest('[data-conversation]');if(button&&!button.contains(event.relatedTarget))prefetchConversation(Number(button.dataset.conversation));};list.addEventListener('pointerover',prefetch,{passive:true});list.addEventListener('pointerdown',prefetch,{passive:true});list.addEventListener('focusin',prefetch);let scheduled=false;list.addEventListener('scroll',()=>{preloadVisibleConversations(list,state.selectedConversation?.id);if(scheduled||!Number(list.dataset.inboxRemaining)||list.scrollHeight-list.clientHeight-list.scrollTop>240)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;if(list.scrollHeight-list.clientHeight-list.scrollTop<=240)loadMoreInboxRows(list);});},{passive:true});}const scope=scopedPreference('inbox-tags');bindInboxActions({can:permission=>canUse(state.user,permission),list,onBusiness:editInboxBusiness,onPreview:previewInboxConversation,api:inboxTagApi(),scope,getItems:()=>state.conversations,onError:message=>toast('Não foi possível concluir',message,'error'),isCurrent:()=>state.view==='inbox'&&scope===scopedPreference('inbox-tags'),onChange:refreshInboxTagData});}

function inboxRowRevision(item){return JSON.stringify([agentLabel(item),relativeTime(item.last_message_at),item.inbox_preferences?.muted_until==='forever'||Date.parse(item.inbox_preferences?.muted_until)>Date.now()]);}
function refreshInboxListClock(list){for(const node of list.querySelectorAll('[data-inbox-time]')){const text=relativeTime(node.dataset.inboxTime);if(node.textContent!==text)node.textContent=text;}for(const node of list.querySelectorAll('[data-inbox-muted-until]')){const value=node.dataset.inboxMutedUntil,text=value==='forever'||Date.parse(value)>Date.now()?'🔕':'';if(node.textContent!==text)node.textContent=text;}}
function updateInboxList(list,items,selectedId){
  const focused=list.contains(document.activeElement)?document.activeElement:null;
  const batch=inboxVisibleRows(items,selectedId),changed=reconcileInboxList(list,batch.items,selectedId,{renderRow:item=>conversationRow(item,null),emptyMarkup:'<div class="inbox-filter-empty" role="status">Nenhuma conversa corresponde aos filtros.</div>',revision:inboxRowRevision});updateInboxMore(list,batch);if(batch.reset)list.scrollTop=0;bindInboxList(list);if(focused?.isConnected&&document.activeElement!==focused)focused.focus({preventScroll:true});return changed;
}
function inboxFunnelPositionHtml(conversation){const unique=[...new Map((conversation.funnel_positions||[]).map(position=>[position.stage_id,position])).values()];if(!unique.length)return '<span class="inbox-funnel-missing">Sem etapa no funil</span>';return `<span class="inbox-funnel-positions" aria-label="Etapas atuais no funil">${unique.slice(0,2).map(position=>`<small title="Sincronizado com Funil: ${escapeHtml(position.pipeline_name)} · ${escapeHtml(position.stage_name)}">${escapeHtml(position.pipeline_name)} · ${escapeHtml(position.stage_name)}</small>`).join('')}${unique.length>2?`<small title="${escapeHtml(unique.map(p=>`${p.pipeline_name} · ${p.stage_name}`).join('; '))}">+${unique.length-2} etapas</small>`:''}</span>`;}
function conversationRows(items, selectedId) {
  if(!items.length)return '<div class="inbox-filter-empty" role="status">Nenhuma conversa corresponde aos filtros.</div>';
  return items.map(c=>conversationRow(c,selectedId)).join('');
}
function inboxMessagePreviewText(content,sender,conversation=null){
 const message=String(content==='[Áudio enviado pelo atendente]'?'Mensagem de voz':content||'').replace(/^\*([^*\r\n]{1,101}:)\*\n\n/,'$1 ');
 return sender==='ai'&&message?`${agentLabel(conversation)}: ${message}`:message;
}
function conversationRow(c,selectedId){
  return `<div class="conversation-row ${c.id === selectedId ? 'active' : ''}" data-inbox-row="${c.id}"><button type="button" class="conversation-open" data-conversation="${c.id}">
    ${contactAvatar(c)}
    <span class="inbox-row-heading"><strong>${escapeHtml(contactDisplayName(c))}</strong></span>
    <span class="inbox-row-preview"><p>${escapeHtml(inboxMessagePreviewText(c.last_message,c.last_sender,c))}</p></span>
    <span class="conversation-meta"><time data-inbox-time="${escapeHtml(c.last_message_at||'')}">${relativeTime(c.last_message_at)}</time><span class="inbox-row-flags">${c.inbox_preferences?.pinned?'📌':''}${c.inbox_preferences?.favorite?'★':''}${c.inbox_preferences?.muted_until?`<span data-inbox-muted-until="${escapeHtml(c.inbox_preferences.muted_until)}">${c.inbox_preferences.muted_until==='forever'||Date.parse(c.inbox_preferences.muted_until)>Date.now()?'🔕':''}</span>`:''}${c.inbox_blocked?'⊘':''}</span>${c.unread_count ? `<b class="unread">${c.unread_count}</b>` : ''}</span></button><div class="inbox-row-classification">${inboxFunnelPositionHtml(c)}${inboxBusinessPill(c,{compact:true})}</div><button type="button" class="inbox-row-menu" data-inbox-menu aria-label="Opções da conversa com ${escapeHtml(contactDisplayName(c))}" aria-haspopup="menu" aria-expanded="false">${icon('more')}</button>
  </div>`;
}

let olderMessageRequest=null;
function conversationHistory(conversation,readOnly=false) {
  const key=`${scopedPreference('history')}:${conversation.id}`,pending=olderMessageRequest?.key===key;
  let previousDay=null;
  const today=dateKey(new Date());
  const visible=conversation.message_filter?conversation.filtered_messages||[]:conversation.messages;
  const pendingText=readOnly||conversation.message_filter?[]:pendingTextByConversation.get(draftKey(conversation.id))||[];
  const savedMessages=visible.filter(m=>m.type!=='reaction'&&m.id>(conversation.inbox_preferences?.clear_before||0)).filter(m=>conversation.message_filter==='hidden'||!(conversation.message_preferences?.hidden||[]).includes(m.id));
  const content=[...savedMessages,...pendingText].map(message=>{
    const date=dateFromUtc(message.created_at),day=dateKey(date);
    const divider=day!==previousDay?`<div class="date-divider">${Number.isFinite(date.getTime())?escapeHtml(day===today?'Hoje':date.toLocaleDateString('pt-BR')):'Data indisponível'}</div>`:'';
    previousDay=day;return divider+renderMessage(message,conversation,readOnly);
  }).join('');
  if(readOnly||conversation.message_filter)return content||'<p class="message-filter-empty">Nenhuma mensagem encontrada.</p>';
  return (conversation.message_page?.has_older?`<div class="older-messages"><button type="button" class="ghost-button" data-load-older ${pending?'disabled':''}>${pending?'Carregando…':'Carregar mensagens anteriores'}</button></div>`:'')+content;
}
async function loadOlderMessages() {
  const conversation=state.selectedConversation,company=state.user?.companyId,scope=scopedPreference('history'),inboxVersion=state.inboxRequestId;
  if(!conversation?.message_page?.has_older)return;
  const key=`${scope}:${conversation.id}`;if(olderMessageRequest?.key===key)return;
  const request={key};olderMessageRequest=request;
  const button=document.querySelector('[data-load-older]');if(button){button.disabled=true;button.textContent='Carregando…';}
  try{
    const result=await api(`/api/conversations/${conversation.id}?message_limit=50&before_id=${conversation.message_page.oldest_id}`);
    if(state.view!=='inbox'||scope!==scopedPreference('history')||inboxVersion!==state.inboxRequestId||state.selectedConversation?.id!==conversation.id)return;
    const current=state.selectedConversation;
    current.messages=[...new Map([...result.messages,...current.messages].map(m=>[m.id,m])).values()].sort((a,b)=>dateFromUtc(a.created_at)-dateFromUtc(b.created_at)||a.id-b.id);
    current.message_page=result.message_page;
    const scroll=document.querySelector('#message-scroll');
    if(scroll){const height=scroll.scrollHeight,top=scroll.scrollTop;olderMessageRequest=null;const oldIds=new Set([...scroll.querySelectorAll('[data-message-id]')].map(node=>Number(node.dataset.messageId)));scroll.querySelector('.older-messages')?.remove();const previous={...current,messages:result.messages.filter(message=>!oldIds.has(Number(message.id)))};scroll.insertAdjacentHTML('afterbegin',conversationHistory(previous));voicePlayersCleanup=bindVoicePlayers(document.querySelector('#view-inbox'));scroll.scrollTop=top+scroll.scrollHeight-height;conversationViewportBinding?.refresh();rememberConversation(current);markRenderedConversation();}
  }catch(error){if(state.user?.companyId===company&&scope===scopedPreference('history')&&inboxVersion===state.inboxRequestId&&state.selectedConversation?.id===conversation.id)toast('Histórico não carregado',error.message,'error');}
  finally{
    if(olderMessageRequest===request)olderMessageRequest=null;
    if(state.user?.companyId===company&&scope===scopedPreference('history')&&inboxVersion===state.inboxRequestId&&state.selectedConversation?.id===conversation.id){const retry=document.querySelector('[data-load-older]');if(retry){retry.disabled=false;retry.textContent='Carregar mensagens anteriores';}}
  }
}

function renderChat(c) {
  return `<section class="chat-column">
    <header class="chat-header"><button class="back-to-list" id="back-to-list" aria-label="Voltar para conversas">${icon('chevron')}</button>${contactAvatar(c)}<div class="chat-header-copy"><strong>${escapeHtml(contactDisplayName(c))}</strong><span>${c.channel==='instagram'?'Instagram · Atendimento humano':c.mode === 'human' ? 'Atendimento humano' : c.mode === 'copilot' ? 'IA em modo copiloto' : `${escapeHtml(agentLabel(c))} está atendendo`}</span></div><div class="chat-header-actions"><button title="Agendar follow-up ou lembrete" id="schedule-conversation" ${canUse(state.user,'conversations.edit')?'':'disabled'}>${icon('calendar')}<span>Agendar</span></button><button title="Ligar para o contato" aria-label="Ligar para o contato">${icon('phone')}</button><button title="Informações do contato" aria-label="${contactDetailsAreOpen() ? 'Fechar informações do contato' : 'Abrir informações do contato'}" id="toggle-details" type="button" aria-controls="contact-detail" aria-expanded="${contactDetailsAreOpen()}" >${icon('contact')}</button><button id="close-conversation-view" type="button" title="Sair da conversa (Esc)" aria-label="Sair da conversa" aria-keyshortcuts="Escape">${icon('x')}</button></div></header>
    ${messageToolsBar(c)}<div class="messages" id="message-scroll">${conversationHistory(c)}</div>
    <form class="chat-composer" id="message-form"><div class="composer-toolbar"><div class="composer-settings"><button type="button" class="message-signature-button" id="edit-message-signature" title="Definir o nome do atendente na assinatura">Assinatura do atendente</button><button type="button" id="conversation-ai-switch" role="switch" aria-checked="${c.mode==='autopilot'}" title="Permitir ou pausar as respostas automáticas da IA somente nesta conversa"><span class="ai-switch-track"></span><span>IA ${c.mode==='autopilot'?(c.agent_available===false?'permitida':'ligada'):'desligada'}</span></button></div><div class="mode-banner">${icon(c.mode === 'human' ? 'users' : 'spark')} ${c.mode === 'human' ? 'Você assumiu esta conversa' : 'Ao responder, a conversa passa para atendimento humano'}</div></div><div id="reply-preview" hidden></div><div class="composer-box"><div class="composer-leading"><button type="button" id="toggle-emoji" title="Emoji" aria-label="Escolher emoji" aria-expanded="false">${icon('smile')}</button>${chatToolsHtml()}<button type="button" id="toggle-attachments" title="Anexar" aria-label="Anexar arquivo" aria-expanded="false" aria-controls="attachment-menu">${icon('paperclip')}</button></div><textarea name="content" rows="1" placeholder="Digite uma mensagem" required></textarea><div class="composer-actions"><button type="button" id="record-audio" title="Gravar áudio" aria-label="Gravar áudio">${icon('mic')}</button><span class="recording-status" id="recording-status"></span><button type="submit" class="send-button" title="Enviar mensagem" aria-label="Enviar mensagem"><span>Enviar</span>${icon('send')}</button></div></div></form>
  </section>`;
}

function messageDeliveryStatus(message){
 if(message.status==='pending'){
  if(message.metadata?.provider_accepted)return '<span class="message-delivery message-status status-sent" role="status" title="Recebida pelo WhatsApp para envio"><span>Enviada</span><span class="message-status-mark" aria-hidden="true">✓</span></span>';
  return '<span class="message-delivery pending" role="status">◷ Enviando…</span>';
 }
 if(message.status==='unconfirmed'&&message.metadata?.provider_accepted)return '<span class="message-delivery pending" role="status">Aceita pelo WhatsApp · histórico pendente</span>';
 if(message.status==='unconfirmed'&&message.metadata?.delivery_error?.code==='WHATSAPP_WINDOW_CLOSED')return '<span class="message-delivery failed" role="status">Janela de atendimento encerrada</span>';
 if(message.status==='unconfirmed')return '<span class="message-delivery failed" title="Confira o histórico do WhatsApp antes de reenviar">Envio não confirmado</span>';
 const info=message.metadata?.simulated?['Simulação','','simulated']:({queued:['Na fila','◷','queued'],sent:['Enviada','✓','sent'],delivered:['Entregue','✓✓','delivered'],read:['Lida','✓✓','read'],failed:['Falha no envio','!','failed']})[message.status]||['Status indisponível','','unknown'];
 let reason='';if(message.status==='failed'){try{const detail=typeof message.metadata?.delivery_error==='string'?JSON.parse(message.metadata.delivery_error):message.metadata?.delivery_error;if(detail)reason=`WhatsApp ${detail.code||''}: ${detail.message||'Envio recusado pelo provedor.'}`;}catch{}}
 return `<span class="message-status status-${info[2]}" aria-label="${info[0]}" title="${escapeHtml(reason||info[0])}"><span>${info[0]}</span><span class="message-status-mark" aria-hidden="true">${info[1]}</span></span>`;
}
async function openMessageSignature(){
 const scope=scopedPreference('signature'),conversationId=state.selectedConversation?.id,signature=await api('/api/preferences/message-signature'+(conversationId?'?conversation_id='+conversationId:''));if(scope!==scopedPreference('signature'))return;
 const host=document.querySelector('#detail-modal-content'),assigned=signature.attendant_id||'';
 host.innerHTML=`<h2>Assinatura do atendente</h2><p>Selecione quem atende esta conversa. O nome acompanha a assinatura das mensagens e o responsável dos negócios sem outro atendente definido.</p><form id="message-signature-form"><label>Atendente<select name="attendant_id"><option value="">- Selecionar atendente -</option>${signature.attendants.map(person=>`<option value="${person.id}" ${Number(person.id)===Number(assigned)?'selected':''}>${escapeHtml(person.name)}</option>`).join('')}</select></label><label><input name="enabled" type="checkbox" ${signature.enabled?'checked':''}> Assinar novas mensagens com o nome selecionado</label><p role="alert" data-error></p><div class="modal-actions"><button type="button" class="ghost-button" data-cancel-signature>Cancelar</button><button type="submit" class="primary-button">Salvar atendente</button></div></form>`;
 openModal('detail-modal');host.querySelector('[data-cancel-signature]').onclick=closeModals;host.querySelector('[name=attendant_id]').onchange=event=>host.querySelector('[name=enabled]').checked=Boolean(event.target.value);
 host.querySelector('form').onsubmit=async event=>{event.preventDefault();const form=event.target,button=form.querySelector('[type=submit]');button.disabled=true;try{const id=form.elements.attendant_id.value;await api('/api/preferences/message-signature',{method:'PUT',timeoutMs:90_000,body:{attendant_id:id?Number(id):null,enabled:form.elements.enabled.checked,conversation_id:conversationId}});if(scope!==scopedPreference('signature'))return;if(state.selectedConversation?.id===conversationId)state.selectedConversation.assigned_to=id?Number(id):null;closeModals();toast('Atendente selecionado','Responsável e assinatura atualizados.');}catch(error){form.querySelector('[data-error]').textContent=error.message;button.disabled=false;}};
}

function messageTextHtml(message){
 const text=String(message.content||'');
 if(message.type==='audio'&&text==='[Áudio enviado pelo atendente]')return '';
 const signature=message.direction==='outbound'&&['human','system'].includes(message.sender_type)?text.match(/^\*([^*\r\n]{1,101}:)\*\n\n([\s\S]*)$/):null;
 if(signature)return `<strong class="message-attendant-name">${escapeHtml(signature[1])}</strong>\n\n${linkifyMessageText(signature[2])}`;
 return linkifyMessageText(({ '[unsupported]':'Mensagem em formato ainda não disponível', '[image]':'Imagem recebida', '[sticker]':'Figurinha recebida' })[text]||text);
}

function renderMessage(message, conversation,readOnly=false) {
  if(message.type==='reaction')return '';
  const outbound = message.direction === 'outbound';
  const chatbot=message.metadata?.chatbot;
  const ai = message.sender_type === 'ai'&&!chatbot;
  return `<div data-message-id="${escapeHtml(message.id)}" class="message ${outbound ? 'outbound' : ''} ${ai ? 'ai' : ''}">
    ${outbound ? `<span class="avatar ${ai ? '' : 'avatar-dark'}">${chatbot?'BOT':ai ? 'IA' : message.sender_avatar || 'AM'}</span>` : contactAvatar(conversation, 'avatar')}
    <div class="message-bubble">${readOnly?'':`<button type="button" class="message-menu-trigger" data-message-menu="${escapeHtml(message.id)}" aria-label="Abrir ações da mensagem" aria-expanded="false">⌄</button>`}${messageExtras(message,conversation)}${chatbot?`<span class="ai-label">${icon('pipeline')} Chatbot${chatbot.name?` · ${escapeHtml(chatbot.name)}`:''}</span>`:ai ? `<span class="ai-label">${icon('spark')} Resposta autónoma</span>` : ''}${attachmentMessageHtml(message)??richMessageBody(message,conversation.rich_media_enabled)??`${message.type === 'audio' ? `${message.metadata?.transcribed?`<span class="audio-message">${icon('mic')} Áudio transcrito pela IA</span>`:''}${message.metadata?.audio_data?`${voicePlayerHtml(message.metadata.audio_data,{duration:message.metadata.duration_seconds,waveform:message.metadata.waveform||[]})}`:''}` : ''}<p>${messageTextHtml(message)}</p>`}${ai&&!readOnly?`<button type="button" class="ai-correction-button" data-correct-ai="${message.id}">${icon('settings')} Ajustar aprendizado</button>`:''}<div class="message-reactions">${[message.metadata?.reaction,message.metadata?.reaction_received].filter(Boolean).map(e=>`<span>${escapeHtml(e)}</span>`).join('')}</div><div class="message-info"><time>${dateFromUtc(message.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time>${outbound ? messageDeliveryStatus(message) : ''}</div></div>
  </div>`;
}

function contactDetailsAreOpen() {
  return state.inboxDetailsOpen ?? !window.matchMedia('(max-width: 1120px)').matches;
}

function setContactDetailsOpen(open) {
  state.inboxDetailsOpen = Boolean(open);
  const panel = document.querySelector('#contact-detail');
  const toggle = document.querySelector('#toggle-details');
  if (!panel || !toggle) return;
  const layout=document.querySelector('#view-inbox .inbox-layout');
  setAnimatedContactPanel({layout,panel,open:state.inboxDetailsOpen,reflow:()=>inboxResize?.reflow()});
  toggle.setAttribute('aria-expanded', String(state.inboxDetailsOpen));
  toggle.setAttribute('aria-label', state.inboxDetailsOpen ? 'Fechar informações do contato' : 'Abrir informações do contato');
  if (state.inboxDetailsOpen){panel.querySelector('#detail-close')?.focus();void mountBusinessContext();scheduleInboxLive(0);}
  else toggle.focus();
}

function contactActivityList(c){
 const schedules=(c.schedules||[]).filter(item=>['scheduled','failed'].includes(item.status)),tasks=(c.tasks||[]).filter(task=>task.status==='pending');
 return `${schedules.map(item=>`<span><i>${icon('send')}</i><span><b>${item.status==='failed'?'Mensagem não enviada':'Mensagem agendada'}</b>${item.last_error?`<small class="schedule-error">${escapeHtml(item.last_error)}</small>`:''}<small>${escapeHtml(item.payload?.content||'')}</small><time>${new Date(item.send_at).toLocaleString('pt-BR')}</time></span>${item.status==='scheduled'&&canUse(state.user,'conversations.edit')?`<button type="button" data-cancel-schedule="${item.id}" aria-label="Cancelar mensagem agendada" title="Cancelar mensagem agendada">${icon('x')}</button>`:''}</span>`).join('')}${tasks.map(task=>`<button type="button" class="conversation-task-link" data-chat-task="${task.id}" ${canUse(state.user,'tasks.edit')?'':'disabled'}><i>${taskIcon(taskDefinition(task,taskCatalog.items).icon,taskDefinition(task,taskCatalog.items).color)}</i><span><b>${escapeHtml(task.title)}</b><small>${escapeHtml(task.description||'Tarefa do contato')}</small><time>${task.due_at?new Date(task.due_at).toLocaleString('pt-BR'):'Sem prazo'}</time></span></button>`).join('')}${!schedules.length&&!tasks.length?'<p>Nenhuma mensagem agendada ou tarefa pendente.</p>':''}`;
}
function bindContactActivityActions(){
 document.querySelectorAll('#contact-activity-list [data-chat-task]').forEach(button=>button.onclick=()=>void openTaskModal(null,state.selectedConversation.tasks.find(task=>String(task.id)===button.dataset.chatTask)));
 document.querySelectorAll('#contact-activity-list [data-cancel-schedule]').forEach(button=>button.onclick=async()=>{
  const conversation=state.selectedConversation,scope=scopedPreference('contact-actions'),headers=companyRequestHeaders();
  if(!conversation||!confirm('Cancelar esta mensagem agendada?'))return;
  button.disabled=true;
  try{await api(`/api/scheduled-messages/${button.dataset.cancelSchedule}`,{method:'DELETE',headers});if(scope!==scopedPreference('contact-actions')||state.selectedConversation?.id!==conversation.id)return;const schedule=conversation.schedules.find(item=>String(item.id)===button.dataset.cancelSchedule);if(schedule)schedule.status='cancelled';const list=document.querySelector('#contact-activity-list');if(list){list.innerHTML=contactActivityList(conversation);bindContactActivityActions();}toast('Agendamento cancelado','A mensagem não será enviada.');}
  catch(error){if(scope===scopedPreference('contact-actions'))toast('Não foi possível cancelar',error.message,'error');}
  finally{if(button.isConnected)button.disabled=false;}
 });
}
function contactSummaryProgressText(progress,method=null){
 if(['unavailable','failed'].includes(progress?.status))return `${progress.status==='unavailable'?'Resumo por IA indisponível.':'Não foi possível concluir o resumo por IA.'} ${method==='model'?'O último resumo concluído foi preservado e pode não incluir as mensagens mais recentes.':'As informações exibidas são locais; a análise por IA ainda não foi concluída.'} Uma nova tentativa será feita automaticamente; você também pode tentar atualizar agora.`;
 if(method==='local'&&progress?.complete!==false)return 'Informações locais da conversa. Nenhum resumo por IA foi concluído para este histórico.';
 if(progress?.status==='pending')return 'Resumo por IA aguardando processamento automático. As informações exibidas são locais.';
 if(!progress||progress.complete!==false)return '';
 const total=Number(progress.total_characters)||Number(progress.total_messages)||0;
 const processed=Number(progress.total_characters)?Number(progress.processed_characters)||0:Number(progress.processed_messages)||0;
 const percent=total?Math.max(0,Math.min(99,Math.floor(processed/total*100))):0;
 return `${method==='local'?'Informações locais enquanto a IA analisa o histórico. ':''}Analisado: ${percent}% da conversa. Atualize novamente para continuar e concluir o resumo.`;
}
function syncContactSummary(conversation){
 if(Object.hasOwn(conversation,'chatbot_run'))syncConversationChatbot(conversation);
 const enabled=conversation.summary_enabled!==false;
 const summary=document.querySelector('[data-contact-summary]'),action=document.querySelector('[data-contact-next-action]');
 if(summary){if(!enabled)summary.textContent='O Resumo do Atenva está desativado nas Configurações de Inteligência da empresa.';else if(conversation.grounded_summary)summary.textContent=conversation.grounded_summary;}
 if(action){action.hidden=!enabled;if(!enabled)action.textContent='';else if(conversation.summary_next_action)action.textContent=conversation.summary_next_action;}
 const heading=document.querySelector('[data-contact-next-action-heading]');if(heading)heading.hidden=!enabled;
 const refresh=document.querySelector('#refresh-summary');if(refresh){refresh.hidden=!enabled;if(!enabled)refresh.disabled=true;else if(conversation.summary_enabled===true&&!refresh.hasAttribute?.('aria-busy'))refresh.disabled=!canUse(state.user,'conversations.edit');}
 const progress=document.querySelector('[data-contact-summary-progress]');if(progress){const text=contactSummaryProgressText(conversation.summary_progress,conversation.summary_method);progress.textContent=text;progress.hidden=!text;}
 const activity=document.querySelector('#contact-activity-list'),key=JSON.stringify([conversation.schedules,conversation.tasks]);if(activity&&activity.dataset.activityKey!==key&&!activity.contains(document.activeElement)){activity.innerHTML=contactActivityList(conversation);activity.dataset.activityKey=key;bindContactActivityActions();}
 const section=document.querySelector('[data-contact-business-section]');if(section)section.hidden=!['lead','prospect','customer'].includes(contactType(conversation));
}
async function refreshContactSummary(event){
 const conversation=state.selectedConversation,button=event.currentTarget,context=lazyWorkspaceContext('inbox'),headers=companyRequestHeaders();
 const current=()=>context.isCurrent()&&Number(state.selectedConversation?.id)===Number(conversation?.id);
 if(!conversation||conversation.summary_enabled===false||button.disabled||!current())return;button.disabled=true;button.setAttribute('aria-busy','true');button.innerHTML=`${icon('spark')} Atualizando…`;
 try{
  const result=await context.api(`/api/conversations/${conversation.id}/summary`,{method:'POST',headers,timeoutMs:90000,body:{resume:conversation.summary_progress?.complete===false}});
  if(!current())return;
  if(state.selectedConversation.summary_enabled===false)return;
  const values={summary_enabled:result.summary_enabled!==false,summary:result.summary,grounded_summary:result.grounded_summary,summary_next_action:result.summary_next_action,summary_updated_at:result.summary_updated_at,summary_method:result.summary_method,summary_progress:result.summary_progress,summary_stale:result.summary_stale===true,summary_fallback_reason:result.summary_fallback_reason||null};
  Object.assign(conversation,values);Object.assign(state.selectedConversation,values);
  syncContactSummary(state.selectedConversation);
  if(['unavailable','failed'].includes(result.summary_progress?.status))toast(result.summary_progress.status==='unavailable'?'Resumo por IA indisponível':'Não foi possível concluir o resumo',contactSummaryProgressText(result.summary_progress,result.summary_method),'error');
  else if(result.summary_method==='local'&&result.summary_progress?.complete!==false)toast('Informações locais atualizadas','Ainda não há histórico suficiente para concluir um resumo por IA.');
  else toast(result.summary_progress?.complete===false?'Resumo em atualização':'Resumo atualizado',result.summary_progress?.complete===false?'O progresso foi salvo. A análise automática continuará; você também pode atualizar novamente.':'O contexto da conversa e o próximo passo foram revisados.');
 }catch(error){if(current()&&!error.staleRequest){if(error.code==='INTELLIGENCE_DISABLED'){state.selectedConversation.summary_enabled=false;syncContactSummary(state.selectedConversation);}toast('Não foi possível atualizar o resumo',error.message,'error');}}
 finally{if(current()&&button.isConnected){button.disabled=conversation.summary_enabled===false||!canUse(state.user,'conversations.edit');button.removeAttribute('aria-busy');button.innerHTML=`${icon('spark')} Atualizar resumo`;}}
}
async function classifySidebarContact(event){
 const select=event.target,conversation=state.selectedConversation,previous=contactType(conversation),scope=scopedPreference('contact-classification'),headers=companyRequestHeaders();
 if(!conversation)return;select.disabled=true;
 try{
  const result=await api(`/api/contacts/${conversation.contact_id}/commercial-type`,{method:'PATCH',headers,body:{commercial_type:select.value}});
  if(scope!==scopedPreference('contact-classification'))return;
  conversation.commercial_type=result.commercial_type;
  state.conversations.forEach(item=>{if(item.contact_id===conversation.contact_id)item.commercial_type=result.commercial_type;});
  const profile=await api(`/api/conversations/${conversation.id}?message_limit=1`,{headers,fresh:true});
  if(scope!==scopedPreference('contact-classification')||state.selectedConversation?.id!==conversation.id)return;
  const {messages,message_page,...metadata}=profile;Object.assign(conversation,metadata);syncContactSummary(conversation);
  const section=document.querySelector('[data-contact-business-section]');if(section)section.hidden=!['lead','prospect','customer'].includes(contactType(conversation));
  const fields=document.querySelector('#contact-business-fields');if(fields)fields.innerHTML=contactBusinessFields(conversation,{compact:true});
  const context=document.querySelector('#conversation-business-context');if(context){context.innerHTML='';delete context.dataset.loading;void mountBusinessContext();}
  const activity=document.querySelector('#contact-activity-list');if(activity){activity.innerHTML=contactActivityList(conversation);bindContactActivityActions();}
  const list=document.querySelector('#conversation-list');if(list)updateInboxList(list,filteredInboxRows(),conversation.id);
  toast('Tipo de contato atualizado',contactType(conversation)==='lead'?'O lead fica disponível nos funis e nas métricas.':'O contato permanece nas conversas e nos contatos, fora dos funis e das métricas.');
 }catch(error){if(scope===scopedPreference('contact-classification')){select.value=contactType(conversation)||previous;toast('Não foi possível classificar',error.message,'error');}}
 finally{if(select.isConnected)select.disabled=!canUse(state.user,'deals.edit');}
}
function contactCompanySummaryMarkup(person){
 const company=person.company_record;
 const fields=company?[['Empresa',company.name],['Razão social',company.legal_name],['CNPJ',company.cnpj],['E-mail',company.email],['Telefone',company.phone],['Endereço',company.address],['Site',company.website||company.domain],['Redes sociais',company.socials],['Segmento da empresa',company.segment]]:[['Empresa',person.company||'Sem empresa vinculada']];
 return fields.map(([label,value])=>`<div class="detail-field"><span>${label}</span><strong>${escapeHtml(value||'Não informado')}</strong></div>`).join('');
}
function renderContactDetail(c) {
  const businessAllowed=['lead','prospect','customer'].includes(contactType(c));
  return `<aside class="detail-column ${contactDetailsAreOpen() ? 'open' : ''}" id="contact-detail" aria-label="Informações do contato" ${contactDetailsAreOpen() ? '' : 'hidden'}><div class="contact-detail-heading"><strong>Contato</strong><button type="button" class="detail-edit-button" id="edit-contact-side">Editar dados</button><button type="button" class="detail-close" id="detail-close" aria-label="Fechar informações do contato" title="Fechar informações do contato">${icon('x')}</button></div><div class="detail-profile">${contactAvatar(c)}<div><h3>${escapeHtml(contactDisplayName(c))}</h3><p>${escapeHtml(c.company || 'Sem empresa informada')}</p></div></div>
    <div class="detail-section" data-contact-business-section ${businessAllowed?'':'hidden'}><h4>Negócio</h4><div id="contact-business-fields">${contactBusinessFields(c,{compact:true})}</div><div id="conversation-business-context" class="workflow-business-context"></div></div>
    <div class="detail-section contact-detail-section"><h4>Pessoa</h4><details class="contact-detail-options"><summary>Classificação</summary><label class="contact-commercial-label">Tipo de contato<select id="contact-commercial-type" aria-label="Tipo de contato" ${canUse(state.user,'deals.edit')?'':'disabled'}>${contactTypeOptions(c).map(([value,label])=>`<option value="${escapeHtml(value)}" ${contactType(c)===value?'selected':''}>${escapeHtml(label)}</option>`).join('')}</select><small>Somente Lead aparece nos funis e nas métricas. Os demais tipos ficam nas conversas e nos contatos, com o histórico preservado.</small></label></details><div id="contact-detail-values">${[['Telefone',c.channel==='instagram'||String(c.phone||'').startsWith('instagram:')?'Instagram Direct':/^(?:manual:|import:|meta-lead:)/.test(String(c.phone||''))?'':c.phone],['E-mail',c.email],['Rede social',c.social??parseJson(c.custom_fields).social],['Cargo',c.job_title??parseJson(c.custom_fields).job_title],['Endereço',c.address??parseJson(c.custom_fields).address??c.location]].map(([label,value])=>`<div class="detail-field"><span>${label}</span><strong>${escapeHtml(value||'Não informado')}</strong></div>`).join('')}</div></div>
    <div class="detail-section"><h4>Empresa</h4><div data-contact-company-summary>${contactCompanySummaryMarkup(c)}</div></div>
    <details class="contact-extra-details"><summary>Mais opções do contato</summary>
    <div class="detail-section contact-owner-transfer" id="contact-owner-transfer"><h4>Responsável do negócio</h4><p class="contact-owner-transfer-note" role="status">Abra as informações do contato para escolher o responsável.</p></div>
    <div class="detail-section"><h4>Resumo do Atenva</h4><div class="ai-summary" aria-live="polite"><p data-contact-summary>${escapeHtml(c.summary_enabled===false?'O Resumo do Atenva está desativado nas Configurações de Inteligência da empresa.':c.grounded_summary || (Object.hasOwn(c,'tasks')?'Ainda não há informações suficientes.':'Carregando resumo…'))}</p><strong data-contact-next-action-heading ${c.summary_enabled===false?'hidden':''}>Próxima ação</strong><p data-contact-next-action ${c.summary_enabled===false?'hidden':''}>${escapeHtml(c.summary_next_action || 'Atualize o resumo para definir o próximo passo.')}</p><small data-contact-summary-progress ${contactSummaryProgressText(c.summary_progress,c.summary_method)?'':'hidden'}>${escapeHtml(contactSummaryProgressText(c.summary_progress,c.summary_method))}</small><button type="button" class="link-button" id="refresh-summary" ${c.summary_enabled===false?'hidden':''} ${c.summary_enabled!==false&&canUse(state.user,'conversations.edit')?'':'disabled'}>${icon('spark')} Atualizar resumo</button></div></div>
    <div class="detail-section contact-activity-section"><h4>Atividades do contato</h4><div class="conversation-reminder-actions"><button type="button" class="soft-button" id="schedule-conversation-side" ${canUse(state.user,'conversations.edit')?'':'disabled'}>${icon('send')} Agendar mensagem</button><button type="button" class="soft-button" id="chat-view-tasks">${icon('calendar')} Ver tarefas do contato</button><button type="button" class="soft-button" id="chat-new-task" ${canUse(state.user,'tasks.create')?'':'disabled'}>${icon('plus')} Criar tarefa</button></div><div class="conversation-reminder-list" id="contact-activity-list">${contactActivityList(c)}</div></div>

    ${c.channel==='instagram'?'':'<div class="detail-section conversation-chatbot" id="conversation-chatbot"><h4>Chatbot</h4><p class="conversation-chatbot-note" role="status">Abra as informações do contato para escolher um chatbot.</p></div>'}
    <div class="detail-section"><button type="button" class="soft-button" id="toggle-mode" style="width:100%" ${canUse(state.user,'conversations.edit')?'':'disabled'}>${c.mode !== 'autopilot' ? `${icon('spark')} Devolver para o ${escapeHtml(agentLabel(c))}` : `${icon('users')} Assumir conversa`}</button></div></details>
  </aside>`;
}

const contactOwnerTransferBindings=new WeakMap();
function syncContactOwnerTransfer(conversation){const root=document.querySelector('#contact-owner-transfer');if(root&&conversation.id===state.selectedConversation?.id&&Object.hasOwn(conversation,'assigned_to'))contactOwnerTransferBindings.get(root)?.sync(conversation.assigned_to);}
async function mountContactOwnerTransfer(){
 const root=document.querySelector('#contact-owner-transfer'),conversation=state.selectedConversation,id=conversation?.id;
 if(!root||!id||!contactDetailsAreOpen()||root.dataset.ownerLoading||contactOwnerTransferBindings.has(root))return;
 root.dataset.ownerLoading='1';const context=lazyWorkspaceContext('inbox'),current=()=>context.isCurrent()&&state.selectedConversation?.id===id&&root.isConnected;
 try{const {createContactOwnerTransfer}=await import('./assets/contact-owner-transfer.js');if(!current())return;const binding=createContactOwnerTransfer({root,conversationId:id,ownerId:conversation.assigned_to,api:context.api,isCurrent:current,canEdit:()=>canUse(state.user,'conversations.edit'),escapeHtml,icon,onChange:result=>{
  if(!current())return;const transfer=result.transfer||result,ownerId=transfer.owner_id===null?null:Number(transfer.owner_id),ownerName=transfer.owner_name||result.owner_name||'',contactId=Number(transfer.contact_id||result.contact_id||conversation.contact_id),conversationIds=new Set((transfer.conversation_ids||result.conversation_ids||[id]).map(Number));
  const {messages,message_page,...profile}=result.conversation||{};
  Object.assign(conversation,profile,{assigned_to:ownerId});Object.assign(state.selectedConversation,profile,{assigned_to:ownerId});syncContactIdentity(state.selectedConversation);
  for(const item of state.conversations){if(Number(item.contact_id)===contactId||conversationIds.has(Number(item.id))){item.assigned_to=ownerId;if(item.business)item.business={...item.business,owner_id:ownerId,owner_name:ownerName};}}
  for(const conversationId of conversationIds){conversationReads.invalidatePrefix(conversationReadPrefix(conversationId));conversationSnapshots.invalidatePrefix(conversationReadPrefix(conversationId));}conversationSnapshotRevision++;
  const fields=document.querySelector('#contact-business-fields');if(fields)fields.innerHTML=contactBusinessFields(state.selectedConversation,{compact:true});
  state.inboxListVersion='';state.conversationsLoadedAt=0;scheduleInboxLive(0);toast(ownerId===null?'Responsável removido':'Contato transferido',ownerId===null?'O contato, as conversas e os negócios em aberto estão sem responsável.':`${ownerName||'A pessoa selecionada'} agora é responsável pelo contato e pelos negócios em aberto.`);
 }});contactOwnerTransferBindings.set(root,binding);await binding.load();}
 catch(error){if(current()){root.innerHTML=`<h4>Responsável do negócio</h4><p class="contact-owner-transfer-note" role="alert">${escapeHtml(error.message||'Não foi possível carregar os responsáveis.')}</p><button type="button" class="ghost-button" data-owner-retry>Tentar novamente</button>`;root.querySelector('[data-owner-retry]').onclick=()=>void mountContactOwnerTransfer();}}
 finally{delete root.dataset.ownerLoading;}
}

const conversationChatbotBindings=new WeakMap();
function syncConversationChatbot(conversation){const root=document.querySelector('#conversation-chatbot');if(root&&conversation.id===state.selectedConversation?.id)conversationChatbotBindings.get(root)?.sync(conversation.chatbot_run);}
async function mountConversationChatbot(){
 const root=document.querySelector('#conversation-chatbot'),conversation=state.selectedConversation,id=conversation?.id;
 if(!root||!id||conversation.channel==='instagram'||!contactDetailsAreOpen()||root.dataset.chatbotLoading||conversationChatbotBindings.has(root))return;
 root.dataset.chatbotLoading='1';const context=lazyWorkspaceContext('inbox'),current=()=>context.isCurrent()&&state.selectedConversation?.id===id&&root.isConnected;
 try{const {createConversationChatbot}=await import('./assets/conversation-chatbot.js');if(!current())return;const binding=createConversationChatbot({root,conversationId:id,api:context.api,isCurrent:current,canEdit:()=>canUse(state.user,'conversations.edit'),escapeHtml,icon,onChange:({run})=>{
  if(!current())return;state.selectedConversation.chatbot_run=run;const row=state.conversations.find(item=>item.id===id);if(row)row.chatbot_run=run;
  conversationReads.invalidatePrefix(conversationReadPrefix(id));conversationSnapshots.invalidatePrefix(conversationReadPrefix(id));conversationSnapshotRevision++;state.inboxListVersion='';state.conversationsLoadedAt=0;scheduleInboxLive(0);
 }});conversationChatbotBindings.set(root,binding);await binding.load();}
 catch(error){if(current()){root.innerHTML=`<h4>Chatbot</h4><p class="conversation-chatbot-note" role="alert">${escapeHtml(error.message||'Não foi possível carregar os chatbots.')}</p><button type="button" class="ghost-button" data-chatbot-retry>Tentar novamente</button>`;root.querySelector('[data-chatbot-retry]').onclick=()=>void mountConversationChatbot();}}
 finally{delete root.dataset.chatbotLoading;}
}
async function mountBusinessContext(){void mountContactOwnerTransfer();void mountConversationChatbot();const root=document.querySelector('#conversation-business-context'),conversation=state.selectedConversation,id=conversation?.id;if(!root||!id||!['lead','prospect','customer'].includes(contactType(conversation))||!contactDetailsAreOpen()||root.dataset.loading)return;root.dataset.loading='1';if(conversation.business_count<=1&&conversation.business_deal_id){root.innerHTML='<button type="button" class="ghost-button">Histórico e automação</button>';root.querySelector('button').onclick=()=>void openBusinessWorkflow(conversation.business_deal_id);return;}const context=workflowContext(),{mountConversationBusiness}=await import('./assets/pipeline-workflow.js');await mountConversationBusiness({root,...context,conversationId:id,isCurrent:()=>context.isCurrent()&&state.selectedConversation?.id===id,onOpen:dealId=>void openBusinessWorkflow(dealId),onChange:()=>{state.inboxListVersion='';void refreshInboxLive();}});}

function bindInbox({bindList=true,bindChat=true}={}) {
  document.querySelector('#contact-business-fields')?.addEventListener('click',event=>{if(event.target.closest('[data-edit-business]'))void editInboxBusiness(state.selectedConversation);});
  void mountBusinessContext();
  if(bindChat)document.querySelector('#edit-message-signature')?.addEventListener('click',openMessageSignature);
  messageActionsCleanup?.();messageActionsCleanup=null;chatToolsCleanup?.();chatToolsCleanup=null;chatMediaCleanup?.();chatMediaCleanup=null;voiceRecorderCleanup?.();voiceRecorderCleanup=null;voicePlayersCleanup?.();voicePlayersCleanup=null;
  const scroll = document.querySelector('#message-scroll');
  if(state.selectedConversation?.rich_media_enabled){const id=state.selectedConversation.id,scope=scopedPreference('rich-media');chatMediaCleanup=bindChatMedia({root:document.querySelector('#view-inbox'),scope,conversationId:id,api,mediaUrl:conversationMediaUrl,imagePreviews:chatImagePreviews,imageScope:JSON.stringify([scope,csrfToken,state.user?.role,state.user?.companyRole,state.user?.permissions]),isCurrent:()=>state.view==='inbox'&&state.selectedConversation?.id===id&&scopedPreference('rich-media')===scope});}

  if(state.selectedConversation?.channel==='instagram'){
    document.querySelectorAll('#toggle-mode,#conversation-ai-switch,#record-audio,#schedule-conversation,#schedule-conversation-side').forEach(button=>{button.hidden=true;});
    document.querySelectorAll('#contact-side-form input[name=phone]').forEach(input=>{input.disabled=true;});
    const input=document.querySelector('#message-form textarea');if(input){input.maxLength=1000;input.placeholder='Responder pelo Instagram (até 24 horas da última mensagem)';}
  }
  if(bindList)bindInboxList(document.querySelector('#conversation-list'));
  if(scroll)scroll.onclick=event=>{if(event.target.closest('[data-load-older]'))return void loadOlderMessages();const button=event.target.closest('[data-correct-ai]');if(button)openAiCorrection(Number(button.dataset.correctAi));};
  if(bindChat)document.querySelector('#message-form')?.addEventListener('submit', sendMessage);
  {const id=state.selectedConversation?.id,scope=scopedPreference('message-actions');messageActionsCleanup=bindMessageActions({root:document.querySelector('#view-inbox'),api,getConversation:()=>state.selectedConversation,getConversations:()=>state.conversations,isCurrent:()=>state.view==='inbox'&&state.selectedConversation?.id===id&&scope===scopedPreference('message-actions'),onChange:refresh=>{if(refresh){scheduleInboxLive(0);return;}redrawMessageHistory();},onReply:message=>{replyTargets.set(draftKey(id),message);updateReplyPreview();document.querySelector('#message-form textarea')?.focus();},onError:(message,type)=>toast(type==='success'?'Concluído':'Ação da mensagem',message,type||'error')});}

  voicePlayersCleanup=bindVoicePlayers(document.querySelector('#view-inbox'));
  if(state.selectedConversation?.channel!=='instagram'){const id=state.selectedConversation?.id,scope=scopedPreference('voice-recorder'),session=csrfToken,isCurrent=()=>state.view==='inbox'&&state.selectedConversation?.id===id&&scope===scopedPreference('voice-recorder')&&session===csrfToken;voiceRecorderCleanup=bindVoiceRecorder({root:document.querySelector('#view-inbox'),conversationId:id,api,isCurrent,onSent:delivery=>{const message=applyMediaDelivery(delivery,id,isCurrent),status=message?.status||delivery?.status;if(!isCurrent())return;toast(status==='failed'?'Áudio recusado pelo WhatsApp':status==='queued'?'Envio em andamento':'Áudio encaminhado',status==='failed'?'Confira os dados da mensagem para ver o motivo.':'Acompanhe a confirmação de entrega na conversa.',status==='failed'?'error':'success');},onError:message=>toast('Não foi possível enviar o áudio',message,'error')});}
  {const id=state.selectedConversation?.id,scope=scopedPreference('chat-tools'),session=csrfToken,isCurrent=()=>state.view==='inbox'&&state.selectedConversation?.id===id&&scope===scopedPreference('chat-tools')&&session===csrfToken;chatToolsCleanup=bindChatTools({root:document.querySelector('#view-inbox'),api,conversationId:id,whatsapp:state.selectedConversation?.channel!=='instagram',isCurrent,onReconcile:()=>{if(isCurrent())scheduleInboxLive(0);},onSent:delivery=>{const message=applyMediaDelivery(delivery,id,isCurrent),status=message?.status||delivery?.status;if(!isCurrent())return;toast(status==='failed'?'Anexo recusado pelo WhatsApp':status==='queued'?'Envio em andamento':'Anexo encaminhado',status==='failed'?'Confira os dados da mensagem para ver o motivo.':'Acompanhe a entrega na conversa.',status==='failed'?'error':'success');},onError:message=>toast('Não foi possível anexar',message,'error')});}
  document.querySelector('#toggle-mode')?.addEventListener('click', toggleConversationMode);
  if(bindChat)document.querySelector('#conversation-ai-switch')?.addEventListener('click',toggleConversationMode);
  if(bindChat)document.querySelector('.chat-header-actions button[title="Ligar para o contato"]')?.addEventListener('click',()=>{const phone=String(state.selectedConversation?.phone||'').replace(/[^+\d]/g,'');if(phone)window.location.href=`tel:${phone}`;});
  if(bindChat)document.querySelector('#schedule-conversation')?.addEventListener('click', openConversationScheduler);
  document.querySelector('#schedule-conversation-side')?.addEventListener('click',()=>void openConversationScheduler({messageOnly:true}));
  if(bindChat)document.querySelector('#back-to-list')?.addEventListener('click',dismissInboxConversation);
  if(bindChat)document.querySelector('#close-conversation-view')?.addEventListener('click',dismissInboxConversation);
  if(bindChat)document.querySelector('#toggle-details')?.addEventListener('click', () => setContactDetailsOpen(!contactDetailsAreOpen()));
  document.querySelector('#detail-close')?.addEventListener('click', () => setContactDetailsOpen(false));
  document.querySelector('#contact-commercial-type')?.addEventListener('change',classifySidebarContact);
  document.querySelector('#edit-contact-side')?.addEventListener('click',()=>void openCanonicalContactEditor(state.selectedConversation.contact_id));
  document.querySelector('#chat-view-tasks')?.addEventListener('click',()=>void openContextTasks({conversation:state.selectedConversation}));
   document.querySelector('#chat-new-task')?.addEventListener('click', () => openTaskModal(state.selectedConversation));
  bindContactActivityActions();
  document.querySelector('#refresh-summary')?.addEventListener('click',refreshContactSummary);
  document.querySelector('#contact-tag-form')?.addEventListener('submit', async event => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); await api(`/api/contacts/${state.selectedConversation.contact_id}/tags`, { method: 'POST', body: data }); toast('Tag adicionada', 'O contato foi atualizado.'); await renderInbox(state.selectedConversation.id); });
  if(!bindList)return;
  const updateFilteredInbox=()=>{const list=document.querySelector('#conversation-list');if(list)updateInboxList(list,filteredInboxRows(),state.selectedConversation?.id);};
  document.querySelector('#new-manual-conversation')?.addEventListener('click',()=>void openManualConversation());
  let searchFrame=null;const searchScope=scopedPreference('inbox-filters'),searchInput=document.querySelector('#conversation-search');
  searchInput?.addEventListener('input',event=>{state.inboxQuery=event.target.value;if(searchFrame!==null)return;searchFrame=requestAnimationFrame(()=>{searchFrame=null;if(state.view==='inbox'&&searchScope===scopedPreference('inbox-filters')&&searchInput.isConnected)updateFilteredInbox();});});
  document.querySelector('#inbox-folder')?.addEventListener('change',event=>{state.inboxFolder=event.target.value;updateFilteredInbox();});
  bindInboxTagFilter();refreshInboxTags();
  document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{
    state.inboxFilter=button.dataset.filter;document.querySelectorAll('[data-filter]').forEach(item=>{item.classList.toggle('active',item===button);item.setAttribute('aria-pressed',String(item===button));});updateFilteredInbox();
  }));
}

const loadConversationScheduler = () => import('./assets/conversation-scheduler.js');
let conversationSchedulerTicket = 0;
async function openConversationScheduler({messageOnly=false}={}){
 const conversation=state.selectedConversation,scope=scopedPreference('contact-scheduler'),session=csrfToken,headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};if(!conversation||!canUse(state.user,'conversations.edit'))return;
 const navigation = navigationToken;
 const ticket = ++conversationSchedulerTicket;
 const modal = document.querySelector('#detail-modal');
 const wasHidden = modal.hidden;
 const current=()=>navigation===navigationToken&&scope===scopedPreference('contact-scheduler')&&session===csrfToken&&state.selectedConversation?.id===conversation.id&&canUse(state.user,'conversations.edit');
 const canOpen = () => current() && ticket === conversationSchedulerTicket && modal.hidden === wasHidden;
 let openConversationScheduleDialog;
 try {
  ({ openConversationScheduleDialog } = await loadConversationScheduler());
 } catch (error) {
  if (canOpen()) toast('Não foi possível abrir o agendamento', error.message, 'error');
  return;
 }
 if (!canOpen()) return;
 return openConversationScheduleDialog({conversation,messageOnly,host:document.querySelector('#detail-modal-content'),api,headers,isCurrent:()=>current()&&!document.querySelector('#detail-modal').hidden,open:()=>openModal('detail-modal'),close:closeModals,toast,icon,onSaved:async()=>{if(!current())return;refreshNotifications(false);const profile=await api(`/api/conversations/${conversation.id}?message_limit=1`,{headers,fresh:true});if(!current())return;const selected=state.selectedConversation;selected.schedules=profile.schedules;selected.tasks=profile.tasks;const list=document.querySelector('#contact-activity-list');if(list){list.innerHTML=contactActivityList(selected);bindContactActivityActions();}}});
}

function openAiCorrection(messageId) {
  const conversation=state.selectedConversation,messages=conversation?.messages||[];const index=messages.findIndex(message=>Number(message.id)===Number(messageId));const message=messages[index];if(!message)return;
  const scope=scopedPreference('conversation-learning'),session=csrfToken,headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};
  const phone=String(parseJson(message.metadata)?.phone_number_id||(Object.hasOwn(conversation,'agent_phone_number_id')?conversation.agent_phone_number_id:conversation.phone_number_id)||'').trim();
  if(Object.hasOwn(conversation,'agent_phone_number_id')&&!phone){toast('Selecione o número do agente','Abra Agente Atenva e selecione o WhatsApp antes de ensinar uma regra para esta conversa.','error');return;}
  const current=()=>scope===scopedPreference('conversation-learning')&&session===csrfToken&&state.selectedConversation?.id===conversation.id&&!document.querySelector('#detail-modal').hidden;
  const question=[...messages.slice(0,index)].reverse().find(item=>item.direction==='inbound')?.content||'';const host=document.querySelector('#detail-modal-content');
  host.innerHTML=`<div class="modal-icon">${icon('spark')}</div><p class="overline">Autoevolução supervisionada</p><h2>Ensinar com esta conversa</h2><p>Registre o ajuste como uma instrução viva. Depois de salvar, ele passa a orientar as próximas respostas.</p><div class="learning-example"><small>Mensagem do lead</small><p>${escapeHtml(question||'Contexto não identificado')}</p><small>Resposta do agente</small><p>${escapeHtml(({ '[unsupported]':'Mensagem em formato ainda não disponível', '[image]':'Imagem recebida', '[sticker]':'Figurinha recebida' })[message.content] || message.content)}</p></div><form id="conversation-learning-form" class="learning-feedback-form"><label>O que o agente deve aprender?<textarea name="instruction" rows="3" required placeholder="Ex.: Termine todas as respostas comerciais com uma pergunta relevante."></textarea></label><label>Resposta ideal para este caso<textarea name="corrected_response" rows="3" placeholder="Escreva um exemplo melhor, se quiser."></textarea></label><label>Onde essa regra vale?<input name="applies_to" placeholder="Ex.: Toda a jornada, negociação ou objeções" value="Toda a jornada comercial" required></label><div class="modal-actions"><button type="button" class="ghost-button" data-close-modal>Cancelar</button><button class="primary-button" type="submit">Salvar e aplicar agora</button></div></form>`;openModal('detail-modal');
  host.querySelectorAll('[data-close-modal]').forEach(button=>button.addEventListener('click',closeModals));
  host.querySelector('#conversation-learning-form').addEventListener('submit',async event=>{event.preventDefault();if(!current())return;const button=event.currentTarget.querySelector('[type=submit]');if(button.disabled)return;button.disabled=true;try{const data=Object.fromEntries(new FormData(event.currentTarget));await api('/api/agent/learning',{method:'POST',headers,body:{...data,...(phone?{phone_number_id:phone}:{}),source_type:'conversation',source_message_id:message.id,example_question:question,original_response:message.content,approve:true}});if(!current())return;closeModals();toast('Aprendizado aplicado','A nova instrução já orienta as próximas respostas do agente.');}catch(error){if(!current())return;toast('Não foi possível salvar',error.message,'error');button.disabled=false;}});
}

function redrawMessageHistory(){
 const c=state.selectedConversation,scroll=document.querySelector('#message-scroll');if(!c||!scroll)return;
 if(['favorites','pinned','hidden'].includes(c.message_filter))c.filtered_messages=(c.filtered_messages||[]).filter(m=>(c.message_preferences?.[c.message_filter]||[]).includes(m.id));
 const position=captureConversationPosition(scroll);
 scroll.innerHTML=conversationHistory(c);voicePlayersCleanup?.();voicePlayersCleanup=bindVoicePlayers(document.querySelector('#view-inbox'));conversationViewportBinding?.restore(position);markRenderedConversation();
 const bar=document.querySelector('.message-tools-bar');if(bar){const template=document.createElement('template');template.innerHTML=messageToolsBar(c);bar.innerHTML=template.content.firstElementChild.innerHTML;bar.querySelector('#clear-message-filter').hidden=!c.message_filter;if(c.message_filter)bar.querySelector('#message-filter-label').textContent=`${c.filtered_messages?.length||0} resultados`;}
}
function updateReplyPreview(){
 const id=state.selectedConversation?.id,host=document.querySelector('#reply-preview');if(!host)return;
 const reply=replyTargets.get(draftKey(id));host.hidden=!reply;
 if(reply){host.innerHTML=`<div><strong>Respondendo a ${reply.direction==='outbound'?'você':escapeHtml(contactDisplayName(state.selectedConversation))}</strong><span>${escapeHtml(messageSummary(reply).slice(0,200))}</span></div><button type="button" aria-label="Cancelar resposta">×</button>`;host.querySelector('button').onclick=()=>{replyTargets.delete(draftKey(id));updateReplyPreview();document.querySelector('#message-form textarea')?.focus();};}
}
function syncConversationMode(){
 const c=state.selectedConversation;if(!c)return;const active=c.mode==='autopilot',button=document.querySelector('#conversation-ai-switch');
 if(button){button.setAttribute('aria-checked',String(active));button.querySelector('span:last-child').textContent=active?(c.agent_available===false?'IA permitida':'IA ligada'):'IA desligada';button.title=c.agent_available===false?'O agente está pausado nas configurações deste número. Esta opção define a permissão somente nesta conversa.':'Permitir ou pausar as respostas automáticas da IA somente nesta conversa.';}
 const banner=document.querySelector('.mode-banner');if(banner)banner.innerHTML=`${icon(active?'spark':'users')} ${active?(c.agent_available===false?'Agente pausado nas configurações gerais':'IA habilitada nesta conversa'):'Você assumiu esta conversa'}`;
 const heading=document.querySelector('.chat-header-copy>span');if(heading)heading.textContent=active?(c.agent_available===false?'Agente pausado neste número':`${agentLabel(c)} está atendendo`):c.mode==='copilot'?'IA em modo copiloto':'Atendimento humano';
 const side=document.querySelector('#toggle-mode');if(side){side.disabled=!canUse(state.user,'conversations.edit');side.innerHTML=active?`${icon('users')} Assumir conversa`:`${icon('spark')} Devolver para o ${escapeHtml(agentLabel(c))}`;}if(button)button.disabled=!canUse(state.user,'conversations.edit');
}
function applyMediaDelivery(delivery,conversationId,isCurrent){
 const conversation=state.selectedConversation;
 if(!isCurrent()||state.view!=='inbox'||conversation?.id!==conversationId)return null;
 const message=delivery?.message;
 if(!Number.isSafeInteger(message?.id)||message.id<=0||message.conversation_id!==conversationId||message.direction!=='outbound'){
  // Older servers can still be reconciled through the incremental live feed.
  scheduleInboxLive(0);return null;
 }
 const messages=conversation.messages,existing=messages.find(item=>item.id===message.id),previous=existing?{...existing}:null;
 const rank={pending:0,queued:1,sent:2,delivered:3,read:4,failed:5};
 const metadata={...existing?.metadata,...message.metadata};
 if(existing){
  for(const field of ['reaction','reaction_received','transcript'])if(existing.metadata?.[field]!==undefined)metadata[field]=existing.metadata[field];
  if(existing.metadata?.transcribed)metadata.transcribed=true;
  if(existing.metadata?.delivery_times)metadata.delivery_times={...metadata.delivery_times,...existing.metadata.delivery_times};
  if(existing.status==='failed'&&existing.metadata?.delivery_error)metadata.delivery_error=existing.metadata.delivery_error;
 }
 const confirmed=existing?{...existing,...message,metadata,status:(rank[existing.status]??0)>(rank[message.status]??0)?existing.status:message.status}:message;
 if(existing)Object.assign(existing,confirmed);else messages.push(confirmed);
 const chronological=(a,b)=>dateFromUtc(a.created_at)-dateFromUtc(b.created_at)||Number(a.id)-Number(b.id);
 messages.sort(chronological);conversation.mode='human';
 const row=state.conversations.find(item=>item.id===conversationId),list=document.querySelector('#conversation-list');
 if(row&&Number(row.last_message_id||0)<=message.id){
  Object.assign(row,{last_message_id:message.id,last_preview_message_id:null,last_message:message.content,last_message_at:message.created_at,last_sender:'human',mode:'human'});
  const preview=list?.querySelector(`[data-inbox-row="${conversationId}"] .inbox-row-preview p`);
  if(preview){preview.textContent=messageSummary(confirmed);delete preview.dataset.inboxPreviewMessage;}
 }
 const scroll=document.querySelector('#message-scroll'),node=scroll?.querySelector(`[data-message-id="${message.id}"]`);
 if(node){
  const avatar=node.querySelector('.avatar');if(avatar&&confirmed.sender_avatar)avatar.textContent=confirmed.sender_avatar;
  const media=confirmed.metadata?.media,mediaNode=node.querySelector('[data-chat-media]');
  if(conversation.rich_media_enabled&&['image','sticker','video','document'].includes(confirmed.type)&&media){
   if(!mediaNode){
    // An early echo can contain just "[document]". Enrich only this bubble.
    node.outerHTML=renderMessage(confirmed,conversation);voicePlayersCleanup=bindVoicePlayers(document.querySelector('#view-inbox'));
   }else{
    mediaNode.dataset.filename=media.filename||'arquivo';
    const link=mediaNode.querySelector('.chat-file-link');if(link){link.download=media.filename||'arquivo';link.textContent=`Baixar ${media.filename||'arquivo'}`;}
    if((previous?.metadata?.media?.caption||'')!==(media.caption||'')){
     const caption=mediaNode.nextElementSibling?.matches('p')?mediaNode.nextElementSibling:null;
     if(caption){if(media.caption)caption.innerHTML=linkifyMessageText(media.caption);else caption.remove();}
     else if(media.caption)mediaNode.insertAdjacentHTML('afterend',`<p>${linkifyMessageText(media.caption)}</p>`);
    }
   }
  }
  // A webhook/poll may already have supplied a more advanced delivery status.
  const info=node.querySelector('.message-info');if(info){info.querySelectorAll('.message-delivery,.message-status').forEach(item=>item.remove());info.insertAdjacentHTML('beforeend',messageDeliveryStatus(confirmed));}
 }else if(scroll&&!conversation.message_filter&&message.id>(conversation.inbox_preferences?.clear_before||0)&&!(conversation.message_preferences?.hidden||[]).includes(message.id)){
  const atBottom=scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<100;
  const next=messages.slice(messages.findIndex(item=>item.id===message.id)+1).map(item=>scroll.querySelector(`[data-message-id="${item.id}"]`)).find(Boolean);
  if(next)next.insertAdjacentHTML('beforebegin',renderMessage(confirmed,conversation));else scroll.insertAdjacentHTML('beforeend',renderMessage(confirmed,conversation));
  voicePlayersCleanup=bindVoicePlayers(document.querySelector('#view-inbox'));if(atBottom)scroll.scrollTop=scroll.scrollHeight;
 }
 rememberConversation(conversation);
 syncConversationMode();return confirmed;
}
async function sendMessage(event) {
 event.preventDefault();
 const textarea=event.currentTarget.elements.content,content=textarea.value.trim(),conversation=state.selectedConversation;
 if(!content||!conversation)return;
 const id=conversation.id,key=draftKey(id),scope=scopedPreference('send-message'),reply=replyTargets.get(key),user=state.user,session=csrfToken;
 const sameScope=()=>scope===scopedPreference('send-message')&&state.user===user&&csrfToken===session;
 const activeChat=()=>sameScope()&&state.view==='inbox'&&state.selectedConversation?.id===id?state.selectedConversation:null;
 const temporary={id:`pending-${crypto.randomUUID()}`,conversation_id:id,direction:'outbound',sender_type:'human',type:'text',content,status:'pending',created_at:new Date().toISOString(),metadata:reply?{reply:{local_id:reply.id,content:messageSummary(reply).slice(0,500),sender:reply.direction==='outbound'?'Você':'Contato'}}:{}};
 const pending=(pendingTextByConversation.get(key)||[]).filter(item=>item.status!=='unconfirmed'||Date.now()-Date.parse(item.created_at)<120_000);
 pending.push(temporary);
 pendingTextByConversation.set(key,pending);
 textarea.value='';messageDrafts.set(key,{value:'',start:0,end:0});inboxComposerBinding?.clear();replyTargets.delete(key);updateReplyPreview();textarea.focus({preventScroll:true});
 const scroll=document.querySelector('#message-scroll');
 if(!conversation.message_filter&&scroll){scroll.insertAdjacentHTML('beforeend',renderMessage(temporary,conversation));scroll.scrollTop=scroll.scrollHeight;conversationViewportBinding?.jump();}
 try{
  const progress=conversation.channel==='instagram'?{}:{
   onProviderAccepted:()=>{
    if(!sameScope())return;
    temporary.metadata.provider_accepted=true;
    if(!activeChat())return;
    const delivery=document.querySelector(`[data-message-id="${temporary.id}"] .message-delivery`);
    if(delivery)delivery.outerHTML=messageDeliveryStatus(temporary);
   },
   headers:{...companyRequestHeaders(),Accept:'application/x-ndjson'}
  };
  const {message}=await api(`/api/conversations/${id}/messages`,{method:'POST',headers:companyRequestHeaders(),body:{content,...(reply?{reply_to_id:reply.id}:{})},timeoutMs:35000,...progress});
  if(!sameScope())return;
  const outstanding=(pendingTextByConversation.get(key)||[]).filter(item=>item.id!==temporary.id);
  if(outstanding.length)pendingTextByConversation.set(key,outstanding);else pendingTextByConversation.delete(key);
  const current=activeChat(),chat=current||conversation;
  const existing=chat.messages.findIndex(item=>item.id===message.id);
  if(existing===-1)chat.messages.push(message);
  chat.mode='human';
  const row=state.conversations.find(item=>item.id===id);
  if(row&&Number(row.last_message_id||0)<message.id){
   Object.assign(row,{last_message_id:message.id,last_preview_message_id:null,last_message:message.content,last_message_at:message.created_at,last_sender:'human',mode:'human'});
   const list=document.querySelector('#conversation-list');
   const preview=list?.querySelector(`[data-inbox-row="${id}"] .inbox-row-preview p`);
   if(preview){preview.textContent=inboxMessagePreviewText(message.content,message.sender_type,row);delete preview.dataset.inboxPreviewMessage;}
  }
  rememberConversation(chat);
  if(!current)return;
  const placeholder=document.querySelector(`[data-message-id="${temporary.id}"]`),confirmed=document.querySelector(`[data-message-id="${message.id}"]`);
  if(placeholder&&confirmed)placeholder.remove();
  else if(placeholder)placeholder.outerHTML=renderMessage(chat.messages[existing]||message,chat);
  else if(!chat.message_filter&&!confirmed)redrawMessageHistory();
  syncConversationMode();
 }catch(error){
  temporary.status='unconfirmed';temporary.metadata.delivery_error={message:error.message,code:error.code};
  const current=activeChat();
  if(current){const node=document.querySelector(`[data-message-id="${temporary.id}"]`);if(node)node.outerHTML=renderMessage(temporary,current);if(temporary.metadata.provider_accepted)toast('Histórico pendente','O WhatsApp aceitou a mensagem. Confira o histórico do WhatsApp antes de reenviar.','error');else if(error.code==='WHATSAPP_WINDOW_CLOSED')toast('Janela de atendimento encerrada',error.message,'error');else toast('Envio não confirmado',`${error.message} Confira o histórico antes de reenviar.`,'error');}
 }
}

async function toggleConversationMode() {
 const c=state.selectedConversation;if(!c||!canUse(state.user,'conversations.edit'))return;const id=c.id,headers=companyRequestHeaders(),context=lazyWorkspaceContext('inbox'),current=()=>context.isCurrent()&&state.selectedConversation?.id===id,next=c.mode==='autopilot'?'human':'autopilot';
 const buttons=[document.querySelector('#conversation-ai-switch'),document.querySelector('#toggle-mode')].filter(Boolean);if(buttons.some(b=>b.disabled))return;buttons.forEach(b=>b.disabled=true);
 try{const result=await context.api(`/api/conversations/${id}?compact=1`,{method:'PATCH',headers,body:{mode:next}});if(!current())return;Object.assign(state.selectedConversation,{mode:result.mode,agent_available:result.agent_available});if(Object.hasOwn(result,'chatbot_run')){state.selectedConversation.chatbot_run=result.chatbot_run;syncConversationChatbot(state.selectedConversation);}else void conversationChatbotBindings.get(document.querySelector('#conversation-chatbot'))?.refresh();syncConversationMode();toast(next==='human'?'IA pausada nesta conversa':'IA habilitada nesta conversa',next==='human'?'O atendimento continua com a equipe.':(result.agent_available?'As próximas mensagens poderão ser respondidas pela IA.':'A permissão foi salva, mas o agente está pausado nas configurações gerais da empresa.'));}
 catch(error){if(current())toast('Não foi possível alterar a IA',error.message,'error');}finally{if(current())buttons.forEach(b=>{if(b.isConnected)b.disabled=!canUse(state.user,'conversations.edit');});}
}

let pipelineSelected=new Set(),pipelineRenderVersion=0,pipelineDataKey=null,pipelinePaginationKey=null,pipelineListVisible=50;
const pipelineMoving=new Set();
function applyPipelineMovement(updates,{paint=true}={}){
 const deals=mergePipelineMovement(state.pipeline,updates,pipelineFilter);if(!deals)return false;
 const restore=paint?capturePipelineView():null;state.pipeline.deals=deals;
 if(paint){for(const row of updates){document.querySelector(`#view-pipeline [data-deal="${row.id}"]`)?.remove();document.querySelector(`#view-pipeline [data-deal-list-row="${row.id}"]`)?.remove();}reconcilePipelineOrder();restore();}
 return true;
}
async function movePipelineDeal(id,body,{node=null,target=null}={}){
 const context=workflowContext(),view=pipelineLiveContext(),renderVersion=pipelineRenderVersion,navigation=navigationToken,key=`${pipelineWriteScope()}:${id}`,old=state.pipeline?.deals.find(deal=>deal.id===id);
 if(!old||pipelineMoving.has(key))return;pipelineMoving.add(key);
 const sameView=()=>context.isCurrent()&&state.view==='pipeline'&&view===pipelineLiveContext()&&navigation===navigationToken,current=()=>sameView()&&renderVersion===pipelineRenderVersion,parent=node?.parentElement,next=node?.nextElementSibling,controls=node?[...node.querySelectorAll('button,input,select')].map(control=>[control,control.disabled]):[],draggable=node?.draggable;let accepted=false;
 const pending=node?document.createElement('small'):null;if(node){node.setAttribute('aria-busy','true');node.draggable=false;controls.forEach(([control])=>control.disabled=true);pending.className='pipeline-move-pending';pending.setAttribute('role','status');pending.textContent='Movendo…';node.append(pending);if(target)target.insertBefore(node,target.querySelector('[data-load-pipeline-stage]'));}
 try{let headers;if(body.stage_id&&['LOST','ARCHIVED'].includes(state.pipeline.stages.find(stage=>Number(stage.id)===Number(body.stage_id))?.stage_type))body={...body,status:'lost'};if(body.status==='lost'){const values=await prepareDealLoss(body,{api:context.api,isCurrent:current});if(!values||!current()){if(current()){if(node?.isConnected&&parent?.isConnected)parent.insertBefore(node,next?.parentElement===parent?next:parent.querySelector('[data-load-pipeline-stage]'));const select=node?.querySelector('[data-deal-stage]');if(select)select.value=String(old.stage_id);reconcilePipelineOrder();}return;}body=await prepareWorkflowMutation(id,values);headers={'Idempotency-Key':crypto.randomUUID()};}const updated=await context.api(`/api/deals/${id}`,{method:'PATCH',body,...(headers?{headers}:{})});accepted=true;if(!current())return;toast('Funil atualizado','A movimentação foi salva.');if(!applyPipelineMovement([updated]))await renderPipeline({preserve:true,fresh:true});}
 catch(error){if(!(accepted?sameView():current()))return;if(accepted){toast('Movimentação salva',`Não foi possível atualizar o funil. Atualize os dados para ver a mudança. ${error.message}`,'error');return;}if(node?.isConnected&&parent?.isConnected)parent.insertBefore(node,next?.parentElement===parent?next:parent.querySelector('[data-load-pipeline-stage]'));const select=node?.querySelector('[data-deal-stage]');if(select)select.value=String(old.stage_id);reconcilePipelineOrder();toast('Movimentação não confirmada',`${error.message} Atualize o funil antes de tentar novamente.`,'error');}
 finally{pipelineMoving.delete(key);pending?.remove();if(node){node.removeAttribute('aria-busy');node.draggable=draggable;controls.forEach(([control,disabled])=>control.disabled=disabled);}}
}
function pipelineLiveContext(){return JSON.stringify([scopedPreference('pipeline-live'),pipelineReadPath(),state.user?.role,state.user?.companyRole,state.user?.isMaster,state.user?.isGeneralAdmin,state.user?.isPlatformAdmin,state.user?.isPlatformOwner,state.user?.permissions,pipelineSession]);}
function capturePipelineView(){
 const root=document.querySelector('#view-pipeline'),active=root.contains(document.activeElement)?document.activeElement:null,attributes=['data-select-deal','data-deal-owner','data-deal-stage','data-deal-source','data-deal-temperature','data-load-pipeline-stage','data-load-pipeline-list'];
 const focus=active?.id?()=>document.getElementById(active.id):()=>{const attribute=attributes.find(name=>active?.hasAttribute(name));return attribute?root.querySelector(`[${attribute}="${active.getAttribute(attribute)}"]`):active?.isConnected?active:null;};
 const positions=[root,...root.querySelectorAll('.pipeline-board,.pipeline-table-wrap,[data-stage]')].map(node=>({node,stage:node.dataset.stage,kind:node===root?'root':node.classList.contains('pipeline-board')?'board':node.classList.contains('pipeline-table-wrap')?'table':'stage',top:node.scrollTop,left:node.scrollLeft}));
 const ancestors=[];for(let parent=root.parentElement;parent;parent=parent.parentElement)ancestors.push([parent,parent.scrollTop,parent.scrollLeft]);
 return ()=>{const target=focus();if(target?.isConnected&&document.activeElement!==target)target.focus({preventScroll:true});for(const item of positions){const node=item.node.isConnected?item.node:item.kind==='root'?root:item.kind==='stage'?root.querySelector(`[data-stage="${item.stage}"]`):root.querySelector(item.kind==='board'?'.pipeline-board':'.pipeline-table-wrap');if(node){node.scrollTop=item.top;node.scrollLeft=item.left;}}for(const [node,top,left]of ancestors){node.scrollTop=top;node.scrollLeft=left;}};
}
function reconcilePipelineOrder(){
 if(pipelineFilter.status==='deleted'){void renderPipeline({reuse:true,preserve:true}).catch(error=>toast('Não foi possível atualizar',error.message,'error'));return;}
 const root=document.querySelector('#view-pipeline'),restore=capturePipelineView(),template=document.createElement('template');let added=false;
 state.pipeline.deals=sortInboundActivity(state.pipeline.deals);const ids=new Set(state.pipeline.deals.map(deal=>deal.id));pipelineSelected=new Set([...pipelineSelected].filter(id=>ids.has(id)));
 const create=markup=>{template.innerHTML=markup;added=true;return template.content.firstElementChild;};
 if(pipelineFilter.mode==='kanban'){
  const nodes=new Map([...root.querySelectorAll('[data-deal]')].map(node=>[node.dataset.deal,node])),focused=document.activeElement?.closest('[data-deal]')?.dataset.deal;
  for(const stage of state.pipeline.stages){const column=root.querySelector(`[data-stage="${stage.id}"]`);if(!column)continue;const deals=state.pipeline.deals.filter(deal=>deal.stage_id===stage.id),limit=pipelineStageVisible.get(stage.id)||pipelineStagePageSize;
   const visible=deals.filter((deal,index)=>index<limit||String(deal.id)===focused);
   placeOrderedNodes(column,visible,{nodes,attribute:'data-deal',create:deal=>create(renderPipelineCard(deal)),tail:column.querySelector('[data-load-pipeline-stage]')});
   for(const deal of visible){const select=nodes.get(String(deal.id))?.querySelector('[data-deal-stage]');if(select&&select.value!==String(deal.stage_id))select.value=String(deal.stage_id);}
  }
  refreshPipelineStageTotals();
 }else{
  const body=root.querySelector('tbody'),nodes=new Map([...body.querySelectorAll('[data-deal-list-row]')].map(node=>[node.dataset.dealListRow,node])),focused=document.activeElement?.closest('[data-deal-list-row]')?.dataset.dealListRow;
  const visible=state.pipeline.deals.filter((deal,index)=>index<pipelineListVisible||pipelineSelected.has(deal.id)||String(deal.id)===focused);
  for(const node of [...body.children])if(!node.hasAttribute('data-deal-list-row'))node.remove();
  placeOrderedNodes(body,visible,{nodes,attribute:'data-deal-list-row',create:deal=>create(pipelineListRow(deal))});
  for(const deal of visible){const cell=nodes.get(String(deal.id))?.children[3]?.querySelector('span'),name=state.pipeline.stages.find(stage=>stage.id===deal.stage_id)?.name||'—';if(cell&&cell.textContent!==name){cell.textContent=name;cell.title=name;}}
  if(!visible.length)body.innerHTML='<tr><td colspan="7">Nenhum negócio neste filtro.</td></tr>';
  const more=root.querySelector('[data-load-pipeline-list]');if(more){if(pipelineListVisible>=state.pipeline.deals.length)more.remove();else more.textContent=`Carregar mais ${Math.min(pipelineListPageSize,state.pipeline.deals.length-pipelineListVisible)} negócios (${pipelineListVisible} de ${state.pipeline.deals.length} exibidos)`;}else if(pipelineListVisible<state.pipeline.deals.length){root.querySelector('.pipeline-table-wrap').insertAdjacentHTML('beforeend',`<button type="button" class="ghost-button" data-load-pipeline-list style="margin:16px">Carregar mais ${Math.min(pipelineListPageSize,state.pipeline.deals.length-pipelineListVisible)} negócios (${pipelineListVisible} de ${state.pipeline.deals.length} exibidos)</button>`);bindPipelinePages();}
  bindPipelineBulk();
 }
 const stats=root.querySelectorAll('.pipeline-stats b');for(const [index,status]of ['open','won','lost','deleted'].entries()){const value=String(state.pipeline.deals.filter(deal=>deal.status===status).length);if(stats[index]&&stats[index].textContent!==value)stats[index].textContent=value;}
 if(added){bindPipelineTools();bindDealLeadControls({root,api,sources:state.leadSources||[],onSaved:(id,field,value,saved)=>{const deal=state.pipeline.deals.find(item=>item.id===id);if(deal)Object.assign(deal,saved||{[field]:value});},onError:message=>toast('Não foi possível atualizar',message,'error')});bindDragAndDrop();bindPipelinePages();}
 restore();
}
async function refreshPipelineLive(){
 if(pipelineWrites.pending(pipelineWriteScope())||!state.user||state.view!=='pipeline'||!state.pipeline||document.hidden||navigator.onLine===false||document.body.classList.contains('pipeline-drag-active')||document.querySelector('#deal-bulk-toolbar')?.dataset.busy){schedulePipelineLive();return;}
 const key=pipelineLiveContext(),revision=pipelineLiveRevision,renderVersion=pipelineRenderVersion;
 if(pipelineLivePending?.key===key&&pipelineLivePending.revision===revision&&pipelineLivePending.renderVersion===renderVersion){schedulePipelineLive();return;}
 if(pipelineLiveKey!==key){pipelineLiveKey=key;pipelineOrderVersion='';}
 const controller=new AbortController(),options={fresh:true,timeoutMs:12000,signal:controller.signal};
 const current=()=>!controller.signal.aborted&&state.user&&state.view==='pipeline'&&!document.hidden&&navigator.onLine!==false&&key===pipelineLiveContext()&&revision===pipelineLiveRevision&&renderVersion===pipelineRenderVersion&&!pipelineWrites.pending(pipelineWriteScope())&&!document.body.classList.contains('pipeline-drag-active')&&!document.querySelector('#deal-bulk-toolbar')?.dataset.busy;
 const query=new URLSearchParams(pipelineReadPath().split('?')[1]||'');query.set('order_only','1');if(pipelineOrderVersion)query.set('order_version',pipelineOrderVersion);
 pipelineLivePending?.controller?.abort();
 const ticket={key,revision,renderVersion,controller};pipelineLivePending=ticket;
 try{
  const result=await api('/api/pipeline?'+query,options);if(!current())return;
  if(typeof result.order_version!=='string'||result.order!==null&&!Array.isArray(result.order))throw new Error('Ordenação indisponível.');
  if(result.order===null){pipelineOrderVersion=result.order_version;pipelinePolling.success(false);return;}
  const order=sortInboundActivity(result.order),known=new Map(state.pipeline.deals.map(deal=>[deal.id,deal])),changed=order.length!==state.pipeline.deals.length||order.some((row,index)=>{const old=state.pipeline.deals[index];return !old||['id','contact_id','workflow_uuid','record_version','deleted_archive_id','stage_id','status','last_inbound_at','last_inbound_id','inbound_sort_ms'].some(field=>old[field]!==row[field]);});
  if(!changed){pipelineOrderVersion=result.order_version;pipelinePolling.success(false);return;}
  for(const row of order){const old=known.get(row.id);if(old&&['contact_id','workflow_uuid'].some(field=>old[field]!==row[field]))pipelineSelected.delete(row.id);}
  const missing=order.filter(row=>!known.has(row.id)||['contact_id','workflow_uuid','record_version','status'].some(field=>known.get(row.id)[field]!==row[field])),stages=new Set(state.pipeline.stages.map(stage=>stage.id));
  if(pipelineFilter.status==='deleted'||missing.length>5||missing.some(row=>row.status==='deleted')||order.some(row=>!stages.has(row.stage_id))){pipelinePolling.success(true);await renderPipeline({preserve:true,fresh:true});if(key===pipelineLiveContext()&&state.view==='pipeline')pipelineOrderVersion=result.order_version;return;}
  const hydrated=await Promise.all(missing.map(row=>api(`/api/deals/${row.id}`,options)));if(!current())return;
  if(hydrated.some(deal=>{const row=order.find(row=>row.id===deal.id);return !row||['contact_id','workflow_uuid','record_version','stage_id','status'].some(field=>deal[field]!==row[field]);})){pipelineOrderVersion='';pipelinePolling.success(true);return;}
  state.pipeline.deals=mergeInboundOrder(state.pipeline.deals,order,hydrated);
  for(const row of missing){document.querySelector(`#view-pipeline [data-deal="${row.id}"]`)?.remove();document.querySelector(`#view-pipeline [data-deal-list-row="${row.id}"]`)?.remove();}
  reconcilePipelineOrder();pipelineOrderVersion=result.order_version;pipelinePolling.success(true);
 }catch(error){if(current()&&!error.staleRequest&&!error.sessionExpired)pipelinePolling.failure(error.retryAfterMs);}
 finally{if(pipelineLivePending===ticket){pipelineLivePending=false;schedulePipelineLive();}}
}
const pipelineStagePageSize=25,pipelineListPageSize=50,pipelineStageVisible=new Map();
let funnelDropdown;
let pipelineFilter={scope:'',status:'open',preset:'all',mode:'kanban',start:'',end:''};
function pipelineReadPath(){const filter=pipelineFilter.scope===scopedPreference('pipeline-filters')?pipelineFilter:{status:'open'};const params=new URLSearchParams();if(state.selectedPipelineId)params.set('pipeline_id',state.selectedPipelineId);params.set('status',filter.status);params.set('include','workspace');if(filter.start&&filter.end){params.set('start',filter.start);params.set('end',filter.end);}return `/api/pipeline?${params}`;}
async function renderPipeline({reuse=false,preserve=false,fresh=false}={}) {
  const requestVersion=++pipelineRenderVersion,navigation=typeof navigationToken==='number'?navigationToken:null;
  pipelineLiveRevision++;
  funnelDropdown?.destroy();
  if(!preserve)pipelineSelected.clear();
  setLoading('#view-pipeline');
  const scope=scopedPreference('pipeline-filters');if(pipelineFilter.scope!==scope)pipelineFilter={scope,status:'open',preset:'all',mode:'kanban',start:'',end:''};
  const stillCurrent = () => requestVersion===pipelineRenderVersion && state.view==='pipeline' && scope===scopedPreference('pipeline-filters') && (typeof navigationToken!=='number'||navigation===navigationToken);
  let pipeline;
  try {
    const path=pipelineReadPath(),readKey=scope+':'+path;
    [pipeline]=await Promise.all([
      reuse&&pipelineDataKey===readKey&&state.pipeline?state.pipeline:api(path,fresh?{fresh:true}:{}),
      ensureContactTypes()
    ]);
  } finally {
    if (stillCurrent()) document.querySelector('#view-pipeline').classList.remove('is-loading');
  }
  if (!stillCurrent()) return;
  if(!pipeline.pipeline){
    stopPipelineLive();state.pipeline=null;state.pipelines=[];state.selectedPipelineId=null;pipelineDataKey='';pipelineLiveKey='';pipelineOrderVersion='';
    document.querySelector('#view-pipeline').innerHTML=`<section class="panel"><h2>Nenhum funil ativo</h2><p>Os negócios e o histórico dos funis excluídos continuam disponíveis nos contatos e nos relatórios.</p>${canUse(state.user,'pipelines.create')?'<button type="button" class="primary-button" id="new-empty-pipeline">Criar funil</button>':'<p>Solicite a um administrador a criação de um novo funil.</p>'}</section>`;
    document.querySelector('#new-empty-pipeline')?.addEventListener('click',openNewPipeline);return;
  }
  pipeline={...pipeline,deals:sortInboundActivity(pipeline.deals)};
  state.pipelines=pipeline.pipelines;state.pipeline=pipeline;state.selectedPipelineId=pipeline.pipeline.id;state.users=activeOrganizationOwners(pipeline.users);state.leadSources=pipeline.lead_sources||[];
  pipelineDataKey=scope+':'+pipelineReadPath();if(pipelinePaginationKey!==pipelineDataKey){pipelinePaginationKey=pipelineDataKey;pipelineStageVisible.clear();pipelineListVisible=pipelineListPageSize;}
  const restore=preserve?capturePipelineView():null;
  if(preserve){const ids=new Set(pipeline.deals.map(deal=>deal.id));pipelineSelected=new Set([...pipelineSelected].filter(id=>ids.has(id)));}
  document.querySelector('#view-pipeline').innerHTML = `<div class="section-head"><div class="funnel-title-area"><h2>Funis</h2><p>Arraste oportunidades entre etapas ou até a bandeja inferior para excluir, perder ou ganhar.</p><div class="funnel-switcher"><button type="button" id="funnel-switcher" aria-expanded="false" aria-haspopup="listbox" aria-controls="funnel-switcher-menu"><span><small>Funil atual</small><strong>${escapeHtml(state.pipeline.pipeline.name)}</strong></span>${icon('arrow')}</button><div class="funnel-switcher-menu" id="funnel-switcher-menu" role="listbox" hidden>${state.pipelines.map(item => `<button type="button" role="option" data-funnel-id="${item.id}" aria-selected="${item.id === state.selectedPipelineId}"><span>${icon('pipeline')}</span><span><strong>${escapeHtml(item.name)}</strong><small>${item.id === state.selectedPipelineId ? 'Em exibição' : 'Abrir este funil'}</small></span>${item.id === state.selectedPipelineId ? icon('check') : ''}</button>`).join('')}<button type="button" role="option" aria-selected="false" id="new-pipeline"><span>${icon('plus')}</span><span><strong>Criar novo funil</strong><small>Adicionar outro fluxo</small></span></button></div></div></div><div class="pipeline-actions">${canUse(state.user,'pipelines.edit')?`<button class="ghost-button" id="edit-pipeline">${icon('sliders')} Editar funil</button>`:''}<button class="primary-button" id="new-deal">${icon('plus')} Novo negócio</button></div></div>${pipelineToolsHtml()}<div class="pipeline-stats"><span><b>${state.pipeline.deals.filter(d=>d.status==='open').length}</b> em aberto</span><span class="won"><b>${state.pipeline.deals.filter(d=>d.status==='won').length}</b> ganhos</span><span class="lost"><b>${state.pipeline.deals.filter(d=>d.status==='lost').length}</b> perdidos</span><span><b>${state.pipeline.deals.filter(d=>d.status==='deleted').length}</b> excluídos</span></div>${pipelineContentHtml()}<div class="pipeline-drop-actions" id="pipeline-drop-actions"><div class="delete" data-deal-drop="delete">${icon('trash')}<strong>Excluir</strong><small>Mover para excluídos</small></div><div class="lost" data-deal-drop="lost">${icon('x')}<strong>Perda</strong><small>Registrar motivo</small></div><div class="won" data-deal-drop="won">${icon('check')}<strong>Ganho</strong><small>Enviar para clientes</small></div></div>`;
  const switcher=document.querySelector('#funnel-switcher'),menu=document.querySelector('#funnel-switcher-menu');
  funnelDropdown=bindFunnelDropdown(switcher,menu);
  document.querySelectorAll('[data-funnel-id]').forEach(button=>button.addEventListener('click',async()=>{const selected=Number(button.dataset.funnelId);await funnelDropdown.close();state.selectedPipelineId=selected;await renderPipeline();}));
  document.querySelector('#new-pipeline').addEventListener('click',async()=>{await funnelDropdown.close();openNewPipeline();});
  document.querySelector('#new-deal').addEventListener('click', () => openNewDeal());
  document.querySelector('#edit-pipeline')?.addEventListener('click', openPipelineEditor);
  bindLossReasonControls(document.querySelector('#view-pipeline'));
  document.querySelectorAll('[data-new-deal-stage]').forEach(button => button.addEventListener('click', () => openNewDeal(Number(button.dataset.newDealStage))));
  bindPipelineTools();
  bindDealLeadControls({sources:state.leadSources||[],root:document.querySelector('#view-pipeline'),api,onSaved:(id,field,value,saved)=>{const deal=state.pipeline.deals.find(d=>d.id===id);if(deal){deal[field]=value;if(field==='lead_source_id'){deal.lead_source=(state.leadSources||[]).find(source=>source.id===value)||null;deal.lead_source_manual=saved?.lead_source_manual??1;}}},onError:message=>toast('Não foi possível atualizar',message,'error')});
  bindDragAndDrop();bindPipelinePages();restore?.();
  if(state.pipeline.pipeline.archived_at){document.querySelector('#view-pipeline').insertAdjacentHTML('afterbegin','<section class="panel" role="status"><strong>Funil excluído das listas ativas</strong><p>Esta visualização preserva o histórico. Abra um negócio para consultar os dados ou movê-lo para um funil ativo.</p></section>');document.querySelectorAll('#edit-pipeline,#new-deal,[data-new-deal-stage],#select-visible-deals,[data-select-deal]').forEach(control=>control.disabled=true);}
  schedulePipelineLive();
}

function pipelineToolsHtml(){return `<div class="pipeline-filterbar"><label>Período<select id="pipeline-period">${reportPeriodOptions(pipelineFilter,{preferred:pipelineFilter.preset,allowAll:true})}</select></label><label>De<input type="date" id="pipeline-start" value="${pipelineFilter.start}"></label><label>Até<input type="date" id="pipeline-end" value="${pipelineFilter.end}"></label><label>Status<select id="pipeline-status">${[['open','Em aberto'],['won','Ganhos'],['lost','Perdidos'],['deleted','Excluídos'],['all','Todos os negócios']].map(([value,label])=>`<option value="${escapeHtml(value)}" ${pipelineFilter.status===value?'selected':''}>${escapeHtml(label)}</option>`).join('')}</select></label><div class="pipeline-view-toggle" role="group" aria-label="Visualização do funil"><button type="button" data-pipeline-view="kanban" aria-pressed="${pipelineFilter.mode==='kanban'}">${icon('pipeline')} Funil</button><button type="button" data-pipeline-view="list" aria-pressed="${pipelineFilter.mode==='list'}">${icon('menu')} Lista</button></div></div><p class="pipeline-filter-note">Abertos: entrada no funil · ganhos e perdidos: fechamento · excluídos: exclusão. Classifique clientes e colaboradores na Lista ou em Conversas para evitar novos leads automáticos.</p>`;}
function pipelineContentHtml(){const p=state.pipeline;if(pipelineFilter.mode==='kanban'){
 const dealsByStage=new Map();
 for(const deal of p.deals){
  let deals=dealsByStage.get(deal.stage_id);
  if(!deals){deals=[];dealsByStage.set(deal.stage_id,deals);}
  deals.push(deal);
 }
 return `<div class="pipeline-board" style="grid-template-columns:repeat(${Math.max(3,p.stages.length)},minmax(250px,1fr))">${p.stages.map(stage=>renderStage(stage,dealsByStage.get(stage.id)||[])).join('')}</div>`;}return `<div class="pipeline-list-layout pipeline-list-full"><div class="panel pipeline-table-wrap">${pipelineBulkToolbarHtml()}<table class="data-table pipeline-list-table"><thead><tr><th class="deal-select-cell"><input type="checkbox" id="select-visible-deals" aria-label="Selecionar todos os negócios exibidos" ${p.deals.some(deal=>deal.status!=='deleted')?'':'disabled'}></th><th>Negócio</th><th>Contato</th><th>Etapa</th><th>Valor</th><th>Responsável</th><th>Status</th></tr></thead><tbody>${p.deals.slice(0,pipelineListVisible).map(pipelineListRow).join('')||'<tr><td colspan="7">Nenhum negócio neste filtro.</td></tr>'}</tbody></table>${pipelineListVisible<p.deals.length?`<button type="button" class="ghost-button" data-load-pipeline-list style="margin:16px">Carregar mais ${Math.min(pipelineListPageSize,p.deals.length-pipelineListVisible)} negócios (${pipelineListVisible} de ${p.deals.length} exibidos)</button>`:''}</div></div>`;}
function pipelineListRow(deal){
 const p=state.pipeline,deleted=deal.status==='deleted',name=dealBusinessName(deal),stage=p.stages.find(item=>item.id===deal.stage_id)?.name||'—',owner=deal.owner_name||'Sem responsável';
 return `<tr data-deal-list-row="${deal.id}"><td class="deal-select-cell"><input type="checkbox" data-select-deal="${deal.id}" aria-label="Selecionar negócio ${escapeHtml(deal.title)}" ${deleted?'disabled title="Negócio excluído: somente consulta"':''}></td><td><div class="deal-list-record"><div class="deal-list-title"><span class="deal-list-task-slot">${deleted?'':dealTaskButton(deal)}</span><button type="button" class="link-button" data-open-list-deal="${deal.id}" title="${escapeHtml(name)}" ${deleted?'disabled':''}>${escapeHtml(name)}</button></div>${dealLeadFields(deal,state.leadSources||[])}</div></td><td><div class="deal-list-contact"><div class="deal-list-contact-name" title="${escapeHtml(deal.contact_name)}">${contactAvatar({...deal, id:deal.contact_id, name:dealPersonName(deal)}, 'mini-avatar')}<span>${escapeHtml(deal.contact_name)}</span></div><label class="deal-list-contact-type"><span>Tipo de contato</span>${deleted?`<strong class="deal-list-type-readonly">${deal.commercial_type?escapeHtml(contactTypeLabel(deal)):'—'}</strong>`:`<select class="deal-contact-type" data-deal-contact-type="${deal.contact_id}" data-source-deal-id="${deal.id}" aria-label="Tipo de contato de ${escapeHtml(deal.contact_name)}">${contactTypeOptions(deal).map(([value,label])=>`<option value="${escapeHtml(value)}" ${contactType(deal)===value?'selected':''}>${escapeHtml(label)}</option>`).join('')}</select>`}</label></div></td><td><div class="deal-list-cell-value"><span title="${escapeHtml(stage)}">${escapeHtml(stage)}</span></div></td><td><div class="deal-list-cell-value deal-list-money">${money(deal.value_cents)}</div></td><td><div class="deal-list-cell-value"><span title="${escapeHtml(owner)}">${escapeHtml(owner)}</span></div></td><td><div class="deal-list-cell-value deal-list-status">${({open:'Em aberto',won:'Ganho',lost:'Perdido',deleted:'Excluído'})[deal.status]}</div></td></tr>`;
}
function bindPipelineTools(){
 bindDealClassificationControls(document.querySelector('#view-pipeline'));
 bindPipelineBulk();
 const run=async(work)=>{try{await work();await renderPipeline();}catch(error){toast('Não foi possível atualizar',error.message,'error');}};
 document.querySelector('#pipeline-period').onchange=event=>{pipelineFilter.preset=event.target.value;const range=pipelinePeriod(pipelineFilter.preset);if(range)Object.assign(pipelineFilter,range);else if(pipelineFilter.preset==='all'){pipelineFilter.start='';pipelineFilter.end='';}if(pipelineFilter.preset==='custom'){document.querySelector('#pipeline-start').focus();return;}void run(async()=>{});};
 const applyDates=()=>{const startInput=document.querySelector('#pipeline-start'),endInput=document.querySelector('#pipeline-end'),start=startInput.value,end=endInput.value;endInput.setCustomValidity('');if((start||end)&&(!start||!end))return;if(start&&end&&start>end){endInput.setCustomValidity('A data final deve ser igual ou posterior à inicial.');endInput.reportValidity();return;}Object.assign(pipelineFilter,{start,end,preset:start?'custom':'all'});void run(async()=>{});};
 document.querySelector('#pipeline-start').onchange=applyDates;
 document.querySelector('#pipeline-end').onchange=applyDates;
 document.querySelector('#pipeline-status').onchange=event=>{pipelineFilter.status=event.target.value;void run(async()=>{});};
 document.querySelectorAll('[data-pipeline-view]').forEach(button=>button.onclick=()=>{pipelineFilter.mode=button.dataset.pipelineView;void renderPipeline({reuse:true}).catch(error=>toast('Não foi possível atualizar',error.message,'error'));});
 document.querySelectorAll('[data-open-list-deal]').forEach(button=>button.onclick=()=>openDealEditor(state.pipeline.deals.find(deal=>deal.id===Number(button.dataset.openListDeal))));
}

function pipelineBulkToolbarHtml(){return `<div class="deal-bulk-toolbar" id="deal-bulk-toolbar" hidden><div class="deal-bulk-heading"><strong id="deal-selection-count" role="status" aria-live="polite"></strong><button type="button" class="link-button" id="clear-deal-selection">Limpar seleção</button></div><div class="deal-bulk-controls"><label>Ação<select id="deal-bulk-action"><option value="">Escolha uma ação</option><option value="stage">Alterar etapa</option><option value="owner">Alterar responsável</option><option value="classify">Classificar contato</option><option value="won">Marcar como ganho</option><option value="lost">Marcar como perdido</option><option value="delete">Excluir</option></select></label><label data-bulk-field="classify" hidden>Tipo de contato<select id="deal-bulk-contact-type">${contactTypes.map(([value,label])=>`<option value="${escapeHtml(value)}">${escapeHtml(label)}</option>`).join('')}</select></label><label data-bulk-field="stage" hidden>Etapa<select id="deal-bulk-stage">${state.pipeline.stages.map(stage=>`<option value="${stage.id}">${escapeHtml(stage.name)}</option>`).join('')}</select></label><label data-bulk-field="owner" hidden>Responsável<select id="deal-bulk-owner">${organizationOwnerOptions(state.users)}</select></label><span data-bulk-field="lost" hidden>O motivo da perda será solicitado antes de executar.</span><button type="button" class="primary-button" id="apply-deal-bulk" disabled>Executar ação</button></div><small>Até 500 negócios por vez. Ganho e perda seguem as automações do funil.</small></div>`;}
function bindPipelineBulk(){
 const toolbar=document.querySelector('#deal-bulk-toolbar');if(!toolbar)return;const master=document.querySelector('#select-visible-deals'),inputs=[...document.querySelectorAll('[data-select-deal]:not(:disabled)')],action=toolbar.querySelector('#deal-bulk-action'),apply=toolbar.querySelector('#apply-deal-bulk');let busy=false,lossAttempt=null;
 const fields=()=>{toolbar.querySelectorAll('[data-bulk-field]').forEach(label=>label.hidden=label.dataset.bulkField!==action.value);apply.disabled=busy||!pipelineSelected.size||!action.value;};
 const sync=()=>{toolbar.hidden=!pipelineSelected.size;toolbar.querySelector('#deal-selection-count').textContent=`${pipelineSelected.size} ${pipelineSelected.size===1?'negócio selecionado':'negócios selecionados'}`;inputs.forEach(input=>{input.checked=pipelineSelected.has(Number(input.dataset.selectDeal));input.closest('tr').classList.toggle('is-selected',input.checked);});master.checked=inputs.length>0&&inputs.every(input=>input.checked);master.indeterminate=pipelineSelected.size>0&&!master.checked;fields();};
 inputs.forEach(input=>input.onchange=()=>{const id=Number(input.dataset.selectDeal);if(input.checked){if(pipelineSelected.size>=500){input.checked=false;toast('Limite de seleção','Selecione até 500 negócios por vez.','error');return;}pipelineSelected.add(id);}else pipelineSelected.delete(id);sync();});
 master.onchange=()=>{if(busy)return;if(master.checked&&inputs.length>500){master.checked=false;toast('Limite de seleção','Selecione até 500 negócios por vez.','error');return;}pipelineSelected=master.checked?new Set(inputs.map(input=>Number(input.dataset.selectDeal))):new Set();sync();};
 toolbar.querySelector('#clear-deal-selection').onclick=()=>{if(busy)return;pipelineSelected.clear();sync();};
 action.onchange=fields;
 apply.onclick=async()=>{if(busy||!pipelineSelected.size||!action.value)return;const selectedAction=action.value,body={ids:[...pipelineSelected],pipeline_id:state.selectedPipelineId,action:selectedAction};if(selectedAction==='classify')body.commercial_type=toolbar.querySelector('#deal-bulk-contact-type').value;if(selectedAction==='stage')body.stage_id=Number(toolbar.querySelector('#deal-bulk-stage').value);if(selectedAction==='owner'){const owner=toolbar.querySelector('#deal-bulk-owner').value;body.owner_id=owner?Number(owner):null;}if(selectedAction==='lost'||selectedAction==='stage'&&['LOST','ARCHIVED'].includes(state.pipeline.stages.find(stage=>Number(stage.id)===body.stage_id)?.stage_type)){const promptContext=lazyWorkspaceContext('pipeline');busy=true;fields();let values;try{values=await prepareDealLoss({status:'lost'},promptContext);}catch(error){if(promptContext.isCurrent())toast('Não foi possível carregar os motivos',error.message,'error');}finally{busy=false;if(toolbar.isConnected)fields();}if(!values||!promptContext.isCurrent()||!toolbar.isConnected)return;Object.assign(body,values);delete body.status;}
 const labels={stage:'alterar a etapa de',owner:'alterar o responsável de',won:'marcar como ganho',lost:'marcar como perdido',delete:'excluir',classify:'classificar os contatos de'};if(!['stage','won','lost'].includes(selectedAction)&&!confirm(`Confirma ${labels[selectedAction]} ${body.ids.length} negócio(s) selecionado(s)?${selectedAction==='delete'?' Os contatos serão mantidos.':''}`))return;
 if(['stage','won','lost'].includes(selectedAction))body.return_deals=true;
 const controls=[...toolbar.querySelectorAll('button,select'),...inputs,master].map(control=>[control,control.disabled]);
 busy=true;toolbar.dataset.busy='true';const scope=scopedPreference('pipeline-bulk'),view=pipelineLiveContext(),context=workflowContext(),renderVersion=pipelineRenderVersion,navigation=navigationToken,sameView=()=>context.isCurrent()&&scope===scopedPreference('pipeline-bulk')&&state.view==='pipeline'&&view===pipelineLiveContext()&&navigation===navigationToken,current=()=>sameView()&&renderVersion===pipelineRenderVersion;let accepted=false;controls.forEach(([control])=>control.disabled=true);apply.textContent='Executando…';
 try{let headers;if(body.lost_reason_id){const signature=JSON.stringify(body);if(lossAttempt?.signature!==signature)lossAttempt={signature,key:crypto.randomUUID()};headers={'Idempotency-Key':lossAttempt.key};}const result=await context.api('/api/deals/bulk',{method:'POST',body,timeoutMs:90000,...(headers?{headers}:{})});accepted=true;lossAttempt=null;if(!current())return;const reused=Array.isArray(result.deals)&&result.deals.length===body.ids.length&&applyPipelineMovement(result.deals,{paint:false});pipelineSelected.clear();toast('Ação concluída',`${result.updated} negócio(s) atualizado(s).`);await renderPipeline(reused?{reuse:true,preserve:true}:{preserve:true,fresh:true});}catch(error){if(!(accepted?sameView():current()))return;toast(accepted?'Ação salva':'Não foi possível executar a ação',accepted?`Não foi possível atualizar o funil. Atualize os dados para ver a mudança. ${error.message}`:error.message,'error');}
 finally{busy=false;if(toolbar.isConnected){delete toolbar.dataset.busy;controls.forEach(([control,disabled])=>control.disabled=disabled);apply.textContent='Executar ação';if(context.isCurrent()&&scope===scopedPreference('pipeline-bulk')&&state.view==='pipeline'&&view===pipelineLiveContext())sync();}}
 };
 sync();
}

function openNewPipeline(){
 const form=document.querySelector('#pipeline-form'),host=document.querySelector('#new-pipeline-stage-editor');form.reset();host.innerHTML=['Entrada','Em andamento','Concluído'].map(name=>pipelineStageRow({name},[],false)).join('');bindPipelineEditorRows(host);openModal('pipeline-modal');
}
document.querySelector('#add-new-pipeline-stage').addEventListener('click',()=>{const host=document.querySelector('#new-pipeline-stage-editor');if(host.children.length>=12)return toast('Limite de etapas','Use no máximo 12 etapas por funil.','error');host.insertAdjacentHTML('beforeend',pipelineStageRow({},[],false));bindPipelineEditorRows(host);host.lastElementChild.querySelector('[data-stage-name]').focus();});

function pipelineStageRow(stage = {}, triggerPhrases = [], showTriggers = true) {
  const count = stage.id ? state.pipeline.deals.filter(deal => deal.stage_id === stage.id).length : 0;
  return `<div class="pipeline-stage-row" data-stage-id="${stage.id || ''}"><div class="pipeline-stage-main"><span class="stage-grip">${icon('menu')}</span><input data-stage-name aria-label="Nome da etapa" maxlength="80" value="${escapeHtml(stage.name || '')}" placeholder="Nome da etapa" required><small>${count} negócio(s)</small><div><button type="button" data-stage-up aria-label="Mover para cima">↑</button><button type="button" data-stage-down aria-label="Mover para baixo">↓</button><button type="button" data-remove-stage aria-label="Remover etapa" ${count ? 'title="Mova os negócios antes de remover"' : ''}>${icon('trash')}</button></div></div>${showTriggers?`<label class="conversation-trigger-field">${icon('spark')}<span><strong>Avançar pela conversa</strong><small>Palavras ou frases separadas por vírgula</small></span><input data-stage-triggers value="${escapeHtml(triggerPhrases.join(', '))}" placeholder="Ex.: quero uma proposta, pode enviar o orçamento"></label>`:''}</div>`;
}

function bindPipelineEditorRows(host = document.querySelector('#pipeline-stage-editor')) {
  host.querySelectorAll('[data-stage-up]').forEach(button => button.onclick = () => { const row=button.closest('.pipeline-stage-row'); if(row.previousElementSibling)host.insertBefore(row,row.previousElementSibling); });
  host.querySelectorAll('[data-stage-down]').forEach(button => button.onclick = () => { const row=button.closest('.pipeline-stage-row'); if(row.nextElementSibling)host.insertBefore(row.nextElementSibling,row); });
  host.querySelectorAll('[data-remove-stage]').forEach(button => button.onclick = () => { const row=button.closest('.pipeline-stage-row'); const count=Number(row.querySelector('small').textContent.match(/\d+/)?.[0]||0); if(count)return toast('Etapa em uso','Mova os negócios desta coluna antes de removê-la.','error'); if(host.children.length===1)return toast('Mantenha uma etapa','O funil precisa ter pelo menos uma coluna.','error'); row.remove(); });
}

let pipelineEditorTicket=0;
async function openPipelineEditor(){
 if(!canUse(state.user,'pipelines.edit'))return toast('Acesso restrito','Solicite ao administrador permissão para configurar os funis.','error');
 if(!state.pipeline?.pipeline||state.pipeline.pipeline.archived_at)return toast('Selecione um funil ativo','Crie ou abra um funil ativo para editar suas configurações.','error');
 const ticket=++pipelineEditorTicket,scope=scopedPreference('pipeline-editor'),pipelineId=state.selectedPipelineId,host=document.querySelector('#pipeline-stage-editor'),form=document.querySelector('#edit-pipeline-form'),context=workflowContext();
 form.__pipelineEditor=null;form.querySelector('[data-pipeline-archive]')?.remove();form.querySelector('#delete-pipeline')?.remove();
 document.querySelector('#edit-pipeline-name').value=state.pipeline.pipeline.name;host.innerHTML=state.pipeline.stages.map(stage=>pipelineStageRow(stage)).join('');bindPipelineEditorRows();
 form.querySelector('[type=submit]').disabled=true;form.querySelector('[type=submit]').textContent='Salvar funil';openModal('edit-pipeline-modal');
 try{const data=await context.api(`/api/pipelines/${pipelineId}/editor`,{fresh:true});if(ticket!==pipelineEditorTicket||scope!==scopedPreference('pipeline-editor')||document.querySelector('#edit-pipeline-modal').hidden)return;
 form.__pipelineEditor={ticket,scope,pipelineId,context,deletion:data.deletion};
 const triggerMap=new Map(data.conversation_rules.map(rule=>[rule.stage_id,rule.trigger_phrases]));for(const row of host.children){const input=row.querySelector('[data-stage-triggers]');if(input&&!input.value)input.value=(triggerMap.get(Number(row.dataset.stageId))||[]).join(', ');}
 form.querySelector('[type=submit]').disabled=false;
 if(data.deletion?.can_delete===true)bindPipelineDeletion(form,form.__pipelineEditor);
 }catch(error){if(ticket===pipelineEditorTicket)toast('Não foi possível carregar as etapas',error.message,'error');}
}

function bindPipelineDeletion(form,editor){
 const current=()=>form.__pipelineEditor===editor&&editor.ticket===pipelineEditorTicket&&editor.scope===scopedPreference('pipeline-editor')&&editor.context.isCurrent()&&state.selectedPipelineId===editor.pipelineId&&!document.querySelector('#edit-pipeline-modal').hidden;
 const actions=form.querySelector('.pipeline-stage-actions');actions.insertAdjacentHTML('beforeend',`<button type="button" class="ghost-button pipeline-delete-button" id="delete-pipeline" aria-expanded="false" aria-controls="pipeline-delete-confirmation">${icon('trash')} Excluir funil</button>`);
 actions.insertAdjacentHTML('afterend','<section class="pipeline-delete-section" data-pipeline-archive aria-label="Confirmar exclusão do funil" hidden><div id="pipeline-delete-confirmation" data-pipeline-archive-confirm hidden></div></section>');
 const section=form.querySelector('[data-pipeline-archive]'),open=form.querySelector('#delete-pipeline'),host=section.querySelector('[data-pipeline-archive-confirm]');
 open.onclick=()=>{
  if(!current()||!section.hidden)return;open.disabled=true;open.setAttribute('aria-expanded','true');section.hidden=false;form.querySelector('[type=submit]').disabled=true;
  host.hidden=false;host.innerHTML=`<h3>Confirmar exclusão do funil</h3><p>O funil sairá das listas ativas. Os negócios, anotações e o histórico serão preservados.</p><label>Digite <strong>${escapeHtml(editor.deletion.name)}</strong> para confirmar<input id="delete-pipeline-confirmation" autocomplete="off" maxlength="80"></label><div class="modal-actions"><button type="button" class="ghost-button" data-cancel-pipeline-delete>Cancelar exclusão</button><button type="button" class="danger-button" id="confirm-delete-pipeline" disabled>Excluir funil</button></div>`;
  const input=host.querySelector('input'),confirm=host.querySelector('#confirm-delete-pipeline'),key=crypto.randomUUID();let saving=false;
  input.oninput=()=>{confirm.disabled=saving||input.value.trim()!==editor.deletion.name;};
  input.onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();if(!confirm.disabled)confirm.click();}};
  host.querySelector('[data-cancel-pipeline-delete]').onclick=()=>{if(saving||!current())return;host.hidden=true;host.innerHTML='';section.hidden=true;open.disabled=false;open.setAttribute('aria-expanded','false');form.querySelector('[type=submit]').disabled=false;open.focus();};
  confirm.onclick=async()=>{
   if(saving||!current()||input.value.trim()!==editor.deletion.name)return;
   saving=true;const controls=[...form.querySelectorAll('button,input,select')].map(control=>[control,control.disabled]);controls.forEach(([control])=>control.disabled=true);confirm.textContent='Excluindo…';
   try{
    const result=await editor.context.api(`/api/pipelines/${editor.pipelineId}`,{method:'DELETE',headers:{'Idempotency-Key':key},body:{expected_uuid:editor.deletion.uuid,expected_version:editor.deletion.version,confirmation_name:input.value.trim()}});
    if(!current())return;state.pipelines=state.pipelines.filter(pipeline=>pipeline.id!==editor.pipelineId);state.selectedPipelineId=result.remaining_pipeline_id;state.pipeline=null;pipelineDataKey='';closeModals();toast('Funil excluído','Os negócios e o histórico foram preservados.');await renderPipeline({fresh:true});
   }catch(error){if(current()&&!error.staleRequest)toast('Não foi possível excluir o funil',error.message,'error');}
   finally{saving=false;if(current()){controls.forEach(([control,disabled])=>control.disabled=disabled);confirm.textContent='Excluir funil';}}
  };
  input.focus();
 };
}

function workflowContext(){const scope=scopedPreference('pipeline-workflow'),user=state.user,session=csrfToken,headers={...companyRequestHeaders(),'X-CSRF-Token':session};const current=()=>scope===scopedPreference('pipeline-workflow')&&state.user===user&&csrfToken===session;return {api:async(path,options={})=>{if(!current())throw Object.assign(new Error('A sessão foi alterada.'),{staleRequest:true});const value=await api(path,{...options,headers:{...headers,...options.headers}});if(!current())throw Object.assign(new Error('A sessão foi alterada.'),{staleRequest:true});return value;},isCurrent:current};}
async function prepareWorkflowMutation(id,body){
 const cached=state.pipeline?.deals?.find(deal=>deal.id===id),guarded=workflowMoveGuard(cached,body);if(guarded)return guarded;
 const context=workflowContext(),detail=await context.api(`/api/deals/${id}/workflow`,{fresh:true});if(!context.isCurrent())throw new Error('A empresa selecionada mudou.');
 if(cached?.workflow_uuid&&cached.workflow_uuid!==detail.deal?.workflow_uuid)throw new Error('O negócio mudou. Atualize a lista antes de mover.');
 const values=workflowMoveGuard(detail.deal,body);if(!values)throw new Error('Atualize os dados do negócio antes de mover.');return values;
}
async function openBusinessWorkflow(dealId){const context=workflowContext();try{const {openDealWorkflow}=await import('./assets/pipeline-workflow.js');if(!context.isCurrent())return;closeModals();await openDealWorkflow({...context,dealId,canEdit:canUse(state.user,'deals.edit'),canOverride:canUse(state.user,'pipelines.override'),onChange:detail=>{
 const row=detail?.deal,cached=state.pipeline?.deals.find(deal=>deal.id===dealId);
 if(state.view==='pipeline'){
  const simple=row?.status==='open'&&!row.commercial_excluded&&cached&&['contact_id','workflow_uuid','owner_id','lead_source_id','lead_temperature'].every(field=>row[field]===cached[field]);
  if(!simple||!applyPipelineMovement([{...cached,...row,pipeline_id:row.pipeline_id||state.pipeline.pipeline.id}]))void renderPipeline({preserve:true,fresh:true}).catch(error=>toast('Não foi possível atualizar',error.message,'error'));
 }else if(state.view==='inbox')void refreshInboxLive();
 else if(state.view==='deal'&&state.activeDealId===dealId)void dealWorkspaceController?.refreshMovement?.();
 }});}catch(error){toast('Não foi possível abrir o histórico',error.message,'error');}}
async function openPipelineWorkflow(pipelineId,suppliedContext=null){const context=suppliedContext||workflowContext();try{const {openWorkflowEditor}=await import('./assets/pipeline-workflow.js');if(!context.isCurrent())return;return await openWorkflowEditor({...context,pipelineId,canEdit:()=>context.isCurrent()&&canUse(state.user,'pipelines.edit'),loadResources:async()=>{const [users,templates,taskTypes]=await Promise.all([context.api('/api/users?scope=owners',{fresh:true}),context.api('/api/message-templates'),context.api('/api/task-types?include_inactive=1')]);return {users:activeOrganizationOwners(users),templates,taskTypes};},onChange:()=>{if(context.isCurrent())toast('Regras atualizadas','O avanço automático por etapas foi atualizado.');}});}catch(error){if(context.isCurrent())toast('Não foi possível abrir as regras',error.message,'error');}}

document.querySelector('#add-pipeline-stage').addEventListener('click', () => {
  const host=document.querySelector('#pipeline-stage-editor'); if(host.children.length>=12)return toast('Limite de etapas','Use no máximo 12 colunas por funil.','error');
  host.insertAdjacentHTML('beforeend',pipelineStageRow()); bindPipelineEditorRows(); host.lastElementChild.querySelector('[data-stage-name]').focus();
});

function dealTaskButton(deal){const activity=taskActivityPresentation(deal.task_activity);return `<button type="button" class="deal-task-button activity-${activity.state}" data-task-activity="${activity.state}" data-create-deal-task="${deal.id}" aria-label="Tarefas de ${escapeHtml(deal.title)}: ${escapeHtml(activity.label)}" title="${escapeHtml(activity.label)}">${icon('calendar')}</button>`;}
function dealContactTypeControl(deal){return `<label class="deal-classification-control">Tipo de contato<select data-deal-contact-type="${deal.contact_id}" data-source-deal-id="${deal.id}" aria-label="Tipo de contato de ${escapeHtml(deal.contact_name||deal.title)}" ${deal.status==='deleted'||!canUse(state.user,'deals.edit')?'disabled':''}>${contactTypeOptions(deal).map(([value,label])=>`<option value="${escapeHtml(value)}" ${contactType(deal)===value?'selected':''}>${escapeHtml(label)}</option>`).join('')}</select></label>`;}
function bindDealClassificationControls(root,{closeOnSave=false}={}){const scope=scopedPreference('deal-classification'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};root?.querySelectorAll('[data-deal-contact-type]').forEach(select=>{const previous=select.value;select.disabled=select.disabled||!canUse(state.user,'deals.edit');select.onchange=async()=>{select.disabled=true;try{const saved=await api(`/api/contacts/${select.dataset.dealContactType}/commercial-type`,{method:'PATCH',body:{commercial_type:select.value,source_deal_id:Number(select.dataset.sourceDealId)||undefined},headers});if(scope!==scopedPreference('deal-classification'))return;for(const contact of state.contacts||[])if(Number(contact.id)===saved.id)Object.assign(contact,saved);state.inboxListVersion='';if(closeOnSave)closeModals();toast('Tipo de contato atualizado',saved.commercial_type==='lead'?'O lead fica disponível nos funis e nas métricas.':'O contato permanece nas conversas e nos contatos, com o histórico preservado.');if(state.view==='pipeline')await renderPipeline();}catch(error){if(scope!==scopedPreference('deal-classification'))return;select.value=previous;select.disabled=false;toast('Não foi possível classificar',error.message,'error');}};});}
function refreshPipelineTaskIndicators(){if(state.view!=='pipeline'||document.hidden)return;document.querySelectorAll('[data-create-deal-task]').forEach(button=>{const deal=state.pipeline?.deals.find(item=>String(item.id)===button.dataset.createDealTask);if(!deal)return;const activity=taskActivityPresentation(deal.task_activity);button.className=`deal-task-button activity-${activity.state}`;button.dataset.taskActivity=activity.state;button.title=activity.label;button.setAttribute('aria-label',`Tarefas de ${deal.title}: ${activity.label}`);});}
setInterval(refreshPipelineTaskIndicators,30000);
function renderStage(stage, deals, showCreateCard = false) {

  return `<section class="stage-column" data-stage="${stage.id}"><header class="stage-header"><i class="stage-dot" style="background:${stage.color}"></i><strong>${escapeHtml(stage.name)}</strong><b>${deals.length}</b><span>${money(deals.reduce((sum, deal) => sum + deal.value_cents, 0), true)}</span></header>${deals.slice(0,pipelineStageVisible.get(stage.id)||pipelineStagePageSize).map(renderPipelineCard).join('')}${pipelineStageMore(stage.id,Math.min(deals.length,pipelineStageVisible.get(stage.id)||pipelineStagePageSize),deals.length)}</section>`;
}

function renderPipelineCard(deal){return `<article class="deal-item ${deal.status}" draggable="${deal.status!=='deleted'&&!deal.commercial_excluded&&(deal.admission_status||'approved')==='approved'}" data-deal="${deal.id}">${deal.status!=='deleted'?dealTaskButton(deal):''}<div class="deal-person-heading">${contactAvatar({...deal, id:deal.contact_id, name:dealPersonName(deal)}, 'mini-avatar')}<h3 data-person-name>${escapeHtml(dealBusinessName(deal))}</h3></div>${deal.status !== 'open' ? `<span class="deal-status ${deal.status}">${deal.status==='deleted'?'Excluído':deal.status === 'won' ? 'Ganho' : `Perdido · ${escapeHtml(deal.lost_reason || '')}`}</span>` : ''}<div class="deal-bottom"><span class="deal-value">${money(deal.value_cents)}</span><span class="score-pill">${deal.score || 0}% fit</span></div><label class="deal-owner-control"><span class="mini-avatar">${escapeHtml(deal.owner_avatar || (deal.owner_name?initials(deal.owner_name):'—'))}</span><span>Responsável</span><select data-deal-owner="${deal.id}" ${deal.status==='deleted'?'disabled':''} aria-label="Responsável pelo negócio ${escapeHtml(deal.title)}">${organizationOwnerOptions(state.users,deal.owner_id,{emptyLabel:'— Selecionar usuário —',currentName:deal.owner_name})}</select></label>${dealLeadFields(deal,state.leadSources||[])}${dealContactTypeControl(deal)}<label class="mobile-stage-control">Mover para<select data-deal-stage="${deal.id}" ${deal.status==='deleted'?'disabled':''}>${state.pipeline.stages.map(option => `<option value="${option.id}" ${option.id === deal.stage_id ? 'selected' : ''}>${escapeHtml(option.name)}</option>`).join('')}</select></label></article>`;}
function pipelineStageMore(id,shown,total){return shown<total?`<button type="button" class="ghost-button" data-load-pipeline-stage="${id}" style="margin:12px;width:calc(100% - 24px)">Carregar mais ${Math.min(pipelineStagePageSize,total-shown)} negócios (${shown} de ${total} exibidos)</button>`:'';}
function refreshPipelineStageTotals(){document.querySelectorAll('#view-pipeline .stage-column').forEach(column=>{const id=Number(column.dataset.stage),deals=state.pipeline.deals.filter(deal=>deal.stage_id===id),shown=column.querySelectorAll('[data-deal]').length;column.querySelector('.stage-header b').textContent=deals.length;column.querySelector('.stage-header span').textContent=money(deals.reduce((sum,deal)=>sum+deal.value_cents,0),true);const button=column.querySelector('[data-load-pipeline-stage]'),more=pipelineStageMore(id,shown,deals.length);if(button)button.outerHTML=more;else if(more)column.insertAdjacentHTML('beforeend',more);});bindPipelinePages();}
function bindPipelinePages(){
 const root=document.querySelector('#view-pipeline'),scope=scopedPreference('pipeline-filters'),version=pipelineRenderVersion,current=()=>state.view==='pipeline'&&scope===scopedPreference('pipeline-filters')&&version===pipelineRenderVersion;
 const rebind=()=>{bindPipelineTools();bindDealLeadControls({root,api,sources:state.leadSources||[],onSaved:(id,field,value,saved)=>{const deal=state.pipeline?.deals.find(item=>item.id===id);if(deal){deal[field]=value;if(field==='lead_source_id'){deal.lead_source=(state.leadSources||[]).find(source=>source.id===value)||null;deal.lead_source_manual=saved?.lead_source_manual??1;}}},onError:message=>toast('Não foi possível atualizar',message,'error')});bindDragAndDrop();bindPipelinePages();};
 root.querySelectorAll('[data-load-pipeline-stage]').forEach(button=>button.onclick=()=>{
  if(!current()||root.querySelector('#deal-bulk-toolbar')?.dataset.busy)return;
  const id=Number(button.dataset.loadPipelineStage),column=button.closest('.stage-column'),deals=state.pipeline.deals.filter(deal=>deal.stage_id===id),previous=pipelineStageVisible.get(id)||pipelineStagePageSize;
  if(previous>=deals.length)return button.remove();pipelineStageVisible.set(id,previous+pipelineStagePageSize);reconcilePipelineOrder();
  column.querySelector(`[data-deal="${deals[previous]?.id}"] button`)?.focus({preventScroll:true});
 });
 const listMore=root.querySelector('[data-load-pipeline-list]');if(listMore)listMore.onclick=function(){
  if(!current()||root.querySelector('#deal-bulk-toolbar')?.dataset.busy)return;const previous=pipelineListVisible;pipelineListVisible+=pipelineListPageSize;reconcilePipelineOrder();root.querySelector(`[data-deal-list-row="${state.pipeline.deals[previous]?.id}"] input`)?.focus({preventScroll:true});
 };
}

async function openNewDeal(stageId = null) {
  const form = document.querySelector('#deal-form');
  delete form.dataset.creationKey;delete form.dataset.creationSignature;delete form.querySelector('[type=submit]').dataset.creationAttempt;
  form.querySelector('[data-new-deal-attribution]')?.remove();form.insertAdjacentHTML('afterbegin',`<div class="form-grid-two" data-new-deal-attribution><label>Origem<select name="deal_lead_source_id" aria-label="Origem">${leadSourceOptions(state.leadSources||[],null)}</select></label><label>Intenção<select name="deal_lead_temperature" aria-label="Intenção">${temperatureOptions(null)}</select></label></div>`);
  const submit = form.querySelector('[type=submit]');
  submit.disabled = true;
  try {
    state.contacts = await api('/api/contacts');
    const selectedStage = stageId || state.pipeline.stages[0]?.id;
    document.querySelector('#deal-contact').innerHTML = `<option value="">+ Criar um novo lead agora</option>${state.contacts.map(contact => `<option value="${contact.id}">${escapeHtml(contact.name)}${contact.company ? ` · ${escapeHtml(contact.company)}` : ''}</option>`).join('')}`;
    document.querySelector('#deal-stage').innerHTML = state.pipeline.stages.map(stage => `<option value="${stage.id}" ${stage.id === selectedStage ? 'selected' : ''}>${escapeHtml(stage.name)}</option>`).join('');
    form.reset();
    document.querySelector('#deal-stage').value = String(selectedStage);
    toggleDealContactFields();
    openModal('deal-modal');
  } catch (error) {
    toast('Não foi possível preparar o negócio', error.message, 'error');
  } finally {
    submit.disabled = false;
  }
}

function toggleDealContactFields() {
  const creating=!document.querySelector('#deal-contact').value; const fields=document.querySelector('#new-deal-contact-fields');
  fields.hidden=!creating;
}
document.querySelector('#deal-contact').addEventListener('change',toggleDealContactFields);

function bindDragAndDrop() {
  if(state.pipeline?.pipeline?.archived_at){document.querySelectorAll('.deal-item').forEach(item=>{item.draggable=false;item.onclick=event=>{if(!event.target.closest('button,select,label')){const deal=state.pipeline.deals.find(row=>row.id===Number(item.dataset.deal));if(deal&&deal.status!=='deleted')openDealEditor(deal);}};});return;}
  let dragged; let moved = false;
  document.querySelectorAll('.deal-item').forEach(item => {
    item.ondragstart = event => { if(item.getAttribute('aria-busy')==='true'){event.preventDefault();return;}dragged = item; moved = true; item.classList.add('dragging'); document.body.classList.add('pipeline-drag-active'); event.dataTransfer.effectAllowed='move'; event.dataTransfer.setData('text/plain',item.dataset.deal); };
    item.ondragend = () => { item.classList.remove('dragging'); document.body.classList.remove('pipeline-drag-active'); document.querySelectorAll('.stage-column,[data-deal-drop]').forEach(c=>c.classList.remove('dragover')); setTimeout(()=>{moved=false;},40); };
    item.onclick = event => { if (item.getAttribute('aria-busy')!=='true'&&!moved && !event.target.closest('button,select,label')) { const deal=state.pipeline.deals.find(entry=>entry.id===Number(item.dataset.deal)); if(deal&&deal.status!=='deleted')openDealEditor(deal); } };
  });
  document.querySelectorAll('.stage-column').forEach(column => {
    column.ondragover = event => { event.preventDefault(); column.classList.add('dragover'); };
    column.ondragleave = () => column.classList.remove('dragover');
    column.ondrop = async event => {
      event.preventDefault(); column.classList.remove('dragover'); if (!dragged) return;
      const node=dragged,id=Number(node.dataset.deal),cached=state.pipeline.deals.find(deal=>deal.id===id);if(cached?.status==='open'&&cached.stage_id===Number(column.dataset.stage))return;
      await movePipelineDeal(id,{stage_id:Number(column.dataset.stage)},{node,target:column});
    };
  });
  document.querySelectorAll('[data-deal-stage]').forEach(select => select.onchange = async () => {
    await movePipelineDeal(Number(select.dataset.dealStage),{stage_id:Number(select.value)},{node:select.closest('[data-deal]'),target:document.querySelector(`#view-pipeline [data-stage="${Number(select.value)}"]`)});
  });
  document.querySelectorAll('[data-deal-owner]').forEach(select=>select.onchange=async event=>{
    event.stopPropagation();select.disabled=true;const scope=pipelineLiveContext();
    try{const updated=await api(`/api/deals/${select.dataset.dealOwner}`,{method:'PATCH',body:{owner_id:select.value?Number(select.value):null}});if(scope!==pipelineLiveContext()||state.view!=='pipeline')return;const deal=state.pipeline.deals.find(item=>item.id===Number(select.dataset.dealOwner));if(deal)Object.assign(deal,updated);const avatar=select.closest('.deal-owner-control')?.querySelector('.mini-avatar');if(avatar)avatar.textContent=updated.owner_avatar||(updated.owner_name?initials(updated.owner_name):'—');reconcilePipelineOrder();toast('Responsável alterado',`${updated.owner_name || 'A pessoa escolhida'} agora cuida deste negócio.`);}
    catch(error){if(scope===pipelineLiveContext()){const deal=state.pipeline.deals.find(item=>item.id===Number(select.dataset.dealOwner));if(deal)select.value=deal.owner_id?String(deal.owner_id):'';toast('Não foi possível alterar',error.message,'error');}}finally{select.disabled=false;}
  });
  document.querySelectorAll('[data-create-deal-task]').forEach(button => button.onclick = async event => {
    event.stopPropagation();
    const deal=state.pipeline.deals.find(item=>item.id===Number(button.dataset.createDealTask));
    if(deal){if(deal.task_activity?.total)await openContextTasks({deal});else await openTaskModal(null,null,deal);}
  });
  document.querySelectorAll('[data-deal-drop]').forEach(zone=>{
    zone.ondragover=event=>{event.preventDefault();event.stopPropagation();zone.classList.add('dragover');};
    zone.ondragleave=()=>zone.classList.remove('dragover');
    zone.ondrop=async event=>{event.preventDefault();event.stopPropagation();zone.classList.remove('dragover');if(!dragged)return;const id=Number(dragged.dataset.deal);document.body.classList.remove('pipeline-drag-active');
      if(zone.dataset.dealDrop==='won')await movePipelineDeal(id,{status:'won'},{node:dragged});
      if(zone.dataset.dealDrop==='lost')await movePipelineDeal(id,{status:'lost'},{node:dragged});
      if(zone.dataset.dealDrop==='delete'&&confirm('Excluir este negócio do funil? Ele ficará na lista de excluídos e o contato continuará salvo.')){try{await api(`/api/deals/${id}`,{method:'DELETE'});toast('Negócio excluído','O card foi removido e o contato foi mantido.');await renderPipeline();}catch(error){toast('Não foi possível excluir',error.message,'error');}}
    };
  });
}
function canManageLossReasons(){return ['create','edit','delete','reorder'].some(action=>canUse(state.user,`loss_reasons.${action}`));}
function bindLossReasonControls(root){root?.querySelectorAll('[data-manage-loss-reasons]').forEach(button=>button.onclick=()=>void manageLossReasons());}
async function manageLossReasons({readOnly=false}={}){
 const headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken},scope=scopedPreference('loss-reasons'),fromLoss=!document.querySelector('#loss-modal').hidden,selected=document.querySelector('#loss-reason-select').value;
 try{
  const {openLossReasonManager}=await import('./assets/loss-reasons.js');
  await openLossReasonManager({readOnly,permissions:Object.fromEntries(['create','edit','delete','reorder'].map(action=>[action,canUse(state.user,`loss_reasons.${action}`)])),api:(path,options={})=>api(path,{...options,headers}),isCurrent:()=>scope===scopedPreference('loss-reasons'),onClose:async changed=>{
   if(!changed||scope!==scopedPreference('loss-reasons'))return;
   if(fromLoss){const reasons=await api('/api/loss-reasons',{fresh:true});document.querySelector('#loss-reason-empty').hidden=reasons.length>0;document.querySelector('#loss-reason-select').innerHTML='<option value="">Selecione…</option>'+reasons.map(reason=>`<option value="${reason.id}">${escapeHtml(reason.name)}</option>`).join('');document.querySelector('#loss-reason-select').value=reasons.some(reason=>String(reason.id)===selected)?selected:'';}
   else if(state.view==='pipeline')await renderPipeline();
   else if(state.view==='qualification')await renderQualification();
   else if(state.view==='overview')await renderOverview();
  }});
 }catch(error){toast('Não foi possível abrir os motivos',error.message,'error');}
}
async function openLossDialog(dealId){return movePipelineDeal(dealId,{status:'lost'},{node:document.querySelector(`#view-pipeline [data-deal="${dealId}"]`)});}
async function prepareDealLoss(body,context){
 if(body.status!=='lost')return body;if(!context.isCurrent())return null;
 const {openLossReasonPrompt}=await import('./assets/loss-reason-input.js');if(!context.isCurrent())return null;
 const result=await openLossReasonPrompt({api:context.api,isCurrent:context.isCurrent,initial:body});return result&&context.isCurrent()?{...body,...result}:null;
}

function openDealDetail(id,loadedDeal=null){return openDealPage(id,loadedDeal);}
function openDealEditor(deal){if(deal)return openDealPage(deal.id,deal);}
function openDealPage(id,record=null){closeModals();return navigate('deal',{dealId:Number(id),record});}
let dealWorkspaceController=null;
async function renderDealPage(payload={}){
 const dealId=Number(payload?.dealId||dealIdFromHash(location.hash)||state.activeDealId);if(!Number.isSafeInteger(dealId)||dealId<1)throw new Error('Negócio não encontrado.');state.activeDealId=dealId;
 const scope=scopedPreference('deal-page'),token=navigationToken,user=state.user,session=csrfToken,context=lazyWorkspaceContext('deal'),headers={...companyRequestHeaders(),'X-CSRF-Token':session},isCurrent=()=>context.isCurrent()&&scope===scopedPreference('deal-page')&&token===navigationToken&&state.view==='deal'&&state.activeDealId===dealId&&state.user===user&&csrfToken===session;
 const scopedApi=(path,options={})=>{if(!isCurrent())throw Object.assign(new Error('A visualização mudou.'),{staleRequest:true});return api(path,{...options,headers:{...headers,...options.headers}});};
 const {renderDealWorkspace}=await import('./assets/deal-workspace.js');if(!isCurrent())return;
 const controller=await renderDealWorkspace(document.querySelector('#view-deal'),{dealId,api:scopedApi,isCurrent,canEdit:canUse(state.user,'deals.edit'),canDelete:canUse(state.user,'deals.delete'),canViewTasks:Boolean(state.user),canSendEmail:Boolean(state.user),taskPermissions:{create:canUse(state.user,'tasks.create'),edit:canUse(state.user,'tasks.edit'),delete:canUse(state.user,'tasks.delete')},loadTaskTypes:ensureTaskTypes,onNewTask:deal=>openTaskModal(null,null,deal),onEditTask:task=>openTaskModal(null,task),onTaskMutation:()=>{taskWindows.clear();taskLoads.clear();recentViews.clear();taskLoadVersion++;},icon,notify:toast,
  prepareMutation:async(deal,body)=>{
   if(!body.stage_id&&!body.status)return body;if(!isCurrent())throw Object.assign(new Error('A visualização mudou.'),{staleRequest:true});
   if(body.status==='lost'){body=await prepareDealLoss(body,{api:scopedApi,isCurrent});if(!body||!isCurrent())return null;}
   const prepared=workflowMoveGuard(deal,body);if(!prepared)throw new Error('Atualize os dados do negócio antes de mover.');return prepared;
  },
  onBack:deal=>{state.selectedPipelineId=deal.pipeline_id;void navigate('pipeline',{refresh:true});},onDeleted:deal=>{if(isCurrent()){state.selectedPipelineId=deal.pipeline_id;void navigate('pipeline',{refresh:true});}},onConversation:deal=>void navigate('inbox',deal.conversation_id),onTasks:deal=>void openContextTasks({deal}),onWorkflow:deal=>void openBusinessWorkflow(deal.id),onIntegrations:()=>void navigate('meta'),onSaved:saved=>{for(const person of saved?.people||[])applyCanonicalContactRecord(person);state.inboxListVersion='';recentViews.delete('pipeline');recentViews.delete('contacts');}});
 if(isCurrent())dealWorkspaceController=controller;else controller?.close();
}
function openLegacyDealDetail(id,loadedDeal=null) {
  const deal = loadedDeal || state.pipeline?.deals.find(item => item.id === id); if (!deal) return;
  const stageName = deal.stage_name || state.pipeline?.stages.find(stage => stage.id === deal.stage_id)?.name || '—';
  document.querySelector('#detail-modal-content').innerHTML = `<div class="modal-icon">${icon('pipeline')}</div><p class="overline">Oportunidade</p><h2>${escapeHtml(deal.title)}</h2><div class="detail-summary-grid"><span><small>Contato</small><strong>${escapeHtml(deal.contact_name || '—')}</strong></span><span><small>Empresa</small><strong>${escapeHtml(deal.company || '—')}</strong></span><span><small>Valor</small><strong>${money(deal.value_cents)}</strong></span><span><small>Fit</small><strong>${deal.score || 0}%</strong></span><span><small>Etapa</small><strong>${escapeHtml(stageName)}</strong></span><span><small>Status</small><strong>${deal.status === 'open' ? 'Em andamento' : deal.status === 'won' ? 'Ganho' : 'Perdido'}</strong></span></div>${dealContactTypeControl(deal)}${dealOriginDetails(deal)}<div class="ai-deal-summary"><div><small>Resumo da IA</small><p>${escapeHtml(deal.ai_summary || 'Ainda não há interações suficientes para gerar um resumo.')}</p><strong>Próxima ação: ${escapeHtml(deal.next_action || 'Aguardar nova interação.')}</strong></div></div><div class="modal-actions"><button class="ghost-button" type="button" id="view-deal-tasks">${icon('calendar')} Tarefas</button><button class="ghost-button" type="button" data-edit-deal="${deal.id}">${icon('sliders')} Editar lead</button>${deal.conversation_id ? `<button class="ghost-button detail-conversation-button" data-open-deal-conversation="${deal.conversation_id}">${icon('message')} Ir para a conversa</button>` : ''}</div>`;
  openModal('detail-modal');
  bindDealClassificationControls(document.querySelector('#detail-modal-content'),{closeOnSave:true});
  document.querySelector('#view-deal-tasks')?.addEventListener('click',()=>void openContextTasks({deal}));
  document.querySelector('#detail-modal-content .modal-actions')?.insertAdjacentHTML('beforeend',`<button class="ghost-button" type="button" data-open-workflow="${deal.id}">Histórico e automação</button>`);
  document.querySelector('[data-open-workflow]')?.addEventListener('click',()=>void openBusinessWorkflow(deal.id));
  document.querySelector('[data-edit-deal]')?.addEventListener('click',()=>openDealEditor(deal));
  document.querySelector('[data-open-deal-conversation]')?.addEventListener('click', event => { closeModals(); navigate('inbox', Number(event.currentTarget.dataset.openDealConversation)); });
}

function openLegacyDealEditor(deal){
  const host=document.querySelector('#detail-modal-content');const phone=String(deal.phone||'').startsWith('manual:')?'':deal.phone||'';
  host.innerHTML=`<div class="deal-edit-top"><div><div class="modal-icon">${icon('sliders')}</div><p class="overline">Editar oportunidade</p></div>${deal.conversation_id?`<button type="button" class="ghost-button deal-conversation-top" data-open-deal-conversation="${deal.conversation_id}">${icon('message')} Ir para a conversa</button>`:''}</div><h2>${escapeHtml(deal.title)}</h2><p>Atualize os dados do negócio e do contato. Somente o nome do negócio e a etapa são obrigatórios.</p><form id="deal-edit-form" class="deal-edit-form"><label>Nome do negócio<input name="title" maxlength="160" value="${escapeHtml(deal.title)}" required></label><div class="form-grid-two"><label>Contato<input name="contact_name" maxlength="120" value="${escapeHtml(deal.contact_name||'')}"></label><label>Empresa<input name="company" maxlength="120" value="${escapeHtml(deal.company||'')}"></label></div><div class="form-grid-two"><label>Telefone<input name="phone" maxlength="30" value="${escapeHtml(phone)}"></label><label>E-mail<input name="email" type="email" maxlength="160" value="${escapeHtml(deal.email||'')}"></label></div><label>Segmento<input name="segment" maxlength="100" value="${escapeHtml(deal.segment||'')}"></label><div class="form-grid-two"><label>Etapa<select name="stage_id" required>${state.pipeline.stages.map(stage=>`<option value="${stage.id}" ${stage.id===deal.stage_id?'selected':''}>${escapeHtml(stage.name)}</option>`).join('')}</select></label><label>Valor estimado (R$)<input name="value" type="number" min="0" step="0.01" value="${(Number(deal.value_cents)||0)/100}"></label></div><div class="form-grid-two"><label>Previsão de fechamento<input name="expected_close_at" type="date" value="${escapeHtml(String(deal.expected_close_at||'').slice(0,10))}"></label><label>Fit comercial (%)<input name="score" type="number" min="0" max="100" value="${Number(deal.score)||0}" readonly aria-description="Calculado pelos Critérios de Qualificação"></label></div><label class="sdr-notes-field"><span>Anotação do SDR</span><textarea name="sdr_notes" rows="4" maxlength="1000" placeholder="Registre contexto da abordagem, objeções, combinados e próximos passos…">${escapeHtml(deal.sdr_notes||'')}</textarea><small>Esta anotação fica vinculada ao contato e disponível para toda a equipe.</small></label><div class="modal-actions"><button type="button" class="ghost-button" data-cancel-deal-edit>Cancelar</button><button type="submit" class="primary-button">Salvar alterações</button></div></form>`;
  openModal('detail-modal');
  host.querySelector('#deal-edit-form').insertAdjacentHTML('afterbegin',dealContactTypeControl(deal));bindDealClassificationControls(host,{closeOnSave:true});
  host.querySelector('#deal-edit-form').insertAdjacentHTML('beforeend',`<button type="button" class="ghost-button" data-deal-workflow="${deal.id}">Histórico e automação do negócio</button>`);
  host.querySelector('[data-deal-workflow]').onclick=()=>void openBusinessWorkflow(deal.id);
  host.querySelector('#deal-edit-form').insertAdjacentHTML('afterbegin',`<div class="form-grid-two"><label>Origem<select name="lead_source_id" aria-label="Origem">${leadSourceOptions(state.leadSources||[],deal.lead_source_id)}</select></label><label>Intenção<select name="lead_temperature" aria-label="Intenção">${temperatureOptions(deal.lead_temperature)}</select></label></div>`);
  host.querySelector('#deal-edit-form .form-grid-two').insertAdjacentHTML('afterend',`<details class="deal-origin-disclosure"><summary>Rastreamento de origem</summary>${dealOriginDetails(deal)}</details>`);
  host.querySelector('[data-cancel-deal-edit]').addEventListener('click',closeModals);
  host.querySelector('[data-open-deal-conversation]')?.addEventListener('click',event=>{closeModals();navigate('inbox',Number(event.currentTarget.dataset.openDealConversation));});
  if(String(deal.phone||'').startsWith('instagram:')){const phoneInput=host.querySelector('#deal-edit-form input[name=phone]');if(phoneInput){phoneInput.value='Instagram Direct';phoneInput.disabled=true;}}
  host.querySelector('#deal-edit-form').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;const button=form.querySelector('[type=submit]');const values=Object.fromEntries(new FormData(form));button.disabled=true;button.textContent='Salvando…';try{await api(`/api/deals/${deal.id}`,{method:'PATCH',body:{lead_source_id:values.lead_source_id?Number(values.lead_source_id):null,lead_temperature:values.lead_temperature||null,title:values.title,stage_id:Number(values.stage_id),value_cents:Math.round(Number(values.value||0)*100),expected_close_at:values.expected_close_at||null,contact:{name:values.contact_name,company:values.company,phone:values.phone,email:values.email,segment:values.segment,notes:values.sdr_notes}}});closeModals();toast('Lead atualizado','As alterações já aparecem no funil.');await renderPipeline();}catch(error){toast('Não foi possível editar',error.message,'error');button.disabled=false;button.textContent='Salvar alterações';}});
}

function contactReadQuery(){
 const contactScope=scopedPreference('contact-browser');
  let activeFilters={},browserPrefs={};
  try{activeFilters=JSON.parse(localStorage.getItem(scopedPreference('contact-filters'))||'{}')||{};browserPrefs=JSON.parse(localStorage.getItem(contactScope)||'{}')||{};}catch{}
  const initialPage=Number.isSafeInteger(browserPrefs.page)&&browserPrefs.page>0?browserPrefs.page:1;
  const initialQuery=new URLSearchParams({...activeFilters,q:browserPrefs.q||'',scope:browserPrefs.scope||'all',page:String(initialPage),sort:contactSortValue(browserPrefs.sort)});
 return {contactScope,browserPrefs,initialQuery,activeFilters};
}
function contactViewSelectorHtml(){
 const selected=state.contactViewChoice?state.contactView:'';
 return `<span class="contact-filter-control"><select id="contact-view-selector" aria-label="Exibir pessoas ou empresas"><option value="" ${selected===''?'selected':''}>- Selecione -</option><option value="people" ${selected==='people'?'selected':''}>Pessoas</option><option value="companies" ${selected==='companies'?'selected':''}>Empresas</option></select></span>`;
}
function bindContactViewSelector(contactScope){
 const select=document.querySelector('#view-contacts #contact-view-selector');
 select.onchange=()=>{if(contactScope!==scopedPreference('contact-browser'))return;state.contactViewChoice=Boolean(select.value);state.contactView=select.value==='companies'?'companies':'people';try{const saved=JSON.parse(localStorage.getItem(contactScope)||'{}')||{};localStorage.setItem(contactScope,JSON.stringify({...saved,view:select.value}));}catch{}void renderContacts();};
}
function contactSortSelectorHtml(value,companies=false){return `<span class="contact-filter-control"><select id="contact-sort" aria-label="Ordenar ${companies?'empresas':'contatos'}">${contactSortOptions.map(([key,label])=>`<option value="${key}" ${contactSortValue(value)===key?'selected':''}>${escapeHtml(label)}</option>`).join('')}</select></span>`;}
function contactCompanyCardsHtml(items){return items.map(org=>`<article class="panel organization-card" data-organization-id="${org.id}"><span class="mini-avatar">${initials(org.name)}</span><div><h3>${escapeHtml(org.name)}</h3><p>${org.contact_count} contato(s) · ${money(org.pipeline_value)} em aberto</p>${org.segment?`<span class="stage-badge">${escapeHtml(org.segment)}</span>`:''}</div></article>`).join('')||'<div class="empty-state"><h3>Nenhuma empresa</h3><p>Crie a primeira empresa e vincule seus contatos.</p></div>';}
let contactRenderVersion=0;
async function renderContacts() {
  const version=++contactRenderVersion;
  refreshVisibleContactPage=null;
  setLoading('#view-contacts');
  const {contactScope,browserPrefs,initialQuery,activeFilters:storedFilters}=contactReadQuery();let activeFilters=storedFilters;
  if(state.contactViewScope!==contactScope){state.contactViewScope=contactScope;state.contactViewChoice=['people','companies'].includes(browserPrefs.view);state.contactView=browserPrefs.view==='companies'?'companies':'people';}
  const companies=state.contactView==='companies',navigation=navigationToken;
  const current=()=>version===contactRenderVersion&&navigation===navigationToken&&state.view==='contacts'&&contactScope===scopedPreference('contact-browser');
  let initialContacts,organizations;
  try{
    [initialContacts,organizations]=await Promise.all([
      companies?null:api(`/api/contacts/page?${initialQuery}`),
      companies||activeFilters.company?api('/api/organizations'):null,
      ensureContactTypes()
    ]);
  }finally{if(current())document.querySelector('#view-contacts').classList.remove('is-loading');}
  if(!current())return;
  const organizationOptions=items=>items.map(org=>`<option value="${org.id}">${escapeHtml(org.name)}</option>`).join('');
  if(state.contactView==='companies'){
    document.querySelector('#view-contacts').innerHTML=`<div class="section-head"><div><h2>Empresas</h2><p>Cada empresa pode reunir vários contatos e oportunidades.</p></div><div class="section-actions"><button class="primary-button" id="new-organization">${icon('plus')} Nova empresa</button></div></div><div class="table-panel"><div class="table-toolbar contact-toolbar"><div class="contact-search-group">${contactViewSelectorHtml()}<div class="inbox-search">${icon('search')}<input id="organization-search" placeholder="Pesquisar empresa" aria-label="Pesquisar empresas" value="${escapeHtml(browserPrefs.companyQuery||'')}" /></div>${contactSortSelectorHtml(browserPrefs.companySort,true)}</div></div></div><div class="organization-grid">${contactCompanyCardsHtml(sortContactRecords(organizations,browserPrefs.companySort))}</div>`;
    bindContactViewSelector(contactScope);
    const organizationSearch=document.querySelector('#organization-search'),organizationSort=document.querySelector('#contact-sort'),organizationGrid=document.querySelector('#view-contacts .organization-grid');const filterOrganizations=()=>{if(contactScope!==scopedPreference('contact-browser')||state.view!=='contacts'||!organizationGrid.isConnected)return;const query=organizationSearch.value.trim().toLocaleLowerCase('pt-BR');document.querySelectorAll('#view-contacts [data-organization-id]').forEach(card=>{card.hidden=!card.textContent.toLocaleLowerCase('pt-BR').includes(query);});try{const saved=JSON.parse(localStorage.getItem(contactScope)||'{}')||{};localStorage.setItem(contactScope,JSON.stringify({...saved,companyQuery:organizationSearch.value}));}catch{}};organizationSearch.addEventListener('input',filterOrganizations);filterOrganizations();
    organizationSort.onchange=()=>{if(contactScope!==scopedPreference('contact-browser')||state.view!=='contacts'||!organizationGrid.isConnected)return;const sort=contactSortValue(organizationSort.value);organizationGrid.innerHTML=contactCompanyCardsHtml(sortContactRecords(organizations,sort));filterOrganizations();try{const saved=JSON.parse(localStorage.getItem(contactScope)||'{}')||{};localStorage.setItem(contactScope,JSON.stringify({...saved,companySort:sort}));}catch{}};
    document.querySelector('#new-organization').addEventListener('click',async()=>{const name=prompt('Nome da empresa');if(!name)return;try{await api('/api/organizations',{method:'POST',body:{name}});toast('Empresa criada','Agora ela pode receber vários contatos.');await renderContacts();}catch(error){toast('Não foi possível criar',error.message,'error');}});return;
  }
  let contactResponse=initialContacts;
  const rememberContacts=items=>{state.contacts=[...new Map([...state.contacts.filter(c=>state.selectedContacts.has(c.id)),...items].map(c=>[c.id,c])).values()];};
  rememberContacts(contactResponse.items);
  document.querySelector('#view-contacts').innerHTML = `<div class="section-head contact-section-head"><div><h2>Contatos</h2><p><span class="stage-badge contact-total-count">${contactResponse.total} contatos</span></p></div><div class="section-actions contact-transfer-actions"><button type="button" class="ghost-button" id="import-contacts">${contactTransferIcon('import')} Importar contatos</button><button type="button" class="ghost-button" id="export-contacts">${contactTransferIcon('export')} Exportar contatos</button><button type="button" class="primary-button" id="new-manual-conversation" data-permission="conversations.create">${icon('plus')} Nova conversa</button></div></div><div class="table-panel"><div class="table-toolbar contact-toolbar"><div class="contact-search-group"><div class="inbox-search">${icon('search')}<input id="contact-search" placeholder="Pesquisar nome ou empresa" aria-label="Pesquisar contatos" /></div>${contactViewSelectorHtml()}${contactSortSelectorHtml(browserPrefs.sort)}</div><div class="bulk-actions contact-selection-actions" role="group" aria-label="Ações nos contatos selecionados" ${state.selectedContacts.size?'':'hidden'}><span id="contact-toolbar-selection" role="status">Selecione contatos para agir</span><button type="button" class="ghost-button" id="contacts-to-campaign" disabled>${icon('send')} Disparo</button><button type="button" class="ghost-button danger-outline" id="delete-contacts" disabled>${icon('trash')} Excluir</button></div></div><div class="contact-table-scroll" tabindex="0" role="region" aria-label="Lista de contatos"><table class="data-table contact-table"><thead><tr><th><input type="checkbox" id="select-all-contacts" aria-label="Selecionar contatos desta página"></th><th>Contato</th><th>Tipo de Contato</th><th>Empresa</th><th>Funil</th><th>Etapa</th><th>Canal de aquisição</th><th>Valor</th><th>Fit</th></tr></thead><tbody id="contact-body"></tbody></table></div></div>`;
  document.querySelector('#view-contacts .table-toolbar').insertAdjacentHTML('afterend',`<details class="contact-filters contact-filter-disclosure" aria-label="Filtros de contatos"><summary class="contact-filters-heading"><span>${icon('sliders')}<strong>Filtros</strong><small id="contact-filter-count"></small></span>${icon('chevron')}</summary><div class="contact-filter-body"><div class="contact-filter-grid"><label><span>Pesquisar por</span><span class="contact-filter-control"><select id="contact-search-scope" aria-label="Pesquisar por"><option value="all">Nome ou empresa</option><option value="name">Somente contato</option><option value="company">Somente empresa</option></select></span></label><label><span>Empresa</span><span class="contact-filter-control"><select id="contact-company-filter"><option value="">Todas</option>${organizationOptions(organizations||[])}</select></span></label><label><span>Funil</span><span class="contact-filter-control"><select id="contact-pipeline-filter"><option value="">Todos</option>${contactResponse.options.pipelines.map(({id,name})=>`<option value="${id}">${escapeHtml(name)}</option>`).join('')}</select></span></label><label><span>Etapa comercial</span><span class="contact-filter-control"><select id="contact-stage-filter"><option value="">Todas</option>${contactResponse.options.stages.map(value=>`<option>${escapeHtml(value)}</option>`).join('')}</select></span></label><label><span>Canal de aquisição</span><span class="contact-filter-control"><select id="contact-acquisition-filter"><option value="">Todos</option>${contactResponse.options.acquisition.map(value=>`<option>${escapeHtml(value)}</option>`).join('')}</select></span></label><label><span>Qualificação</span><span class="contact-filter-control"><select id="contact-qualification-filter"><option value="">Todas</option><option value="lead">Lead</option><option value="mql">MQL</option><option value="sql">SQL</option><option value="customer">Cliente</option></select></span></label><label><span>Ciclo</span><span class="contact-filter-control"><select id="contact-lifecycle-filter"><option value="">Todos</option><option value="lead">Em prospecção</option><option value="customer">Cliente</option><option value="inactive">Inativo/retomada</option></select></span></label></div><footer class="contact-filter-footer"><button type="button" class="ghost-button" id="clear-contact-filters">Limpar filtros</button><button type="button" class="primary-button" id="apply-contact-filters">Salvar e aplicar</button></footer></div></details>`);
  bindViewLinks();
  bindContactRows();
  const disclosure=document.querySelector('.contact-filter-disclosure');
  const companySelect=document.querySelector('#contact-company-filter');
  disclosure.addEventListener('toggle',async()=>{
    if(!disclosure.open||organizations||companySelect.disabled||!companySelect.isConnected)return;
    companySelect.disabled=true;
    try{
      const items=await api('/api/organizations');
      if(contactScope!==scopedPreference('contact-browser')||!companySelect.isConnected)return;
      organizations=items;
      companySelect.insertAdjacentHTML('beforeend',organizationOptions(items));
    }catch(error){
      if(contactScope===scopedPreference('contact-browser')&&state.view==='contacts'&&companySelect.isConnected)toast('Não foi possível carregar as empresas',error.message,'error');
    }finally{companySelect.disabled=false;}
  });
  const filterNames=['company','pipeline','stage','acquisition','qualification','lifecycle'];
  filterNames.forEach(name=>{const select=document.querySelector(`#contact-${name}-filter`);select.value=activeFilters[name]||'';activeFilters[name]=select.value;});
  const updateFilterCount=()=>{const count=filterNames.filter(name=>activeFilters[name]).length;document.querySelector('#contact-filter-count').textContent=count?`${count} ativo${count===1?'':'s'}`:'Abrir filtros';};
  const contactBody=document.querySelector('#contact-body');
  const tablePanel=document.querySelector('#view-contacts .table-panel');
  tablePanel.insertAdjacentHTML('beforeend',`<div class="contact-pagination"><span id="contact-page-status" role="status"></span><span id="contact-selected-count"></span><div><button type="button" class="ghost-button" id="contact-page-prev" aria-label="Página anterior de contatos">Anterior</button><button type="button" class="ghost-button" id="contact-page-next" aria-label="Próxima página de contatos">Próxima</button></div></div>`);
  let contactPageNumber=contactResponse.page,requestVersion=0,searchTimer;
  document.querySelector('#contact-search').value=browserPrefs.q||'';
  document.querySelector('#contact-search-scope').value=['all','name','company'].includes(browserPrefs.scope)?browserPrefs.scope:'all';
  bindContactViewSelector(contactScope);
  const saveBrowserPrefs=()=>{if(contactScope!==scopedPreference('contact-browser')||state.view!=='contacts'||!contactBody.isConnected)return;try{localStorage.setItem(contactScope,JSON.stringify({...browserPrefs,view:state.contactViewChoice?state.contactView:'',q:document.querySelector('#contact-search').value,scope:document.querySelector('#contact-search-scope').value,sort:contactSortValue(document.querySelector('#contact-sort').value),page:contactPageNumber}));}catch{}};
  const paintContactPage=()=>{
    const page=contactResponse;contactPageNumber=page.page;
    contactBody.innerHTML=contactRows(page.items)||'<tr><td colspan="9" class="empty-table">Nenhum contato encontrado.</td></tr>';
    const start=page.matched?(page.page-1)*page.page_size+1:0,end=start?start+page.items.length-1:0;
    document.querySelector('#contact-page-status').textContent=`Página ${page.page} de ${page.pages} · ${start}–${end} de ${page.matched} contatos`;
    document.querySelector('#contact-page-prev').disabled=page.page<=1;
    document.querySelector('#contact-page-next').disabled=page.page>=page.pages;
    contactBody.removeAttribute('aria-busy');
    bindContactRows();updateContactSelectionState();
  };
  const requestContactPage=async(page=1)=>{
    if(contactScope!==scopedPreference('contact-browser')||state.view!=='contacts'||!contactBody.isConnected)return;
    const version=++requestVersion,q=document.querySelector('#contact-search').value.trim(),scope=document.querySelector('#contact-search-scope').value,sort=contactSortValue(document.querySelector('#contact-sort').value);
    contactBody.setAttribute('aria-busy','true');
    document.querySelector('#contact-page-prev').disabled=true;document.querySelector('#contact-page-next').disabled=true;
    document.querySelector('#contact-page-status').textContent='Atualizando contatos…';
    try{
      const params=new URLSearchParams({...activeFilters,q,scope,sort,page:String(page)});
      const response=await api(`/api/contacts/page?${params}`);
      if(version!==requestVersion||contactScope!==scopedPreference('contact-browser')||state.view!=='contacts'||!contactBody.isConnected)return;
      if(q!==document.querySelector('#contact-search').value.trim()||sort!==contactSortValue(document.querySelector('#contact-sort').value))return;
      contactResponse=response;rememberContacts(response.items);paintContactPage();saveBrowserPrefs();
    }catch(error){
      if(version!==requestVersion||contactScope!==scopedPreference('contact-browser')||!contactBody.isConnected)return;
      paintContactPage();document.querySelector('#contact-page-status').textContent='Não foi possível atualizar. Lista anterior mantida.';
      toast('Contatos não atualizados',error.message,'error');
    }
  };
  refreshVisibleContactPage=()=>{if(contactScope===scopedPreference('contact-browser')&&state.view==='contacts'&&contactBody.isConnected)void requestContactPage(contactPageNumber);};
  const applyContactFilters=()=>{if(contactScope!==scopedPreference('contact-browser')||state.view!=='contacts'||!contactBody.isConnected)return;clearTimeout(searchTimer);requestVersion++;contactPageNumber=1;saveBrowserPrefs();searchTimer=setTimeout(()=>requestContactPage(1),180);};
  document.querySelector('#contact-sort').onchange=()=>{if(contactScope!==scopedPreference('contact-browser')||state.view!=='contacts'||!contactBody.isConnected)return;clearTimeout(searchTimer);requestVersion++;contactPageNumber=1;saveBrowserPrefs();void requestContactPage(1);};
  document.querySelector('#contact-page-prev').onclick=()=>requestContactPage(Math.max(1,contactPageNumber-1));
  document.querySelector('#contact-page-next').onclick=()=>requestContactPage(contactPageNumber+1);
  document.querySelector('#contact-search').addEventListener('input',applyContactFilters);document.querySelector('#contact-search-scope').addEventListener('change',event=>{const labels={all:'Pesquisar nome ou empresa',name:'Pesquisar nome do contato',company:'Pesquisar nome da empresa'};document.querySelector('#contact-search').placeholder=labels[event.target.value];applyContactFilters();});document.querySelector('#apply-contact-filters').addEventListener('click',()=>{activeFilters=Object.fromEntries(filterNames.map(name=>[name,document.querySelector(`#contact-${name}-filter`).value]));try{localStorage.setItem(scopedPreference('contact-filters'),JSON.stringify(activeFilters));}catch{}applyContactFilters();updateFilterCount();document.querySelector('.contact-filter-disclosure').open=false;toast('Filtros aplicados','Sua preferência foi salva para este perfil.');});document.querySelector('#clear-contact-filters').addEventListener('click',()=>{activeFilters={};filterNames.forEach(name=>{document.querySelector(`#contact-${name}-filter`).value='';});try{localStorage.removeItem(scopedPreference('contact-filters'));}catch{}applyContactFilters();updateFilterCount();});
  paintContactPage();updateFilterCount();
  document.querySelector('#select-all-contacts').addEventListener('change', event => { for(const box of contactBody.querySelectorAll('[data-select-contact]')){const id=Number(box.dataset.selectContact);if(event.target.checked)state.selectedContacts.add(id);else state.selectedContacts.delete(id);box.checked=event.target.checked;} updateBulkActions();updateContactSelectionState(); });
  document.querySelector('#contacts-to-campaign').addEventListener('click', () => { state.automationTab='campaigns';navigate('automations'); });
  const importButton=document.querySelector('#import-contacts');importButton.disabled=!canUse(state.user,'deals.create')||!(state.user?.isMaster||['owner','admin','manager'].includes(state.user?.companyRole||state.user?.role));
  if(importButton.disabled)importButton.title='Disponível para administradores e gestores com acesso à criação de negócios.';
  importButton.addEventListener('click',()=>void importContacts());
  document.querySelector('#export-contacts').addEventListener('click',()=>void exportSelectedContacts({contacts:contactResponse.items,filters:{...activeFilters,q:document.querySelector('#contact-search').value.trim(),scope:document.querySelector('#contact-search-scope').value}}));
  document.querySelector('#new-manual-conversation').addEventListener('click',()=>void openManualConversation());
  document.querySelector('#delete-contacts').addEventListener('click', deleteSelectedContacts);
}

function contactPage(items,number=0,size=50){
  const total=items.length;const last=Math.max(0,Math.ceil(total/size)-1);number=Math.max(0,Math.min(last,Math.trunc(number)||0));
  const offset=number*size;return{number,total,start:total?offset+1:0,end:Math.min(total,offset+size),items:items.slice(offset,offset+size)};
}
function updateContactSelectionState(){
  const boxes=[...document.querySelectorAll('#contact-body [data-select-contact]')];
  const selected=boxes.filter(box=>box.checked).length;const all=document.querySelector('#select-all-contacts');
  if(all){all.checked=boxes.length>0&&selected===boxes.length;all.indeterminate=selected>0&&selected<boxes.length;all.disabled=!boxes.length;}
  const count=document.querySelector('#contact-selected-count');if(count)count.textContent=state.selectedContacts.size?`${state.selectedContacts.size} selecionado(s)` : '';
}
function contactRows(items) {
  return items.map(c => {const hasBusiness=Number(c.deal_id)>0,type=contactType(c),typeLabel=contactTypeLabel(c);return `<tr class="contact-row-clickable" data-contact="${c.id}"><td><input type="checkbox" data-select-contact="${c.id}" ${state.selectedContacts.has(c.id) ? 'checked' : ''} aria-label="Selecionar ${escapeHtml(c.name)}"></td><td><div class="contact-cell">${contactAvatar(c,'avatar')}<span><strong>${escapeHtml(c.name)}</strong><span>${escapeHtml(String(c.phone||'').startsWith('instagram:')?'Instagram Direct':c.phone)}</span></span></div></td><td data-contact-type="${escapeHtml(type)}">${escapeHtml(typeLabel)}</td><td>${escapeHtml(c.company || '—')}</td><td><span class="funnel-badge">${escapeHtml(hasBusiness?c.pipeline_name||'—':'—')}</span></td><td><span class="stage-badge">${escapeHtml(hasBusiness?c.stage_name||'—':'—')}</span></td><td><span class="acquisition-badge">${escapeHtml(c.acquisition_channel || 'Cadastro manual')}</span></td><td><strong>${hasBusiness?money(c.value_cents):'—'}</strong></td><td><span class="score-pill">${hasBusiness?`${c.score||0}%`:'—'}</span></td></tr>`;}).join('');
}

function bindContactRows() {
  document.querySelectorAll('[data-select-contact]').forEach(box => box.addEventListener('click', event => event.stopPropagation()));
  document.querySelectorAll('[data-select-contact]').forEach(box => box.addEventListener('change', () => { const id=Number(box.dataset.selectContact); box.checked ? state.selectedContacts.add(id) : state.selectedContacts.delete(id); updateBulkActions();updateContactSelectionState(); }));
  document.querySelectorAll('[data-contact]').forEach(row => row.addEventListener('click', () => openContactDetail(Number(row.dataset.contact))));
  updateBulkActions();
}

function updateBulkActions() { const count=state.selectedContacts.size,actions=document.querySelector('.contact-selection-actions');if(actions)actions.hidden=!count; ['contacts-to-campaign','delete-contacts'].forEach(id=>{const el=document.querySelector(`#${id}`);if(el)el.disabled=!count;});const status=document.querySelector('#contact-toolbar-selection');if(status)status.textContent=count?`${count} selecionado${count===1?'':'s'}`:'Selecione contatos para agir'; }

async function openContactDetail(id) {
 const context=lazyWorkspaceContext('contacts'),host=document.querySelector('#detail-modal-content');closeModals();host.innerHTML='<div data-contact-record-view><p role="status">Carregando pessoa e empresa…</p></div>';const root=host.firstElementChild;openModal('detail-modal');
 const current=()=>context.isCurrent()&&root.isConnected&&!document.querySelector('#detail-modal').hidden;
 try{const person=await context.api(`/api/contacts/${id}`,{fresh:true});if(!current())return;const fields=parseJson(person.custom_fields),businesses=person.related_businesses||(person.related_deal_ids||[]).map(id=>({id,title:'Negócio #'+id}));
  root.innerHTML=`<div class="contact-detail-top"><div class="contact-detail-heading"><p class="overline">Cadastro compartilhado</p><h2>${escapeHtml(contactDisplayName(person))}</h2></div><button type="button" class="ghost-button" data-edit-person>Editar dados</button></div><h3>Dados da Pessoa</h3><div class="detail-summary-grid">${[['Nome',person.name],['E-mail',person.email],['Telefone',String(person.phone||'').startsWith('instagram:')?'Instagram Direct':/^(?:manual:|import:|meta-lead:)/.test(String(person.phone||''))?'':person.phone],['Cargo',person.job_title??fields.job_title],['Rede social',person.social??fields.social],['Endereço',person.address??fields.address??person.location],['Observações da pessoa',person.notes]].map(([label,value])=>`<span><small>${label}</small><strong>${escapeHtml(value||'Não informado')}</strong></span>`).join('')}</div><h3>Dados da empresa</h3><div class="detail-summary-grid">${contactCompanySummaryMarkup(person)}</div><h3>Negócios vinculados</h3><div class="contact-related-businesses">${businesses.length?businesses.map(deal=>`<button type="button" class="ghost-button" data-related-business="${deal.id}">${escapeHtml(deal.title||'Negócio')} · ${escapeHtml(deal.pipeline_name||'')}${deal.is_primary===false?' · Pessoa vinculada':''}</button>`).join(''):'<p>Nenhum negócio vinculado.</p>'}</div>`;
  root.querySelector('[data-edit-person]').onclick=()=>void openCanonicalContactEditor(person.id);root.querySelectorAll('[data-related-business]').forEach(button=>button.onclick=()=>openDealPage(Number(button.dataset.relatedBusiness)));
 }catch(error){if(current())root.innerHTML=`<p role="alert">${escapeHtml(error.message)}</p>`;}
}

async function openCanonicalContactEditor(contactId){
 const view=state.view,context=lazyWorkspaceContext(view),conversationId=state.selectedConversation?.id,host=document.querySelector('#detail-modal-content');
 closeModals();host.innerHTML='<div class="canonical-contact-editor"><p role="status">Carregando dados do negócio…</p></div>';const root=host.firstElementChild;openModal('detail-modal');
 const current=()=>context.isCurrent()&&root.isConnected&&!document.querySelector('#detail-modal').hidden&&(view!=='inbox'||state.selectedConversation?.id===conversationId);
 try{
  const [fields,person,organizations]=await Promise.all([import('./assets/contact-record-fields.js'),context.api(`/api/contacts/${contactId}`,{fresh:true}),context.api('/api/organizations',{fresh:true})]);
  if(!current())return;if(Number(person.id)!==Number(contactId)||!Array.isArray(organizations))throw Error('O cadastro mudou. Abra os dados novamente.');
  let company=person.company_record||null,companyDirty=false,busy=false,companyTicket=0;const canEdit=canUse(state.user,'deals.edit');
  root.innerHTML=`<p class="overline">Cadastro compartilhado</p><h2>Editar dados do negócio</h2><form novalidate data-contact-editor-form><fieldset ${canEdit?'':'disabled'}><section><h3>Dados da Pessoa</h3>${fields.personFieldsMarkup(person,{includePhoto:true,includeNotes:true,disabledPhone:String(person.phone||'').startsWith('instagram:')})}</section><section><h3>Dados da empresa</h3><label>Empresa vinculada<select data-contact-company><option value="">Sem empresa</option>${organizations.map(item=>`<option value="${item.id}">${escapeHtml(item.name)}</option>`).join('')}<option value="new">Cadastrar outra empresa</option></select></label><div data-contact-company-fields ${company?'':'hidden'}>${fields.companyFieldsMarkup(company||{})}</div></section></fieldset><p role="alert" data-contact-editor-error></p><div class="modal-actions"><button type="button" class="ghost-button" data-contact-editor-cancel>Cancelar</button><button type="submit" class="primary-button" ${canEdit?'':'hidden'}>Salvar alterações</button></div></form>`;
  const form=root.querySelector('form'),choice=form.querySelector('[data-contact-company]'),companyFields=form.querySelector('[data-contact-company-fields]'),errorNode=form.querySelector('[data-contact-editor-error]'),save=form.querySelector('[type=submit]');choice.value=company?.id?String(company.id):'';
  const original=fields.readPersonFields(form,{includePhoto:true,includeNotes:true});
  form.querySelector('[data-contact-editor-cancel]').onclick=closeModals;
  form.oninput=event=>{if(event.target.closest('[data-contact-company-fields]'))companyDirty=true;};
  choice.onchange=async()=>{if(!current()||busy||!canEdit)return;const requested=choice.value,ticket=++companyTicket;companyDirty=true;choice.disabled=true;save.disabled=true;
   try{const value=requested==='new'||requested===''?null:await context.api(`/api/organizations/${Number(requested)}`,{fresh:true});if(!current()||ticket!==companyTicket)return;company=value;companyFields.innerHTML=fields.companyFieldsMarkup(value||{});companyFields.hidden=requested==='';errorNode.textContent='';}
   catch(error){if(current()&&ticket===companyTicket){errorNode.textContent=error.message;choice.value=company?.id?String(company.id):'';}}
   finally{if(current()&&ticket===companyTicket){choice.disabled=false;save.disabled=false;}}
  };
  form.onsubmit=async event=>{event.preventDefault();if(!current()||busy||!canEdit||save.disabled)return;
   const values=fields.readPersonFields(form,{includePhoto:true,includeNotes:true}),body=Object.fromEntries(Object.entries(values).filter(([key,value])=>value!==original[key]));
   if(companyDirty){body.company_record=choice.value===''?null:{...fields.readCompanyFields(form),...(company?.id?{id:company.id,expected_updated_at:company.updated_at}:{})};if(body.company_record&&!body.company_record.name){errorNode.textContent='Informe o nome da empresa.';return;}}
   for(const control of form.querySelectorAll('input,select,textarea')){if(control.closest('[data-contact-company-fields]')&&(!companyDirty||choice.value===''))continue;if(control.willValidate&&!control.checkValidity()){control.reportValidity();return;}}
   if(!Object.keys(body).length){closeModals();return;}busy=true;save.disabled=true;save.textContent='Salvando…';form.querySelector('fieldset').disabled=true;errorNode.textContent='';
   try{const updated=await context.api(`/api/contacts/${contactId}`,{method:'PATCH',body});if(!current())return;applyCanonicalContactRecord(updated);closeModals();toast('Dados atualizados','Pessoa e empresa atualizadas em todos os negócios e conversas vinculados.');if(view==='contacts')await renderContacts();else if(view==='inbox')scheduleInboxLive(0);}
   catch(error){if(current())errorNode.textContent=error.message||'Não foi possível salvar os dados.';}
   finally{busy=false;if(current()){form.querySelector('fieldset').disabled=!canEdit;save.disabled=false;save.textContent='Salvar alterações';}}
  };
  root.querySelector('input:not(:disabled)')?.focus();
 }catch(error){if(current())root.innerHTML=`<p role="alert">${escapeHtml(error.message)}</p><button type="button" class="ghost-button" data-contact-editor-retry>Tentar novamente</button>`;root.querySelector('[data-contact-editor-retry]')?.addEventListener('click',()=>void openCanonicalContactEditor(contactId));}
}
function applyCanonicalContactRecord(person){
 const changed=applyCanonicalContactToState(state,person);if(!changed.contactId)return;
 for(const id of changed.conversationIds){conversationReads.invalidatePrefix(conversationReadPrefix(id));conversationSnapshots.invalidatePrefix(conversationReadPrefix(id));}if(changed.conversationIds.length)conversationSnapshotRevision++;
 const values=Object.fromEntries(['name','display_name','whatsapp_profile_name','phone','email','social','address','job_title','profile_picture_url','company','organization_id','company_record','custom_fields','notes','updated_at','related_businesses','related_deal_ids'].filter(key=>Object.hasOwn(person,key)).map(key=>[key,person[key]]));
 for(const item of state.contacts||[])if(Number(item.id)===Number(person.id))Object.assign(item,person);
 for(const item of state.conversations||[])if(Number(item.contact_id)===Number(person.id))Object.assign(item,values);
 if(Number(state.selectedConversation?.contact_id)===Number(person.id)){Object.assign(state.selectedConversation,values);syncContactIdentity(state.selectedConversation);const name=document.querySelector('.chat-header-copy strong');if(name)name.textContent=contactDisplayName(state.selectedConversation);}
 const list=document.querySelector('#conversation-list');if(list&&state.view==='inbox')updateInboxList(list,filteredInboxRows(),state.selectedConversation?.id);
}
function contactTransferIcon(direction){return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16v4h16v-4"/><path d="${direction==='import'?'M12 3v12m-5-5 5 5 5-5':'M12 15V3m-5 5 5-5 5 5'}"/></svg>`;}
function contactTransferContext(){const scope=scopedPreference('contact-transfer'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};return {isCurrent:()=>scope===scopedPreference('contact-transfer')&&state.view==='contacts',api:(path,options={})=>{if(scope!==scopedPreference('contact-transfer'))throw new Error('A empresa ativa mudou. Reabra Contatos para continuar.');return api(path,{...options,headers:{...headers,...options.headers}});}};}
async function importContacts(){const context=contactTransferContext();try{const {openContactImport}=await import('./assets/contact-transfer.js');if(!context.isCurrent())return;await openContactImport({api:context.api,state,escapeHtml,showToast:toast,isCurrent:context.isCurrent,onComplete:()=>context.isCurrent()?renderContacts():Promise.resolve()});}catch(error){toast('Não foi possível importar',error.message,'error');}}
async function exportSelectedContacts({contacts=state.contacts,filters={}}={}){const context=contactTransferContext();try{const {openContactExport}=await import('./assets/contact-transfer.js');if(!context.isCurrent())return;await openContactExport({api:context.api,state,escapeHtml,showToast:toast,isCurrent:context.isCurrent,contacts,selectedIds:[...state.selectedContacts],filters});}catch(error){toast('Não foi possível exportar',error.message,'error');}}


async function deleteSelectedContacts() { if(!confirm(`Excluir ${state.selectedContacts.size} contato(s)?`))return; await api('/api/contacts/bulk',{method:'DELETE',body:{ids:[...state.selectedContacts]}});state.selectedContacts.clear();toast('Contatos excluídos','A seleção foi removida.');await renderContacts(); }

let companyContactTypes={scope:'',items:null,at:0,pending:null};
function contactTypesScope(){return JSON.stringify([scopedPreference('contact-types'),csrfToken,state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),Boolean(state.user?.isPlatformAdmin),Boolean(state.user?.isPlatformOwner),state.user?.permissions]);}
function resetCompanyContactTypes(){companyContactTypes={scope:'',items:null,at:0,pending:null};resetContactTypes();}
async function ensureContactTypes({fresh=false}={}){
 if(!hasActiveCompany(state.user))return contactTypes;
 const scope=contactTypesScope();if(companyContactTypes.scope!==scope){resetContactTypes();companyContactTypes={scope,items:null,at:0,pending:null};}
 const record=companyContactTypes;if(!fresh&&record.items&&Date.now()-record.at<30000)return record.items;if(record.pending)return record.pending;
 record.pending=api('/api/contact-types',{fresh:true}).then(items=>{if(companyContactTypes!==record||scope!==contactTypesScope())throw Object.assign(new Error('A empresa ou a sessão mudou.'),{staleRequest:true});setContactTypes(items);record.items=items;record.at=Date.now();return items;}).finally(()=>{if(companyContactTypes===record)record.pending=null;});return record.pending;
}
async function manageContactTypes({readOnly=false}={}){
 const context=lazyWorkspaceContext('administration'),{openContactTypes}=await import('./assets/contact-types-editor.js');if(!context.isCurrent())return;
 const permissions=Object.fromEntries(['create','edit','delete','reorder'].map(action=>[action,!readOnly&&canUse(state.user,`contact_types.${action}`)]));
 return openContactTypes({api:context.api,isCurrent:context.isCurrent,permissions,onChange:items=>{if(!context.isCurrent())return;setContactTypes(items);companyContactTypes={scope:contactTypesScope(),items,at:Date.now(),pending:null};invalidateViewData('/api/contact-types');}});
}

let taskCatalog={scope:'',items:defaultTaskTypes,at:0,pending:null};
let taskFilters={scope:'',...normalizeTaskFilters()};let taskCalendarView='week';let taskListQuery='',taskListSort='due',taskListLimit=50,taskListBatchKey='';
function saveTaskFilters(){try{localStorage.setItem(taskFilters.scope,JSON.stringify({status:taskFilters.status,period:taskFilters.period,type:taskFilters.type,custom:taskFilters.custom}));}catch{}}
function resetTaskPeriod(){taskFilters.period='all';saveTaskFilters();}
async function manageCompanyTaskTypes({readOnly=false}={}){const scope=scopedPreference('task-types'),token=navigationToken,headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};const editor=await loadTaskTypesEditor().catch(()=>{if(scope===scopedPreference('task-types')&&token===navigationToken)toast('Não foi possível abrir os tipos de tarefa','Confira a conexão e tente novamente.','error');return null;});if(!editor||scope!==scopedPreference('task-types')||token!==navigationToken)return;await editor.openTaskTypes({permissions:Object.fromEntries(['create','edit','delete','reorder'].map(action=>[action,!readOnly&&canUse(state.user,`task_types.${action}`)])),api:(path,options={})=>api(path,{...options,headers}),isCurrent:()=>scope===scopedPreference('task-types'),onChange:async items=>{taskCatalog.at=0;await ensureTaskTypes();if(!items.some(type=>type.id===taskFilters.type))taskFilters.type='all';if(state.view==='tasks')paintTasks();}});}
async function ensureTaskTypes(){const scope=scopedPreference('task-types');if(taskCatalog.scope!==scope)taskCatalog={scope,items:defaultTaskTypes,at:0,pending:null};if(Date.now()-taskCatalog.at<30000)return taskCatalog.items;if(taskCatalog.pending)return taskCatalog.pending;const record=taskCatalog;record.pending=api('/api/task-types?include_inactive=1').then(items=>{if(taskCatalog===record){record.items=items;record.at=Date.now();if(state.view==='tasks')scheduleTaskPaint();}return items;}).finally(()=>{record.pending=null;});return record.pending;}
function taskTypeOptions(selected='followup',includeInactive=false){return taskCatalog.items.filter(type=>type.is_active!==false||(includeInactive&&type.id===selected)).map(type=>`<option value="${escapeHtml(type.id)}" ${selected===type.id?'selected':''}>${escapeHtml(type.name)}</option>`).join('');}
function taskWorkspaceHeader(){return taskWorkspaceControls({filters:taskFilters,catalog:taskCatalog.items,users:state.users,owner:state.taskOwnerFilter,usersLoading:state.taskTeamLoading,usersError:state.taskTeamError,view:state.taskView,icon,escape:escapeHtml});}
function repaintTaskTeamControl(){const panel=document.querySelector('#view-tasks .task-filter-panel-owner');if(!panel)return;const focused=document.activeElement?.id==='task-owner-filter';panel.outerHTML=taskOwnerControl({users:state.users,owner:state.taskOwnerFilter,usersLoading:state.taskTeamLoading,usersError:state.taskTeamError,icon,escape:escapeHtml});const select=document.querySelector('#task-owner-filter');select.onchange=async event=>{state.taskOwnerFilter=event.target.value;await renderTasks();};if(focused)select.focus({preventScroll:true});}
function bindTaskWorkspace(){
 document.querySelectorAll('[data-task-mode]').forEach(button=>button.onclick=()=>{if(button.dataset.taskMode==='calendar'){state.taskView=taskFilters.period==='all'?taskCalendarView:['today','yesterday','tomorrow'].includes(taskFilters.period)?'day':['week','last7'].includes(taskFilters.period)?'week':'month';if(taskFilters.period!=='all'){const range=taskDeadlineRange(taskFilters.period,taskFilters.custom);state.taskCalendarDate=new Date((['last7','last15','last30'].includes(taskFilters.period)?range.end:range.start)+'T12:00:00');}taskCalendarView=state.taskView;}else{if(state.taskView!=='list')taskCalendarView=state.taskView;state.taskView='list';}void renderTasks();});
 document.querySelectorAll('[data-task-type]').forEach(button=>button.onclick=()=>{taskFilters.type=button.dataset.taskType;saveTaskFilters();paintTasks();});
 const picker=document.querySelector('.task-type-picker');if(picker){picker.addEventListener('keydown',event=>{if(event.key==='Escape'){picker.open=false;picker.querySelector('summary').focus();}});picker.addEventListener('focusout',event=>{if(!picker.contains(event.relatedTarget))picker.open=false;});}
 document.querySelector('#manage-task-types').onclick=()=>void manageCompanyTaskTypes();
 document.querySelector('#task-status-filter').onchange=event=>{taskFilters.status=event.target.value;saveTaskFilters();paintTasks();};
 document.querySelector('#task-period-filter').onchange=event=>{taskFilters.period=event.target.value;const range=taskDeadlineRange(taskFilters.period,taskFilters.custom);if(taskFilters.period!=='all'&&range.start){state.taskCalendarDate=new Date((['last7','last15','last30'].includes(taskFilters.period)?range.end:range.start)+'T12:00:00');if(state.taskView!=='list'){state.taskView=['today','yesterday','tomorrow'].includes(taskFilters.period)?'day':['week','last7'].includes(taskFilters.period)?'week':'month';taskCalendarView=state.taskView;}}saveTaskFilters();void renderTasks();};
 document.querySelector('#apply-task-period')?.addEventListener('click',()=>{const start=document.querySelector('#task-start').value,end=document.querySelector('#task-end').value;if(!start||!end||start>end)return toast('Período inválido','Escolha as duas datas em ordem.','error');taskFilters.custom={start,end};state.taskCalendarDate=new Date(start+'T12:00:00');saveTaskFilters();void renderTasks();});
}

let taskLinkCleanup=null;
async function refreshTaskSurfaces(){if(state.view==='pipeline')await renderPipeline();else if(state.view==='inbox')await renderInbox(state.selectedConversation?.id);else if(state.view==='overview')await renderOverview();else if(state.view==='deal')await dealWorkspaceController?.refreshTasks?.();else await renderTasks();}
async function openContextTasks({deal=null,conversation=null}={}){
 const scope=scopedPreference('related-tasks'),host=document.querySelector('#detail-modal-content'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};
 closeModals();host.innerHTML='<h2>Tarefas</h2><p>Carregando atividades…</p>';openModal('detail-modal');
 await openRelatedTaskPanel({host,title:deal?.title||contactDisplayName(conversation),query:deal?{deal_id:deal.id}:{conversation_id:conversation.id},api:(path,options={})=>api(path,{...options,headers}),types:taskCatalog.items,loadTypes:ensureTaskTypes,isCurrent:()=>scope===scopedPreference('related-tasks')&&csrfToken===headers['X-CSRF-Token']&&!document.querySelector('#detail-modal').hidden,onNew:()=>{closeModals();void openTaskModal(conversation,null,deal);},onEdit:task=>{closeModals();void openTaskModal(null,task);},onMutation:refreshTaskSurfaces});
}
async function openTaskModal(conversation = null, task = null, deal = null, slot = null) {
  const openingScope=scopedPreference('task-open'),openingSession=csrfToken,opening=(state.taskModalOpening||0)+1;state.taskModalOpening=opening;
  if(task?.source==='google')return openCalendarEventEditor(task);
  const [,users]=await Promise.all([ensureTaskTypes(),api('/api/users?scope=team')]);
  if(opening!==state.taskModalOpening||openingScope!==scopedPreference('task-open')||openingSession!==csrfToken)return;
  state.users=users.filter(user=>user.is_active);
  const form = document.querySelector('#task-form'); form.reset();form._saveAttempt=null;document.querySelector('#task-submit').disabled=false;form.elements.type.innerHTML=taskTypeOptions(task?.type||'followup',Boolean(task));
  form.elements.task_id.value = task?.id || '';
  form.elements.contact_id.value = task?.contact_id || deal?.contact_id || conversation?.contact_id || '';
  form.elements.conversation_id.value = task?.conversation_id || conversation?.id || '';
  form.elements.deal_id.value = task?.deal_id || deal?.id || '';
  const nextHour = new Date(Date.now() + 3_600_000); nextHour.setMinutes(0, 0, 0);
  const localDate=value=>{const date=new Date(value);return new Date(date.getTime()-date.getTimezoneOffset()*60_000).toISOString().slice(0,16)};
  const scheduledAt = localDate(task?.due_at || slot || nextHour);
  form.elements.due_date.value = scheduledAt.slice(0,10);
  form.elements.due_time.value = scheduledAt.slice(11,16);
  document.querySelector('#task-assignee').innerHTML = state.users.map(user => `<option value="${user.id}" ${user.id === state.user.id ? 'selected' : ''}>${escapeHtml(user.name)}</option>`).join('');
  if(task){form.elements.title.value=task.title||'';form.elements.description.value=task.description||'';form.elements.assigned_to.value=task.assigned_to||state.user.id;form.elements.priority.value=task.priority||'normal';form.elements.type.value=task.type||'followup';}
  taskLinkCleanup?.();const scope=scopedPreference('task-links'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};taskLinkCleanup=bindTaskLinks({host:document.querySelector('#task-link-fields'),form,contactName:task?.contact_name||deal?.contact_name||(conversation?contactDisplayName(conversation):''),dealTitle:task?.deal_title||deal?.title||'',api:(path,options={})=>api(path,{...options,headers}),isCurrent:()=>scope===scopedPreference('task-links')&&!document.querySelector('#task-modal').hidden});
  const updateTypePreview=()=>{document.querySelector('#task-type-preview').innerHTML=taskIcon(taskDefinition({type:form.elements.type.value},taskCatalog.items).icon,taskDefinition({type:form.elements.type.value},taskCatalog.items).color);};form.elements.type.onchange=updateTypePreview;updateTypePreview();
  document.querySelector('#task-modal-title').textContent=task?'Editar tarefa':'Nova tarefa'; document.querySelector('#task-submit').textContent=task?'Salvar alterações':'Criar tarefa'; document.querySelector('#delete-task').hidden=!task;
  openModal('task-modal');
}

const taskWindows = new Map();
const taskLoads = new Map();
const recentViews = new Map();
let taskLoadVersion=0;
let taskRenderVersion=0;
let taskPaintFrame=null;
function scheduleTaskPaint(){if(taskPaintFrame!==null)return;taskPaintFrame=requestAnimationFrame(()=>{taskPaintFrame=null;if(state.view==='tasks')paintTasks();});}
function invalidateViewData(path=''){
 requestPool.intentReads?.clear();
 const views=mutationAffectedViews(path);
 if(views===null||views.includes('qualification')||views.includes('overview')){reportsSync.changed();if(path)reportChanges.publish();}
 const conversationWrite=path.match(/^\/api\/conversations\/(\d+)\/(?:messages|attachments|audio|list-actions)$/);
 if(conversationWrite){
  conversationReads.invalidatePrefix(conversationReadPrefix(conversationWrite[1]));
  conversationSnapshots.invalidatePrefix(conversationReadPrefix(conversationWrite[1]));conversationSnapshotRevision++;
  requestPool.clearCache(key=>{try{return /^\/api\/(?:inbox|conversations|dashboard|notifications|insights|revenue)(?:\/|\?|$)/.test(JSON.parse(key)[0]);}catch{return true;}});
  recentViews.delete('overview');recentViews.delete('qualification');
  return;
 }
 if(views){
  if(!views.length)return;
  requestPool.clearCache(key=>{try{return /^\/api\/(?:inbox|conversations|dashboard|notifications|insights|revenue)(?:\/|\?|$)/.test(JSON.parse(key)[0]);}catch{return true;}});
  for(const view of views)recentViews.delete(view);
  if(views.includes('inbox')){conversationReads.clear();conversationSnapshots.clear();conversationSnapshotRevision++;}
  return;
 }
 requestPool.clearCache();conversationReads.clear();conversationSnapshots.clear();conversationSnapshotRevision++;viewLoads.clear();taskWindows.clear();taskLoads.clear();recentViews.clear();taskLoadVersion++;taskRenderVersion++;if(taskPaintFrame!==null)cancelAnimationFrame(taskPaintFrame);taskPaintFrame=null;
}
function refreshOrganizationData(){
 if(!state.user)return;
 organizationRefreshPending=true;
 invalidateViewData();state.inboxListVersion='';state.conversationsLoadedAt=0;pipelineOrderVersion='';pipelineLiveRevision++;
 if(document.hidden||navigator.onLine===false)return;
 organizationRefreshPending=false;
 if(state.view==='inbox')scheduleInboxLive(0);
 else if(state.view==='pipeline')schedulePipelineLive(0);
 else if(state.view==='contacts')refreshVisibleContactPage?.();
 else if(state.view==='deal')void dealWorkspaceController?.refreshExternal?.();
 else if(state.view==='automations'&&state.automationTab==='relationships'){
  if(document.querySelector?.('.modal-backdrop:not([hidden])'))organizationRefreshPending=true;
  else void renderRelationships().catch(()=>{});
 }
 else if(state.view==='overview')reportsSync.schedule(0);
}
function calendarCompanyKey(){return `${state.user?.companyId||state.user?.company_id||''}:${state.user?.id||''}:${JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),Boolean(state.user?.isPlatformAdmin),Boolean(state.user?.isPlatformOwner),state.user?.permissions])}:${state.taskOwnerFilter||''}:${state.taskView==='list'?'tasks':'calendar'}`;}
function scopedPreference(key){return `atenva:${key}:${state.user?.companyId||state.user?.company_id||state.activeCompany?.id||''}:${state.user?.id||''}`;}
function setPageHeading(view,label=titles[view]){
 if(state.managementWorkspace&&view==='platform-administration')label='Administração';
 if(state.user?.companySlug==='padock-camiseteria'&&view==='pipeline')label='CRM';
 if(state.user?.companySlug==='padock-camiseteria'&&view==='inbox')label='WhatsApp';
  const symbols={'content-approval':'file',forms:'file',overview:'home',inbox:'whatsapp',email:'send',pipeline:'flag',qualification:'trend',contacts:'users',automations:'sparkles',tasks:'calendar',agent:'sparkles',knowledge:'file','meta-ads':'chart',meta:'link',administration:'settings','platform-administration':'settings',support:'info'};
  document.querySelector('#page-title').innerHTML=`<span class="page-title-icon" aria-hidden="true">${document.querySelector(`.nav-item[data-view="${view}"] i`)?.innerHTML||icon(symbols[view]||'home')}</span><span>${escapeHtml(label)}</span>`;
}
async function loadTaskWindow(range,key,onLocal=()=>{},onTeam=()=>{}){
  const query=new URLSearchParams({start:range.start,end:range.end});const listOnly=state.taskView==='list';if(listOnly){query.set('internal_only','1');query.set('include_undated','1');query.set('all_dates','1');}if(state.taskOwnerFilter)query.set('assigned_to',state.taskOwnerFilter);
  let team=null,teamError='';const knownUsers=state.users||[];
  const usersRead=api('/api/users?scope=team').then(users=>{team=users;onTeam({users});return users;}).catch(error=>{teamError=error.message;team=knownUsers;onTeam({users:knownUsers,error:teamError});return knownUsers;});
  const local=api('/api/tasks?'+query);
  const remote=listOnly?Promise.resolve({status:state.googleCalendar||{connected:null,connection_unknown:true},events:[]}):api('/api/integrations/google/view?start='+range.start+'&end='+range.end,{timeoutMs:15000,suppressSessionExpiry:true}).catch(error=>({status:{connected:null,connection_unknown:true,sync_error:error.message},events:[],calendars:[],colors:{}}));
  const tasks=await local;onLocal({tasks,users:team,team_pending:team===null,team_error:teamError});
  const view=await remote,users=await usersRead;
  const google=view.status,events=view.events||[],editor=view.calendars?.length?{calendars:view.calendars,colors:view.colors}:null;
  const byId=new Map(events.map(event=>[String(event.google_calendar_id)+':'+event.google_event_id,event]));const seen=new Set();
  const merged=tasks.map(task=>{if(!task.google_event_id)return task;const id=String(task.google_calendar_id||'primary')+':'+task.google_event_id;seen.add(id);return byId.has(id)?{...task,...byId.get(id),id:task.id,source:task.source,status:task.status,type:task.type||byId.get(id).type}:task;});
  merged.push(...events.filter(event=>!seen.has(String(event.google_calendar_id)+':'+event.google_event_id)));
  return {range,tasks:merged,users,team_pending:false,team_error:teamError,google,editor,at:Date.now(),key};
}
async function renderTasks({force=false}={}){
  if (state.managementWorkspace && !hasActiveCompany(state.user)) {
    const root = document.querySelector('#view-tasks');
    root.innerHTML = '<div class="panel"><div class="panel-header"><div><h3>Selecione uma organização</h3><p>Escolha a empresa cujas tarefas você quer acompanhar.</p></div><button class="primary-button" type="button">Escolher organização</button></div></div>';
    root.querySelector('button').onclick = event => {
      event.stopPropagation();
      const menu = document.querySelector('#mobile-menu');
      if (menu.getClientRects().length && menu.getAttribute('aria-expanded') !== 'true') menu.click();
      document.querySelector('#profile-menu-button').click();
    };
    return;
  }
  const filterScope=scopedPreference('task-workspace');if(taskFilters.scope!==filterScope){let saved={};try{saved=JSON.parse(localStorage.getItem(filterScope)||'{}');}catch{}taskFilters={scope:filterScope,...normalizeTaskFilters(saved)};taskListQuery='';taskListSort='due';}
  void ensureTaskTypes().catch(error=>toast('Não foi possível carregar os tipos',error.message,'error'));
  const teamScope=scopedPreference('task-team')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),Boolean(state.user?.isPlatformAdmin),Boolean(state.user?.isPlatformOwner),state.user?.permissions]);if(state.taskTeamScope!==teamScope){state.taskTeamScope=teamScope;state.users=[];state.taskTeamLoading=true;state.taskTeamError='';}state.taskLoadError='';
  const renderVersion=++taskRenderVersion,navigation=typeof navigationToken==='number'?navigationToken:0;const currentNavigation=()=>typeof navigationToken!=='number'||navigation===navigationToken;
  const requested=state.taskView==='list'?taskDeadlineRange(taskFilters.period,taskFilters.custom):calendarRange(state.taskCalendarDate,state.taskView);
  state.taskRange=requested;
  const key=calendarCompanyKey();let entry=taskWindows.get(key);
  const covered=entry&&entry.range.start<=requested.start&&entry.range.end>=requested.end;
  const useData=data=>{state.tasks=data.tasks.filter(task=>{if(state.taskView==='list')return true;if(!task.due_at)return false;const b=eventBounds(task);return b.start<new Date(`${requested.end}T23:59:59.999`)&&b.end>new Date(`${requested.start}T00:00:00`);});state.users=data.users||[];state.taskTeamLoading=Boolean(data.team_pending);state.taskTeamError=data.team_error||'';state.googleCalendar=data.google;state.calendarEditor=data.editor||state.calendarEditor;};
  if(covered)useData(entry);else state.tasks=[];
  state.tasksLoading=!covered||force||entry.pending||Date.now()-entry.at>60000;
  paintTasks();
  if(!state.tasksLoading)return;
  const window=state.taskView==='list'?{start:'0001-01-01',end:'9999-12-31'}:calendarRange(state.taskCalendarDate,'month');
  if(force){taskLoadVersion++;taskLoads.clear();}
  const loadKey=`${key}:${window.start}:${window.end}`;const version=taskLoadVersion;
  let promise=taskLoads.get(loadKey);
  if(!promise){promise=loadTaskWindow(window,key,local=>{
    if(version!==taskLoadVersion||key!==calendarCompanyKey())return;
    // Keep local appointments usable while the Google request is still pending.
    taskWindows.set(key,{...local,users:local.users||state.users,range:window,key,at:0,pending:true,google:state.googleCalendar,editor:state.calendarEditor});
    if(!currentNavigation()||state.view!=='tasks')return;
    const current=state.taskView==='list'?state.taskRange:calendarRange(state.taskCalendarDate,state.taskView);
    if(current.start<window.start||current.end>window.end)return;
    state.tasks=local.tasks.filter(task=>state.taskView==='list'||Boolean(task.due_at)&&eventsOnDayRange(task,current));if(local.users)state.users=local.users;state.taskTeamLoading=local.team_pending;state.taskTeamError=local.team_error||'';scheduleTaskPaint();
  },team=>{
    if(version!==taskLoadVersion||key!==calendarCompanyKey())return;
    const cached=taskWindows.get(key);if(cached)taskWindows.set(key,{...cached,users:team.users,team_pending:false,team_error:team.error||''});
    state.users=team.users;state.taskTeamLoading=false;state.taskTeamError=team.error||'';if(currentNavigation()&&state.view==='tasks'){if(typeof repaintTaskTeamControl==='function')repaintTaskTeamControl();else scheduleTaskPaint();}
  });taskLoads.set(loadKey,promise);promise.finally(()=>{if(taskLoads.get(loadKey)===promise)taskLoads.delete(loadKey);}).catch(()=>{});}
  try{entry=await promise;if(version!==taskLoadVersion||key!==calendarCompanyKey())return;taskWindows.set(key,entry);if(!currentNavigation()||state.view!=='tasks'||renderVersion!==taskRenderVersion)return;
    const current=state.taskView==='list'?state.taskRange:calendarRange(state.taskCalendarDate,state.taskView);
    if(current.start<entry.range.start||current.end>entry.range.end)return;
    // A newer day/week selection can reuse the same in-flight month request.
    state.taskRange=current;state.tasks=entry.tasks.filter(task=>state.taskView==='list'||Boolean(task.due_at)&&eventsOnDayRange(task,current));state.users=entry.users;state.taskTeamLoading=false;state.taskTeamError=entry.team_error||'';state.googleCalendar=entry.google;state.calendarEditor=entry.editor||state.calendarEditor;state.tasksLoading=false;scheduleTaskPaint();
  }catch(error){if(!currentNavigation()||key!==calendarCompanyKey()||version!==taskLoadVersion)return;state.tasksLoading=false;state.taskLoadError=error.message;if(state.view==='tasks')paintTasks();}
}
function eventsOnDayRange(task,range){const b=eventBounds(task);return b.start<new Date(`${range.end}T23:59:59.999`)&&b.end>new Date(`${range.start}T00:00:00`);}
function localInputDate(value){const date=new Date(value);return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);}
async function openCalendarEventEditor(task=null,slot=null){
  const company=calendarCompanyKey();const host=document.querySelector('#detail-modal-content');
  host.innerHTML='<h2>Compromisso</h2><p role="status">Carregando suas agendas…</p>';openModal('detail-modal');
  let config=state.calendarEditor;
  try{if(!config)config=await api('/api/integrations/google/editor',{timeoutMs:20000,suppressSessionExpiry:true});}catch(error){host.innerHTML=`<h2>Agenda indisponível</h2><p>${escapeHtml(error.message)}</p>`;return;}
  if(company!==calendarCompanyKey()||document.querySelector('#detail-modal').hidden)return;
  state.calendarEditor=config;
  const calendars=task?config.calendars:config.calendars.filter(c=>['owner','writer'].includes(c.access_role));
  const selected=task?config.calendars.find(c=>c.id===task.google_calendar_id):calendars.find(c=>c.primary)||calendars[0];
  const readonly=task?(!selected||!['owner','writer'].includes(selected.access_role)):!selected;
  const start=task?eventBounds(task).start:new Date(slot||Date.now()+3600000);if(!task){start.setMinutes(slot?start.getMinutes():0,0,0);}
  const end=task?eventBounds(task).end:new Date(start.getTime()+3600000);
  const colors=Object.entries(config.colors||{});const allDay=Boolean(task?.all_day);
  const endDay=new Date(end);if(allDay)endDay.setDate(endDay.getDate()-1);
  host.innerHTML=`<div class="modal-icon">${icon('calendar')}</div><p class="overline">Google Agenda</p><h2>${task?'Editar compromisso':'Novo compromisso'}</h2>${readonly?'<p class="calendar-editor-notice">Esta agenda permite somente leitura.</p>':''}${task?.recurring?'<p class="calendar-editor-notice">A alteração será aplicada somente a esta ocorrência.</p>':''}<form id="calendar-event-form" class="config-form"><fieldset class="calendar-event-fields" ${readonly?'disabled':''}><label class="full">Título<input name="title" maxlength="300" required value="${escapeHtml(task?.title||'')}"></label><label class="full">Agenda<select name="calendar_id" ${task?'disabled':''}>${calendars.map(c=>`<option value="${escapeHtml(c.id)}" ${selected?.id===c.id?'selected':''}>${escapeHtml(c.name)}${!['owner','writer'].includes(c.access_role)?' (somente leitura)':''}</option>`).join('')}</select></label><label class="calendar-allday-toggle"><input name="all_day" type="checkbox" ${allDay?'checked':''}> Dia inteiro</label><div class="field-pair full"><label>Início<input name="start" type="${allDay?'date':'datetime-local'}" required value="${allDay?dateKey(start):localInputDate(start)}"></label><label>Fim${allDay?' (inclusive)':''}<input name="end" type="${allDay?'date':'datetime-local'}" required value="${allDay?dateKey(endDay):localInputDate(end)}"></label></div><label class="full">Local<input name="location" maxlength="1000" value="${escapeHtml(task?.location||'')}"></label><label class="full">Descrição<textarea name="description" rows="3">${escapeHtml(task?.description||'')}</textarea></label><fieldset class="calendar-color-picker full"><legend>Cor do compromisso</legend><label><input type="radio" name="color_id" value="" ${!task?.color_id?'checked':''}><i style="background:${/^#[0-9a-f]{6}$/i.test(selected?.color||'')?selected.color:'#4285f4'}"></i><span>Cor da agenda</span></label>${colors.map(([id,color])=>`<label title="Cor ${escapeHtml(id)}"><input type="radio" name="color_id" value="${escapeHtml(id)}" ${String(task?.color_id)===id?'checked':''}><i style="background:${/^#[0-9a-f]{6}$/i.test(color.background||'')?color.background:'#4285f4'}"></i><span>Cor ${escapeHtml(id)}</span></label>`).join('')}</fieldset></fieldset><p id="calendar-event-error" role="alert" hidden></p><div class="modal-actions"><button class="ghost-button" type="button" id="cancel-calendar-event">Cancelar</button>${readonly?'':'<button class="primary-button" type="submit">Salvar no Google Agenda</button>'}</div></form>`;
  const form=host.querySelector('form');host.querySelector('#cancel-calendar-event').onclick=closeModals;
  form.elements.all_day.onchange=()=>{const checked=form.elements.all_day.checked;for(const name of ['start','end']){const input=form.elements[name],value=input.value;input.type=checked?'date':'datetime-local';input.value=checked?value.slice(0,10):`${value}T${name==='start'?'09:00':'10:00'}`;}};
  form.onsubmit=async event=>{event.preventDefault();const button=form.querySelector('[type=submit]');const data=Object.fromEntries(new FormData(form));data.calendar_id=task?.google_calendar_id||data.calendar_id;data.all_day=form.elements.all_day.checked;if(data.all_day){const until=new Date(`${data.end}T12:00:00`);until.setDate(until.getDate()+1);data.end=dateKey(until);}else{data.start=new Date(data.start).toISOString();data.end=new Date(data.end).toISOString();}if(task)data.event_id=task.google_event_id;button.disabled=true;
    try{const previous=taskWindows.get(company);const saved=await api('/api/integrations/google/events',{method:task?'PATCH':'POST',body:data,timeoutMs:30000});if(company!==calendarCompanyKey())return;if(previous){const items=previous.tasks.filter(item=>!(item.google_event_id===saved.google_event_id&&item.google_calendar_id===saved.google_calendar_id));items.push({...task,...saved,id:task?.id||saved.id});taskWindows.set(company,{...previous,tasks:items,at:0});}closeModals();toast('Agenda atualizada','O compromisso foi salvo no Google Agenda.');await renderTasks({force:true});}catch(error){const notice=form.querySelector('#calendar-event-error');notice.textContent=error.message;notice.hidden=false;button.disabled=false;}
  };
}

function paintTasks() {
  const taskHost=document.querySelector('#view-tasks');
  const focused=taskHost.contains(document.activeElement)?document.activeElement:null,focusState=focused?.id?{id:focused.id,start:focused.selectionStart,end:focused.selectionEnd}:null;
  const unsavedDates=Object.fromEntries(['task-start','task-end'].flatMap(id=>{const input=taskHost.querySelector('#'+id);return input?[[id,input.value]]:[];}));
  const paintKey=JSON.stringify([calendarCompanyKey(),state.taskView,state.taskRange?.start,state.taskRange?.end]);
  const scrollTop=taskHost.dataset.calendarPaintKey===paintKey?taskHost.querySelector('.time-calendar-scroll')?.scrollTop:null;
  const tableScroll=taskHost.dataset.calendarPaintKey===paintKey?taskHost.querySelector('.task-table-scroll'):null,tablePosition=tableScroll?{top:tableScroll.scrollTop,left:tableScroll.scrollLeft}:null;
  taskHost.dataset.calendarPaintKey=paintKey;

  const listView=state.taskView==='list',query=listView?taskListQuery.trim().toLocaleLowerCase('pt-BR'):'',now=new Date();
  const filteredTasks=state.tasks.filter(task=>
    (!listView||task.source!=='google')&&
    (taskFilters.type==='all'||(task.source==='google'?'meeting':task.type)===taskFilters.type)&&
    taskMatchesPeriod(task,taskFilters.period,taskFilters.custom,now)&&
    (!query||[task.title,task.description,task.contact_name,task.deal_title,task.assigned_name].some(value=>String(value||'').toLocaleLowerCase('pt-BR').includes(query)))
  ).map(task=>({...task,task_type_definition:taskDefinition(task,taskCatalog.items)}));
  const visibleTasks=filteredTasks.filter(task=>taskMatchesStatus(task,taskFilters.status));
  const internalTaskIds=new Set(state.tasks.filter(task=>task.source!=='google').map(task=>String(task.id)));state.selectedTasks=new Set([...state.selectedTasks].filter(id=>internalTaskIds.has(String(id))));
  const pending = filteredTasks.filter(task => task.status === 'pending'&&calendarEntryKind(task)!=='holiday');
  const completed=filteredTasks.filter(task=>task.status==='completed');
  const tableTasks=visibleTasks,batchKey=JSON.stringify([taskFilters.scope,taskFilters.type,taskFilters.status,taskFilters.period,taskFilters.custom,taskListQuery,taskListSort,state.taskOwnerFilter]);if(batchKey!==taskListBatchKey){taskListBatchKey=batchKey;taskListLimit=50;}
  const listMarkup=state.taskView!=='list'?'':`<section class="panel task-list-panel"><header class="task-list-heading"><div><h2>Tarefas</h2><span>${tableTasks.length} ${taskFilters.status==='completed'?(tableTasks.length===1?'tarefa concluída':'tarefas concluídas'):(tableTasks.length===1?'tarefa pendente':'tarefas pendentes')}</span></div><label class="task-list-search">${icon('search')}<input id="task-list-search" type="search" value="${escapeHtml(taskListQuery)}" placeholder="Buscar assunto, contato ou negócio" aria-label="Buscar tarefas"></label><label class="task-list-sort">Ordenar por<select id="task-list-sort"><option value="due" ${taskListSort==='due'?'selected':''}>Prazo</option><option value="priority" ${taskListSort==='priority'?'selected':''}>Prioridade</option><option value="title" ${taskListSort==='title'?'selected':''}>Assunto</option></select></label></header>${taskTable(tableTasks,{types:taskCatalog.items,selected:state.selectedTasks,master:true,sort:taskListSort,limit:taskListLimit})}</section>`;
  const calendarMarkup=state.taskView==='list'?'':renderCalendar(tableTasks,state.taskCalendarDate,state.taskView);
  document.querySelector('#view-tasks').innerHTML = `${taskWorkspaceHeader()}${state.taskLoadError?`<p class="calendar-sync-warning" role="alert">Não foi possível atualizar as tarefas: ${escapeHtml(state.taskLoadError)}. Use Atualizar para tentar novamente.</p>`:''}<div class="calendar-load-status" role="status">${state.tasksLoading?'Atualizando agenda…':''}</div><div class="task-summary"><span><b>${pending.length}</b> pendentes</span><span><b>${completed.length}</b> concluídas</span></div>${state.googleCalendar?.sync_error?`<p class="calendar-sync-warning" role="status">Não foi possível atualizar o Google Agenda: ${escapeHtml(state.googleCalendar.sync_error)}</p>`:''}<div class="task-bulk-toolbar" id="task-bulk-toolbar" ${state.selectedTasks.size?'':'hidden'}><strong id="task-selection-count">${state.selectedTasks.size} selecionada${state.selectedTasks.size===1?'':'s'}</strong><div><button data-task-bulk="complete">${icon('check')} Concluir</button><button data-task-bulk="edit">${icon('sliders')} Responsável/data</button><button data-task-bulk="reschedule">${icon('calendar')} Reagendar</button><button data-task-bulk="move">${icon('arrow')} Mover</button><button class="danger" data-task-bulk="delete">${icon('trash')} Excluir</button><button class="quiet" data-task-bulk="clear">Limpar seleção</button></div></div>${state.taskView==='list'?listMarkup:calendarMarkup}<div class="task-drop-actions" aria-label="Ações rápidas para tarefa"><div class="delete" data-task-drop="delete">${icon('trash')}<strong>Excluir</strong><small>Apagar tarefa</small></div><div data-task-drop="tomorrow">${icon('calendar')}<strong>Amanhã</strong><small>Manter horário</small></div><div data-task-drop="two-days">${icon('clock')}<strong>Em dois dias</strong><small>Manter horário</small></div><div data-task-drop="next-monday">${icon('calendar')}<strong>Próxima segunda</strong><small>Reagendar</small></div><div data-task-drop="next-month">${icon('calendar')}<strong>Próximo mês</strong><small>Mesmo dia</small></div><div class="done" data-task-drop="done">${icon('check')}<strong>Feito</strong><small>Marcar concluída</small></div></div>`;

  document.querySelector('#refresh-calendar').addEventListener('click',()=>renderTasks({force:true}));
  document.querySelector('#new-task').addEventListener('click', () => openTaskModal());
  bindTaskWorkspace();
  document.querySelector('#task-list-search')?.addEventListener('input',event=>{const position=event.target.selectionStart;taskListQuery=event.target.value;paintTasks();const field=document.querySelector('#task-list-search');field.focus({preventScroll:true});field.setSelectionRange(position,position);});
  document.querySelector('#task-list-sort')?.addEventListener('change',event=>{taskListSort=event.target.value;paintTasks();});
  document.querySelector('#task-load-more')?.addEventListener('click',()=>{const scroll=document.querySelector('#view-tasks .task-table-scroll'),top=scroll?.scrollTop||0;taskListLimit+=50;paintTasks();const next=document.querySelector('#view-tasks .task-table-scroll');if(next)next.scrollTop=top;document.querySelector('#task-load-more')?.focus({preventScroll:true});});

  document.querySelector('#task-owner-filter').addEventListener('change', async event => { state.taskOwnerFilter = event.target.value; await renderTasks(); });
  document.querySelectorAll('[data-task-view]').forEach(button => button.addEventListener('click',()=>{state.taskView=button.dataset.taskView;taskCalendarView=state.taskView;renderTasks();}));
  document.querySelectorAll('[data-select-task]').forEach(input=>input.addEventListener('click',event=>event.stopPropagation()));
  const updateTaskMaster=()=>{const all=[...document.querySelectorAll('[data-select-task]')].filter(input=>!input.closest('details:not([open])')&&input.getClientRects().length),master=document.querySelector('#select-visible-tasks');if(master){master.disabled=!all.length;master.checked=all.length>0&&all.every(input=>input.checked);master.indeterminate=all.some(input=>input.checked)&&!master.checked;}};
  document.querySelectorAll('[data-select-task]').forEach(input=>input.addEventListener('change',()=>{const id=String(input.dataset.selectTask);if(input.checked)state.selectedTasks.add(id);else state.selectedTasks.delete(id);input.closest('.calendar-task,.task-list-row')?.classList.toggle('selected',input.checked);updateTaskMaster();renderTaskBulkToolbar();}));
  document.querySelector('#select-visible-tasks')?.addEventListener('change',event=>{document.querySelectorAll('[data-select-task]').forEach(input=>{if(input.closest('details:not([open])')||!input.getClientRects().length)return;input.checked=event.currentTarget.checked;const id=String(input.dataset.selectTask);if(input.checked)state.selectedTasks.add(id);else state.selectedTasks.delete(id);input.closest('.calendar-task,.task-list-row')?.classList.toggle('selected',input.checked);});updateTaskMaster();renderTaskBulkToolbar();});
  updateTaskMaster();renderTaskBulkToolbar();
  document.querySelectorAll('[data-task-bulk]').forEach(button=>button.addEventListener('click',()=>handleTaskBulkAction(button.dataset.taskBulk)));
  document.querySelectorAll('[data-edit-task]').forEach(card=>card.addEventListener('click',event=>{if(event.target.closest('[data-task-field]'))return;if(!taskDragClickSuppressed)openTaskModal(null,state.tasks.find(item=>String(item.id)===String(card.dataset.editTask)));}));
  document.querySelectorAll('[data-task-edit-button]').forEach(button=>button.addEventListener('click',event=>{event.stopPropagation();openTaskModal(null,state.tasks.find(item=>String(item.id)===String(button.dataset.taskEditButton)));}));
  document.querySelectorAll('[data-task-delete-button]').forEach(button=>button.addEventListener('click',async event=>{event.stopPropagation();const task=state.tasks.find(item=>String(item.id)===String(button.dataset.taskDeleteButton));if(!task||!confirm(`Excluir a tarefa “${task.title}”?`))return;try{await api(`/api/tasks/${task.id}`,{method:'DELETE'});state.selectedTasks.delete(String(task.id));toast('Tarefa excluída','A tarefa foi removida com sucesso.');await renderTasks();}catch(error){toast('Não foi possível excluir',error.message,'error');}}));
  document.querySelectorAll('[data-task-complete-button]').forEach(button=>button.addEventListener('click',async event=>{event.stopPropagation();const task=state.tasks.find(item=>String(item.id)===String(button.dataset.taskCompleteButton));if(task){button.disabled=true;try{await completeTask(task.id,task.status!=='completed');}catch(error){toast('Não foi possível atualizar',error.message,'error');if(button.isConnected)button.disabled=false;}}}));
  document.querySelector('#calendar-prev')?.addEventListener('click',()=>{state.taskCalendarDate=moveCalendar(state.taskCalendarDate,state.taskView,-1);resetTaskPeriod();renderTasks();});
  document.querySelector('#calendar-next')?.addEventListener('click',()=>{state.taskCalendarDate=moveCalendar(state.taskCalendarDate,state.taskView,1);resetTaskPeriod();renderTasks();});
  document.querySelector('#calendar-today')?.addEventListener('click',()=>{state.taskCalendarDate=new Date();resetTaskPeriod();renderTasks();});
  taskHost.onclick=event=>{
    const button=event.target.closest('[data-calendar-day],[data-calendar-slot],[data-calendar-task]');if(!button||!taskHost.contains(button))return;
    if(button.dataset.calendarDay){state.taskCalendarDate=new Date(`${button.dataset.calendarDay}T12:00:00`);state.taskView='day';renderTasks();return;}
    if(button.dataset.calendarSlot){const start=new Date(button.dataset.calendarSlot);if(state.googleCalendar?.connected)openCalendarEventEditor(null,start);else openTaskModal(null,null,null,start);return;}
    if(taskDragClickSuppressed)return;const task=state.tasks.find(item=>String(item.id)===String(button.dataset.calendarTask));if(!task)return;if(task.source==='google')return openCalendarEventEditor(task);return openTaskModal(null,task);
  };
  const timeScroll=taskHost.querySelector('.time-calendar-scroll');if(timeScroll)timeScroll.scrollTop=scrollTop??8*64;
  bindTaskDragAndDrop();
  const table=taskHost.querySelector('.task-table-scroll');if(table&&tablePosition){table.scrollTop=tablePosition.top;table.scrollLeft=tablePosition.left;}
  for(const [id,value] of Object.entries(unsavedDates)){const input=taskHost.querySelector('#'+id);if(input)input.value=value;}
  if(focusState){const next=taskHost.querySelector('#'+focusState.id);if(next){next.focus({preventScroll:true});if(typeof focusState.start==='number'&&typeof next.setSelectionRange==='function')try{next.setSelectionRange(focusState.start,focusState.end);}catch{}}}
  bindTaskCellEditors({host:taskHost,tasks:state.tasks,types:taskCatalog.items,users:state.users,api,headers:{...companyRequestHeaders(),'X-CSRF-Token':csrfToken},scopeKey:()=>scopedPreference('task-cell'),onSave:async result=>{toast('Campo atualizado',result.calendar_sync_warning||'A alteração foi salva.');await renderTasks();}});
}

function selectedTaskItems() {
  return state.tasks.filter(task=>task.source!=='google'&&state.selectedTasks.has(String(task.id)));
}

function renderTaskBulkToolbar() {
  const toolbar=document.querySelector('#task-bulk-toolbar');const count=document.querySelector('#task-selection-count');
  if(!toolbar||!count)return;
  const total=selectedTaskItems().length,shown=new Set([...document.querySelectorAll('[data-select-task]')].map(input=>String(input.dataset.selectTask))),outside=selectedTaskItems().filter(task=>!shown.has(String(task.id))).length;toolbar.hidden=!total;count.textContent=`${total} selecionada${total===1?'':'s'}${outside?` · ${outside} fora das linhas exibidas`:''}`;
}

async function submitTaskBulk(action, payload={}) {
  const ids=selectedTaskItems().map(task=>task.id);if(!ids.length){toast('Selecione tarefas','Marque ao menos uma tarefa para continuar.','error');return;}
  try{
    const method=action==='delete'?'DELETE':'PATCH';const body=action==='delete'?{ids}:{ids,action,...payload};
    const result=await api('/api/tasks/bulk',{method,body});state.selectedTasks.clear();closeModals();
    const labels={complete:'Tarefas concluídas',update:'Tarefas atualizadas',reschedule:'Tarefas reagendadas',move:'Tarefas movidas',delete:'Tarefas excluídas'};
    const amount=result.deleted||result.updated||ids.length;toast(labels[action],`${amount} tarefa${amount===1?' foi atualizada':'s foram atualizadas'}${result.calendar_sync_warnings?'; algumas alterações não sincronizaram com o Google Agenda.':'.'}`);await renderTasks();
  }catch(error){toast('Não foi possível aplicar a ação',error.message,'error');}
}

function openTaskBulkDialog(action) {
  const total=selectedTaskItems().length;if(!total)return;
  const host=document.querySelector('#detail-modal-content');
  if(action==='edit')host.innerHTML=`<div class="modal-icon">${icon('sliders')}</div><p class="overline">Ação em lote · ${total} tarefa${total===1?'':'s'}</p><h2>Editar responsável ou data</h2><p>Preencha somente os campos que deseja alterar em todas as tarefas selecionadas.</p><form id="task-bulk-form"><label>Novo responsável<select name="assigned_to"><option value="">Manter responsável atual</option>${state.users.map(user=>`<option value="${user.id}">${escapeHtml(user.name)}</option>`).join('')}</select></label><div class="form-grid"><label>Nova data<input type="date" name="date"></label><label>Horário<input type="time" name="time" value="09:00"></label></div><div class="modal-actions"><button type="button" class="ghost-button" data-close-modal>Cancelar</button><button class="primary-button">Aplicar alterações</button></div></form>`;
  if(action==='reschedule')host.innerHTML=`<div class="modal-icon">${icon('calendar')}</div><p class="overline">Ação em lote · ${total} tarefa${total===1?'':'s'}</p><h2>Reagendar tarefas</h2><form id="task-bulk-form"><label>Novo prazo<select name="reschedule" required><option value="tomorrow">Amanhã</option><option value="two-days">Em dois dias</option><option value="next-monday">Próxima segunda-feira</option><option value="next-month">Próximo mês</option></select></label><div class="modal-actions"><button type="button" class="ghost-button" data-close-modal>Cancelar</button><button class="primary-button">Reagendar selecionadas</button></div></form>`;
  if(action==='move')host.innerHTML=`<div class="modal-icon">${icon('arrow')}</div><p class="overline">Ação em lote · ${total} tarefa${total===1?'':'s'}</p><h2>Mover para outro tipo</h2><form id="task-bulk-form"><label>Tipo da tarefa<select name="type" required>${taskTypeOptions()}</select></label><div class="modal-actions"><button type="button" class="ghost-button" data-close-modal>Cancelar</button><button class="primary-button">Mover selecionadas</button></div></form>`;
  openModal('detail-modal');host.querySelectorAll('[data-close-modal]').forEach(button=>button.addEventListener('click',closeModals));
  host.querySelector('#task-bulk-form')?.addEventListener('submit',async event=>{event.preventDefault();const values=Object.fromEntries(new FormData(event.currentTarget));if(action==='edit'){const payload={};if(values.assigned_to)payload.assigned_to=Number(values.assigned_to);if(values.date)payload.due_at=new Date(`${values.date}T${values.time||'09:00'}`).toISOString();if(payload.assigned_to===undefined&&!payload.due_at){toast('Nada para alterar','Escolha um responsável ou uma nova data.','error');return;}await submitTaskBulk('update',payload);}if(action==='reschedule')await submitTaskBulk('reschedule',{reschedule:values.reschedule});if(action==='move')await submitTaskBulk('move',{type:values.type});});
}

async function handleTaskBulkAction(action) {
  if(action==='clear'){state.selectedTasks.clear();document.querySelectorAll('[data-select-task]').forEach(input=>{input.checked=false;input.closest('.calendar-task,.task-list-row')?.classList.remove('selected');});const master=document.querySelector('#select-visible-tasks');if(master){master.checked=false;master.indeterminate=false;}renderTaskBulkToolbar();return;}
  const tasks=selectedTaskItems();if(!tasks.length)return;
  if(action==='delete'){if(confirm(`Excluir ${tasks.length} tarefa${tasks.length===1?'':'s'} selecionada${tasks.length===1?'':'s'}?`))await submitTaskBulk('delete');return;}
  if(action==='complete'){await submitTaskBulk('complete');return;}
  openTaskBulkDialog(action);
}

let taskDragClickSuppressed=false;
function rescheduledTaskDate(task, action) {
  const original=task?.due_at?new Date(task.due_at):new Date(); const now=new Date(); let target=new Date(now);
  target.setHours(original.getHours(),original.getMinutes(),0,0);
  if(action==='tomorrow')target.setDate(now.getDate()+1);
  if(action==='two-days')target.setDate(now.getDate()+2);
  if(action==='next-monday'){const days=((8-now.getDay())%7)||7;target.setDate(now.getDate()+days);}
  if(action==='next-month'){const desiredDay=now.getDate();target.setDate(1);target.setMonth(now.getMonth()+1);const lastDay=new Date(target.getFullYear(),target.getMonth()+1,0).getDate();target.setDate(Math.min(desiredDay,lastDay));}
  return target.toISOString();
}

async function applyTaskDrop(task, action) {
  if(action==='delete'){if(!confirm(`Excluir a tarefa “${task.title}”?`))return;await api(`/api/tasks/${task.id}`,{method:'DELETE'});toast('Tarefa excluída','Ela também foi removida do Google Agenda, quando sincronizada.');}
  else if(action==='done'){await api(`/api/tasks/${task.id}`,{method:'PATCH',body:{status:'completed'}});toast('Tarefa concluída','A tarefa está disponível no filtro Concluído.');}
  else {const labels={tomorrow:'amanhã','two-days':'daqui a dois dias','next-monday':'para a próxima segunda-feira','next-month':'para o próximo mês'};await api(`/api/tasks/${task.id}`,{method:'PATCH',body:{due_at:rescheduledTaskDate(task,action),status:'pending'}});toast('Tarefa reagendada',`Novo prazo: ${labels[action]}.`);}
  await renderTasks();
}

function bindTaskDragAndDrop() {
  let draggedTask=null;
  document.querySelectorAll('[data-task-drag]').forEach(source=>{
    source.addEventListener('dragstart',event=>{draggedTask=state.tasks.find(item=>String(item.id)===String(source.dataset.taskDrag));if(!draggedTask||draggedTask.source==='google'){event.preventDefault();return;}taskDragClickSuppressed=true;source.classList.add('dragging');document.body.classList.add('task-drag-active');event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',String(draggedTask.id));});
    source.addEventListener('dragend',()=>{source.classList.remove('dragging');document.body.classList.remove('task-drag-active');document.querySelectorAll('[data-task-drop]').forEach(zone=>zone.classList.remove('dragover'));setTimeout(()=>{taskDragClickSuppressed=false;},80);});
  });
  document.querySelectorAll('[data-task-drop]').forEach(zone=>{
    zone.addEventListener('dragover',event=>{event.preventDefault();zone.classList.add('dragover');});
    zone.addEventListener('dragleave',()=>zone.classList.remove('dragover'));
    zone.addEventListener('drop',async event=>{event.preventDefault();zone.classList.remove('dragover');document.body.classList.remove('task-drag-active');if(!draggedTask)return;try{await applyTaskDrop(draggedTask,zone.dataset.taskDrop);}catch(error){toast('Não foi possível atualizar',error.message,'error');}});
  });
}

function campaignStatus(status) {
  return ({ draft: 'Rascunho', running: 'Enviando', paused: 'Pausada', completed: 'Concluída', cancelled: 'Cancelada', failed: 'Falhou', ready: 'Pronto', queued: 'Na fila', sent: 'Enviada', delivered: 'Entregue', read: 'Lida', skipped: 'Ignorado' })[status] || status;
}

function fileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a planilha.'));
    reader.onload = () => {
      const bytes = new Uint8Array(reader.result); let binary = '';
      for (let offset = 0; offset < bytes.length; offset += 32768) binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
      resolve(btoa(binary));
    };
    reader.readAsArrayBuffer(file);
  });
}
function textAsBase64(text) { const bytes=new TextEncoder().encode(text);let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary); }

function campaignDetailMarkup(detail, connected, demo) {
  if (!detail) return '<div class="empty-state campaign-empty"><h3>Importe sua primeira planilha</h3><p>A prévia aparecerá aqui antes de qualquer envio.</p></div>';
  const c = detail.campaign;
  const actionAllowed = ['draft', 'paused'].includes(c.status) && c.ready_count > 0;
  return `<div class="campaign-detail-head"><div><span class="campaign-status ${c.status}">${campaignStatus(c.status)}</span><h3>${escapeHtml(c.name)}</h3><p>Modelo: ${escapeHtml(c.template_name)} · ${escapeHtml(c.source_file || '')}</p></div><button class="link-button" id="refresh-campaign">Atualizar</button></div>
    <div class="campaign-totals"><span><b>${c.total_rows}</b> linhas</span><span class="ready"><b>${c.ready_count}</b> prontas</span><span><b>${c.sent_count}</b> enviadas</span><span><b>${c.delivered_count}</b> entregues</span><span><b>${c.read_count}</b> lidas</span><span class="blocked"><b>${c.skipped_count + c.failed_count}</b> bloqueadas</span></div>
    <div class="campaign-template-preview"><span>Mensagem aprovada pela Meta</span><p>${escapeHtml(c.template_body)}</p></div>
    ${actionAllowed ? `<label class="campaign-confirm"><input type="checkbox" id="campaign-compliance" /><span><strong>Confirmo que estes contatos autorizaram mensagens da empresa</strong><small>O envio usa somente o modelo aprovado acima. Contatos sem consentimento foram bloqueados.</small></span></label><div class="campaign-actions">${connected ? `<button class="primary-button" id="start-campaign">${icon('send')} Iniciar disparo</button>` : `<button class="ghost-button" data-view-link="meta">Conectar WhatsApp</button>${demo ? '<button class="primary-button" id="simulate-campaign">Simular sem enviar</button>' : ''}`}</div>` : ''}
    ${c.status === 'running' ? '<div class="campaign-running"><i></i><span>Envio em andamento com intervalo entre mensagens.</span><button class="link-button" id="cancel-campaign">Cancelar restantes</button></div>' : ''}
    <div class="campaign-recipient-table"><div class="campaign-recipient-row head"><span>Linha</span><span>Contato</span><span>Telefone</span><span>Status</span><span>Motivo</span></div>${detail.recipients.map(row => `<div class="campaign-recipient-row"><span>${row.source_row}</span><span>${escapeHtml(row.name || 'Sem nome')}</span><span>${escapeHtml(row.phone || 'Inválido')}</span><span><em class="recipient-status ${row.status}">${campaignStatus(row.status)}</em></span><span>${escapeHtml(row.skip_reason || row.error || '—')}</span></div>`).join('')}</div>`;
}

let campaignRenderVersion = 0;
async function renderCampaigns(selectedId = state.selectedCampaignId) {
  const context = lazyWorkspaceContext('automations'), version = ++campaignRenderVersion;
  const isCurrent = () => context.isCurrent() && state.automationTab === 'campaigns' && version === campaignRenderVersion;
  if (!isCurrent()) return;
  setLoading('#view-campaigns');
  const campaignsRead = api('/api/campaigns');
  const detailRead = (selectedId ? Promise.resolve(selectedId) : campaignsRead.then(campaigns=>campaigns[0]?.id))
    .then(id=>id&&isCurrent()?api(`/api/campaigns/${id}`):null);
  const [campaigns, templates, meta, health, contacts, detail] = await Promise.all([
    campaignsRead, api('/api/message-templates'), api('/api/meta/status'), api('/api/health'),
    api('/api/contacts?fields=campaign-audience'), detailRead
  ]);
  if (!isCurrent()) return;
  const usableTemplates = meta.connected ? templates.filter(template => template.source === 'meta') : templates;
  const selectedExisting=contacts.filter(contact=>state.selectedContacts.has(contact.id));
  state.selectedCampaignId = selectedId || campaigns[0]?.id || null;
  document.querySelector('#view-campaigns').innerHTML = `<div class="section-head"><div><h2>Disparos pelo WhatsApp</h2><p>Escolha contatos, importe uma planilha e use um modelo salvo ou crie um novo.</p></div><div class="section-actions"><button class="ghost-button" id="new-template">${icon('plus')} Novo modelo</button><span class="connection-pill ${meta.connected ? 'connected' : ''}"><i></i>${meta.connected ? 'WhatsApp conectado' : 'Conecte o WhatsApp para enviar'}</span></div></div>
    <div class="campaign-safety">${icon('info')}<div><strong>Proteção contra bloqueios e spam</strong><p>O CRM exclui duplicados, telefones inválidos, contatos sem autorização e opt-outs. Para iniciar conversas, somente modelos aprovados pela Meta podem ser usados.</p></div></div>
    <div class="campaign-steps" aria-label="Etapas do disparo"><span class="active"><b>1</b> Escolher público</span><span><b>2</b> Definir mensagem</span><span><b>3</b> Revisar e enviar</span></div>
    <div class="campaign-layout"><section class="panel campaign-import"><div class="panel-header campaign-compose-head"><div><span class="compact-feature-icon">${icon('send')}</span><div><h3>Nova campanha</h3><span>Escolha uma origem, um modelo e revise antes de enviar.</span></div></div>${meta.connected ? '<button class="link-button" id="sync-templates">Sincronizar modelos</button>' : '<span class="campaign-connection-hint">Conecte o WhatsApp para enviar</span>'}</div>${selectedExisting.length?`<div class="selected-contact-source">${icon('users')}<div><strong>${selectedExisting.length} contatos selecionados</strong><span>A seleção feita em Contatos será usada neste disparo.</span></div></div>`:''}${meta.connected && !usableTemplates.length ? '<div class="template-sync-warning">Sincronize os modelos aprovados da sua conta Meta antes de importar.</div>' : ''}<form id="campaign-import-form"><label>Nome da campanha<input name="name" required maxlength="120" placeholder="Ex.: Reativação setembro" /></label><label>Origem dos contatos<select name="contact_source"><option value="selected">Selecionados em Contatos</option><option value="all">Todos com consentimento</option><option value="retomada">Lista: Retomada</option><option value="remarketing">Lista: Remarketing</option>${[...new Set(contacts.map(c=>c.stage_name).filter(Boolean))].map(stage=>`<option value="stage:${escapeHtml(stage)}">Etapa: ${escapeHtml(stage)}</option>`).join('')}</select></label><label>Modelo salvo<select name="template_id" id="campaign-template" required ${!usableTemplates.length ? 'disabled' : ''}><option value="">Selecione</option>${usableTemplates.map(t => `<option value="${t.id}" data-body="${escapeHtml(t.body)}">${escapeHtml(t.display_name)} · ${escapeHtml(t.category)}</option>`).join('')}</select></label><div class="selected-template" id="selected-template">Selecione um modelo para visualizar a mensagem.</div><label class="campaign-file"><input type="file" name="file" accept=".xlsx,.csv,.tsv" /><span>${icon('chart')}<b>Ou importar planilha externa</b><small>Formatos XLSX, CSV ou TSV</small></span></label><div id="campaign-file-name" class="file-name"></div><button type="submit" class="primary-button" ${!usableTemplates.length ? 'disabled' : ''}>Montar campanha</button><button type="button" class="link-button" id="download-campaign-model">Baixar planilha modelo (.csv)</button></form><details class="campaign-help"><summary>Como preencher a planilha</summary><div class="campaign-columns"><code>telefone</code><span>Com DDD; o código +55 é adicionado quando necessário.</span><code>nome</code><span>Usado como variável 1 quando o modelo solicitar.</span><code>consentimento</code><span>Use “sim” somente para quem autorizou mensagens.</span><code>variavel_1, variavel_2…</code><span>Campos personalizados exigidos pelo modelo.</span></div></details></section>
    <section class="panel campaign-review" id="campaign-review">${campaignDetailMarkup(detail, meta.connected, health.demo)}</section></div>
    <section class="panel campaign-history"><div class="panel-header"><div><h3>Histórico de campanhas</h3><span>${campaigns.length} campanhas criadas</span></div></div><div class="campaign-list">${campaigns.map(c => `<button data-campaign-id="${c.id}" class="${c.id === state.selectedCampaignId ? 'active' : ''}"><span><strong>${escapeHtml(c.name)}</strong><small>${escapeHtml(c.template_name)} · ${new Date(c.created_at).toLocaleDateString('pt-BR')}</small></span><span class="campaign-status ${c.status}">${campaignStatus(c.status)}</span><b>${c.sent_count}/${c.ready_count}</b></button>`).join('') || '<p class="empty-inline">Nenhuma campanha criada.</p>'}</div></section>`;
  const templateSelect = document.querySelector('#campaign-template');
  document.querySelector('#new-template')?.addEventListener('click',()=>{document.querySelector('#template-form').reset();openModal('template-modal');});
  templateSelect.addEventListener('change', () => { document.querySelector('#selected-template').textContent = templateSelect.selectedOptions[0]?.dataset.body || 'Selecione um modelo para visualizar a mensagem.'; });
  document.querySelector('#sync-templates')?.addEventListener('click', async event => { event.currentTarget.disabled = true; try { const result = await api('/api/message-templates/sync', { method: 'POST', body: {} }); toast('Modelos sincronizados', `${result.count} modelos aprovados encontrados na Meta.`); await renderCampaigns(state.selectedCampaignId); } catch (error) { toast('Falha ao sincronizar', error.message, 'error'); event.currentTarget.disabled = false; } });
  document.querySelector('[name=file]').addEventListener('change', event => { document.querySelector('#campaign-file-name').textContent = event.target.files[0]?.name || ''; });
  document.querySelector('#download-campaign-model').addEventListener('click', () => {
    const csv = '\uFEFFtelefone;nome;consentimento;variavel_1;variavel_2\n11999999999;Maria Silva;sim;Maria Silva;15/09 às 14h\n';
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); link.download = 'modelo-disparo-whatsapp.csv'; link.click(); URL.revokeObjectURL(link.href);
  });
  document.querySelector('#campaign-import-form').addEventListener('submit', async event => {
    event.preventDefault(); const form = event.currentTarget; const button = form.querySelector('[type=submit]'); const file = form.elements.file.files[0];
    button.disabled = true; button.textContent = 'Validando planilha…';
    try { let fileName=file?.name; let dataBase64=file?await fileAsBase64(file):''; if(!file){const source=form.elements.contact_source.value;let chosen=source==='selected'?selectedExisting:source==='all'?contacts:source==='retomada'?contacts.filter(c=>String(c.tags||'').includes('Retomada')):source==='remarketing'?contacts.filter(c=>String(c.tags||'').includes('Remarketing')):source.startsWith('stage:')?contacts.filter(c=>c.stage_name===source.slice(6)):[];if(chosen.length){const csv='telefone;nome;consentimento\n'+chosen.map(c=>`${c.phone};"${String(c.name).replaceAll('"','""')}";sim`).join('\n');fileName=`lista-${source.replace(/[^a-z0-9]/gi,'-')}.csv`;dataBase64=textAsBase64(csv);}} if(!dataBase64)throw new Error('A lista escolhida está vazia; selecione contatos ou importe uma planilha.'); const result = await api('/api/campaigns/import', { method: 'POST', body: { name: form.elements.name.value, template_id: Number(form.elements.template_id.value), file_name:fileName, data_base64:dataBase64 } }); toast('Contatos validados', `${result.campaign.ready_count} contatos prontos e ${result.campaign.skipped_count} bloqueados.`); state.selectedCampaignId = result.campaign.id; state.selectedContacts.clear(); await renderCampaigns(result.campaign.id); }
    catch (error) { toast('Não foi possível importar', error.message, 'error'); button.disabled = false; button.textContent = 'Importar e validar'; }
  });
  let detailRequest = 0;
  async function selectCampaign(id) {
    if (!isCurrent()) return;
    const request = ++detailRequest, review = document.querySelector('#campaign-review');
    review.setAttribute('aria-busy', 'true');
    // Remove the previous campaign's actions while a fresh detail is requested.
    review.innerHTML = '<div class="empty-state" role="status">Carregando campanha…</div>';
    const current = () => isCurrent() && request === detailRequest;
    try {
      const next = await api(`/api/campaigns/${id}`);
      if (!current()) return;
      state.selectedCampaignId = id;
      review.innerHTML = campaignDetailMarkup(next, meta.connected, health.demo);
      document.querySelectorAll('[data-campaign-id]').forEach(button => button.classList.toggle('active', Number(button.dataset.campaignId) === id));
      bindDetailActions();
      bindViewLinks();
    } catch (error) {
      if (!current()) return;
      review.innerHTML = '<div class="empty-state"><p>Não foi possível carregar a campanha.</p><button type="button" class="ghost-button" id="retry-campaign">Tentar novamente</button></div>';
      review.querySelector('#retry-campaign').addEventListener('click', () => selectCampaign(id));
      toast('Não foi possível carregar', error.message, 'error');
    } finally {
      if (current()) review.removeAttribute('aria-busy');
    }
  }
  document.querySelectorAll('[data-campaign-id]').forEach(button => button.addEventListener('click', () => selectCampaign(Number(button.dataset.campaignId))));
  bindViewLinks();
  async function start(simulate) {
    if (!document.querySelector('#campaign-compliance')?.checked) return toast('Confirmação necessária', 'Marque a confirmação de consentimento antes de continuar.', 'error');
    const button = document.querySelector(simulate ? '#simulate-campaign' : '#start-campaign'); button.disabled = true;
    try { await api(`/api/campaigns/${state.selectedCampaignId}/start`, { method: 'POST', body: { confirm_compliance: true, simulate } }); toast(simulate ? 'Simulação iniciada' : 'Disparo iniciado', 'Acompanhe o progresso nesta tela.'); await renderCampaigns(state.selectedCampaignId); }
    catch (error) { toast('Não foi possível iniciar', error.message, 'error'); button.disabled = false; }
  }
  function bindDetailActions() {
    document.querySelector('#refresh-campaign')?.addEventListener('click', () => renderCampaigns(state.selectedCampaignId));
    document.querySelector('#start-campaign')?.addEventListener('click', () => start(false));
    document.querySelector('#simulate-campaign')?.addEventListener('click', () => start(true));
    document.querySelector('#cancel-campaign')?.addEventListener('click', async () => { await api(`/api/campaigns/${state.selectedCampaignId}/cancel`, { method: 'POST', body: {} }); toast('Campanha cancelada', 'Os contatos restantes não serão enviados.'); await renderCampaigns(state.selectedCampaignId); });
  }
  bindDetailActions();
}

let integrationsWorkspace=null,integrationsWorkspacePromise=null;
const loadIntegrationsCode=()=>import('./assets/integrations-workspace.js');
function integrationRenderScope(){return JSON.stringify([scopedPreference('integration-render'),csrfToken,navigationToken,state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),Boolean(state.user?.isPlatformAdmin),Boolean(state.user?.isPlatformOwner),state.user?.permissions]);}
function loadIntegrationsWorkspace(){
 if(!integrationsWorkspacePromise)integrationsWorkspacePromise=loadIntegrationsCode().then(({createIntegrationsWorkspace})=>integrationsWorkspace=createIntegrationsWorkspace({state,api,escapeHtml,icon,relativeTime,scopedPreference,getNavigationToken:()=>navigationToken,bindViewLinks,navigate,toast,openModal,closeModals,loadHealth,openMetaTutorial,openGuidedSetup})).catch(error=>{integrationsWorkspacePromise=null;throw error;});
 return integrationsWorkspacePromise;
}
async function renderChannels(){if(state.view!=='meta-ads'||!state.user)return;const scope=integrationRenderScope(),accountsRead=!integrationsWorkspace?api('/api/meta/ads/accounts').then(value=>({value}),error=>({error})):null,workspace=await loadIntegrationsWorkspace();if(state.view!=='meta-ads'||scope!==integrationRenderScope())return;return workspace.renderChannels({accountsRead});}
async function renderMeta(options={}){const scope=integrationRenderScope(),summaryRead=api('/api/integrations/status',{timeoutMs:5000,suppressSessionExpiry:true}).then(value=>({value}),error=>({error})),workspace=await loadIntegrationsWorkspace();if(state.view!=='meta'||scope!==integrationRenderScope())return;return workspace.renderMeta({...options,summaryRead});}

function qualificationPlaybook({config, stages}) {
  const fieldLabels = { phone: 'Telefone', email: 'E-mail', company: 'Empresa', segment: 'Segmento', location: 'Localização', need: 'Necessidade', budget: 'Orçamento informado', timeframe: 'Prazo', decision_role: 'Participação na decisão' };
  return `<details class="panel qualification-accordion qualification-playbook"><summary><span><strong>Playbook de qualificação</strong><small>Critérios de MQL e SQL, pontuações e dados obrigatórios</small></span>${icon('chevron')}</summary><form class="qualification-form" id="qualification-form"><div class="rule-block mql"><header><span>MQL</span><p>Lead qualificado por marketing</p></header><label>Pontuação mínima<input type="number" name="mql_min_score" min="0" max="100" value="${config.mql_min_score}" required></label><label>Ou chegou à etapa<select name="mql_stage_id"><option value="">Não usar etapa</option>${stages.map(stage => `<option value="${stage.id}" ${stage.id === config.mql_stage_id ? 'selected' : ''}>${escapeHtml(stage.name)}</option>`).join('')}</select></label></div><div class="rule-block sql"><header><span>SQL</span><p>Lead qualificado para vendas</p></header><label>Pontuação mínima<input type="number" name="sql_min_score" min="0" max="100" value="${config.sql_min_score}" required></label><label>Ou chegou à etapa<select name="sql_stage_id"><option value="">Não usar etapa</option>${stages.map(stage => `<option value="${stage.id}" ${stage.id === config.sql_stage_id ? 'selected' : ''}>${escapeHtml(stage.name)}</option>`).join('')}</select></label></div><fieldset><legend>Dados obrigatórios para qualificar</legend><div class="check-grid">${Object.entries(fieldLabels).map(([field,label]) => `<label><input type="checkbox" name="required_fields" value="${field}" ${config.required_fields.includes(field) ? 'checked' : ''}>${label}</label>`).join('')}</div></fieldset><fieldset><legend>Dados adicionais obrigatórios para SQL</legend><div class="check-grid">${Object.entries(fieldLabels).map(([field,label]) => `<label><input type="checkbox" name="sql_required_fields" value="${field}" ${(config.sql_required_fields||[]).includes(field) ? 'checked' : ''}>${label}</label>`).join('')}</div></fieldset><div class="form-footer"><button class="ghost-button" type="button" id="recalculate-qualification">Recalcular contatos</button><button class="primary-button" type="submit">Salvar critérios</button></div></form></details>`;
}

let qualificationRequestVersion=0;
let qualificationPaintVersion=0;
let qualificationLayoutController=null;
let qualificationRevenueController=null;
let qualificationFilterDraft=false;
let qualificationSnapshot='',qualificationSnapshotContext=null,qualificationRefreshError='';
function canRefreshQualification(){
 const root=document.querySelector('#view-qualification');if(!root||qualificationFilterDraft||qualificationLayoutController?.isEditing?.()||document.querySelector('dialog[open],.modal-backdrop:not([hidden]),.insights-format-menu'))return false;
 const active=document.activeElement;return !root.contains(active)||!active?.matches('input,select,textarea,[contenteditable="true"]');
}
async function renderQualification({background=false,reuseRead=false}={}) {
  const requestVersion=++qualificationRequestVersion,filterScope=scopedPreference('insights-report-filters'),context=lazyWorkspaceContext('qualification'),dataRevision=reportsSync.revision();
  if(!context.isCurrent())return;
  reportsSync.stop();if(!background){qualificationFilterDraft=false;setLoading('#view-qualification');}
  let reportFilters={};try{reportFilters=JSON.parse(localStorage.getItem(scopedPreference('insights-report-filters'))||'{}')||{};}catch{}
  reportFilters=normalizeReportFilter(reportFilters);
  const reportQuery=new URLSearchParams(Object.entries(reportFilters).filter(([key,value])=>['start','end','owner','pipeline'].includes(key)&&value));
  const canViewRevenue=canUse(state.user,'revenue.view');
  const [{insightsReports,bindInsightsReportFilters,supplementalInsightModels},{bindInsightsLayout},revenue,report]=await Promise.all([
    import('./assets/insights-dashboard.js?v=20261111.2'),
    import('./assets/insights-layout.js?v=20261111.4'),
    canViewRevenue?import('./assets/insights-revenue.js'):null,
    context.api(`/api/insights/dashboard?${reportQuery}`,{fresh:!reuseRead||background}).catch(error=>({error:error.message,status:error.status,retryAfterMs:error.retryAfterMs,range:reportFilters}))
  ]);
  if(requestVersion!==qualificationRequestVersion||!context.isCurrent())return;
  if(!reportsSync.isCurrent(dataRevision)||background&&!canRefreshQualification()){reportsSync.schedule();return;}
  if(background&&report.error){const host=document.querySelector('#view-qualification');host.classList.remove('is-loading');if([401,403].includes(report.status)){qualificationLayoutController?.destroy();qualificationLayoutController=null;qualificationRevenueController?.destroy();qualificationRevenueController=null;qualificationPaintVersion++;reportsSync.reset();qualificationSnapshot='';qualificationSnapshotContext=null;qualificationRefreshError='';state.insights=null;recentViews.delete('qualification');host.innerHTML=`<section class="panel" role="alert"><h3>Relatórios indisponíveis</h3><p>${escapeHtml(report.error)}</p></section>`;}else{if(qualificationRefreshError!==report.error)toast('Os relatórios ainda não foram atualizados',report.error,'error');qualificationRefreshError=report.error;if(!report.status||report.status>=500||[408,429].includes(report.status))reportsSync.schedule(Math.max(30000,Number(report.retryAfterMs)||0));}return;}
  qualificationRefreshError='';
  const snapshot=JSON.stringify([filterScope,reportQuery.toString(),report]);
  if(background&&qualificationLayoutController&&snapshot===qualificationSnapshot&&qualificationSnapshotContext?.isCurrent()){reportsSync.commit(dataRevision);void qualificationRevenueController?.refresh?.();document.querySelector('#view-qualification').classList.remove('is-loading');return;}
  qualificationLayoutController?.destroy();qualificationLayoutController=null;
  qualificationRevenueController?.destroy();qualificationRevenueController=null;
  const paintVersion=++qualificationPaintVersion;
  state.insights=report.overview||{stages:[],loss_reasons:[],recovery:[],win_rate:{won:0,total:0,percentage:0}};
  const totals=report.overview?.totals||{lead:0,mql:0,sql:0,customer:0};
  const funnelOrientationKey=scopedPreference('reports-funnel-orientation'),funnelOrientation=insightFunnelOrientation(localStorage,funnelOrientationKey);
  const winRate=state.insights.win_rate||{won:0,total:0,percentage:0};
  const businessWinRate=report.overview?.stage_basis==='current_business_stage';
  const funnel=state.insights.stages.length?state.insights.stages.map(stage=>({...stage,value:businessWinRate?stage.value:stage.current_value||0})):[{label:'Novos Leads',value:0,color:'#176b50'}];
  document.querySelector('#view-qualification').innerHTML = `<div class="section-head"><div><h2>Relatórios</h2><p>Resultados no período: conversão, receita, desempenho e comparação entre funis. A operação diária fica em Visão Geral.</p></div><div class="funnel-head-actions"></div></div><section class="funnel-win-rate" aria-label="Taxa de ganho"><span class="funnel-win-icon">${icon('trend')}</span><div><span>Taxa de ganho</span><strong>${Number(winRate.percentage).toLocaleString('pt-BR',{maximumFractionDigits:1})}%</strong></div><p>${Number(winRate.won).toLocaleString('pt-BR')} de ${Number(winRate.total).toLocaleString('pt-BR')} ${businessWinRate?'negócios do período marcados como ganhos':'contatos do período convertidos em clientes'}<small>${winRate.total?(businessWinRate?'Ganhos ÷ negócios do funil no período':'Ganhos ÷ contatos que entraram no período'):(businessWinRate?'Sem negócios para calcular a taxa':'Sem contatos para calcular a taxa')}</small></p></section>${reportFunnelMarkup(funnel,funnelOrientation,report.overview?.stage_basis==='current_business_stage',icon,escapeHtml)}<div class="qualification-summary"><article class="lead"><span>Lead</span><strong>${totals.lead}</strong><p>Contato capturado, ainda em descoberta.</p></article><article class="mql"><span>MQL</span><strong>${totals.mql}</strong><p>Atende aos critérios mínimos de marketing.</p></article><article class="sql"><span>SQL</span><strong>${totals.sql}</strong><p>Pronto para abordagem comercial.</p></article><article class="customer"><span>Cliente</span><strong>${totals.customer}</strong><p>Oportunidade marcada como ganha.</p></article></div>`;
  const funnelValues=funnel.map(stage=>stage.value);
  document.querySelectorAll('#view-qualification .dynamic-funnel article').forEach((element,index)=>{const shape=funnelStageShape(index,funnel.length),percent=funnelBarPercent(funnel[index].value,funnelValues);element.style.setProperty('--funnel-bar-height',`${percent*1.6}px`);element.style.setProperty('--funnel-bar-percent',`${percent}%`);element.style.setProperty('--funnel-shape-width',`${shape.width}%`);element.style.setProperty('--funnel-mobile-width',`${shape.mobileWidth}%`);element.style.setProperty('--funnel-green',shape.color);element.style.setProperty('--funnel-text',shape.text);});
  const insightHost=document.querySelector('#view-qualification');
  insightHost.insertAdjacentHTML('beforeend',`<div class="insights-grid"><section class="panel loss-reasons-panel"><div class="panel-header"><div><h3>Motivos de perda</h3><span>Perdas encerradas no período e responsável selecionados</span></div>${canManageLossReasons()?'<button type="button" class="ghost-button" data-manage-loss-reasons>Gerenciar motivos</button>':''}</div>${lossReasonReport(state.insights.loss_reasons,{escapeHtml,money})}</section><section class="panel"><div class="panel-header"><div><h3>Retomada x remarketing</h3><span>Tratamento dado aos não clientes</span></div></div><div class="recovery-stats">${state.insights.recovery.map(item=>`<article><strong>${item.value}</strong><span>${escapeHtml(({retomada:'Retomada comercial',remarketing:'Remarketing',arquivar:'Arquivados'})[item.label]||item.label)}</span></article>`).join('')||'<p class="empty-inline">Nenhum histórico ainda.</p>'}</div></section></div>`);
  insightHost.insertAdjacentHTML('beforeend',insightsReports(report,escapeHtml,{period:reportFilters.period}));
  let revenueBlocks=null;
  if(revenue){const {revenueInsightCards,bindRevenueInsightBlocks}=revenue;insightHost.insertAdjacentHTML('beforeend',revenueInsightCards());const scope=scopedPreference('revenue'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken},current=()=>paintVersion===qualificationPaintVersion&&scope===scopedPreference('revenue')&&context.isCurrent(),stale=()=>Object.assign(new Error('A empresa ativa mudou ou os dados foram atualizados. Reabra o relatório.'),{staleRequest:true}),scopedApi=(path,options={})=>{if(!current())throw stale();const revision=reportsSync.revision(),read=['GET','HEAD'].includes((options.method||'GET').toUpperCase());return context.api(path,{...options,headers:{...headers,...options.headers}}).then(value=>{if(!current()||read&&!reportsSync.isCurrent(revision))throw stale();return value;});};revenueBlocks=qualificationRevenueController=bindRevenueInsightBlocks({root:insightHost,api:scopedApi,permissions:Object.fromEntries(['view','record','correct','manage','privacy'].map(action=>[action,canUse(state.user,`revenue.${action}`)])),isCurrent:current,initialRange:{start:report.range?.start||'',end:report.range?.end||'',...(report.range?.pipeline?{pipeline:report.range.pipeline}:{})}});}
  const trackingControl=insightHost.querySelector('[data-manage-lead-tracking]');
  if(trackingControl){trackingControl.hidden=!canUse(state.user,'tracking.manage');trackingControl.onclick=()=>void manageLeadTracking();}
  insightHost.querySelectorAll('[data-insights-open-deal]').forEach(button=>button.onclick=async()=>{
    button.disabled=true;
    try{
      const record=await api(`/api/deals/${button.dataset.insightsOpenDeal}`);
      if(paintVersion!==qualificationPaintVersion||filterScope!==scopedPreference('insights-report-filters')||!context.isCurrent())return;
      state.selectedPipelineId=record.pipeline_id;await openDealDetail(record.id,record);
    }catch(error){toast('Não foi possível abrir o negócio',error.message,'error');}finally{button.disabled=false;}
  });
  insightHost.oninput=event=>{if(event.target.closest('#insights-report-filters'))qualificationFilterDraft=true;};
  bindInsightsReportFilters({root:insightHost,onApply:filters=>{qualificationFilterDraft=false;try{localStorage.setItem(scopedPreference('insights-report-filters'),JSON.stringify(filters));}catch{}renderQualification();}});
  qualificationLayoutController=bindInsightsLayout({root:insightHost,key:scopedPreference('insights-layout'),models:{...insightPresentationModels(report),...supplementalInsightModels(report)},funnelOrientation,onFunnelOrientation:orientation=>{try{localStorage.setItem(funnelOrientationKey,orientation);}catch{}morphFunnel(insightHost.querySelector('.dynamic-funnel'),orientation);},isCurrent:()=>paintVersion===qualificationPaintVersion&&filterScope===scopedPreference('insights-report-filters')&&context.isCurrent(),onVisibilityChange:()=>revenueBlocks?.onVisibilityChange()});
  decorateInsights(insightHost,icon);
  bindLossReasonControls(insightHost);
  reportsSync.commit(dataRevision);
  qualificationSnapshot=snapshot;qualificationSnapshotContext=context;
  insightHost.classList.remove('is-loading');
}

async function renderPipelineAutomations(){return openAutomaticAdvancementSettings();}
async function openAutomaticAdvancementSettings(options={}){
 const context=lazyWorkspaceContext('administration'),current=()=>context.isCurrent()&&(!options.isCurrent||options.isCurrent()),scopedApi=options.api||context.api;
 if(!current())return;const {openAutomaticAdvancementSettings:openSettings}=await import('./assets/qualification-settings.js');if(!current())return;
 return openSettings({api:async(...args)=>{if(!current())throw Object.assign(new Error('A visualização foi alterada.'),{staleRequest:true});return scopedApi(...args);},companyId:state.user.companyId,isCurrent:current,canEdit:()=>current()&&canUse(state.user,'pipelines.edit'),openWorkflow:id=>openPipelineWorkflow(id,{api:scopedApi,isCurrent:current}),document,escapeHtml,icon,toast:context.toast,onClose:options.onClose,runtimeStatus:options.runtimeStatus,onRuntimeRefresh:options.onRuntimeRefresh});
}


function lazyWorkspaceContext(view){const scope=scopedPreference('lazy-workspace'),session=csrfToken,navigation=navigationToken,permissionSignature=()=>JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),Boolean(state.user?.isPlatformAdmin),Boolean(state.user?.isPlatformOwner),state.user?.permissions]),permissions=permissionSignature();const isCurrent=()=>Boolean(state.user)&&(!isAgentKnowledgeView(view)||canAccessAgentKnowledge(state.user,view))&&state.view===view&&scope===scopedPreference('lazy-workspace')&&session===csrfToken&&navigation===navigationToken&&permissions===permissionSignature();const stale=()=>Object.assign(new Error('A visualização foi alterada.'),{staleRequest:true});return {isCurrent,api:async(...args)=>{if(!isCurrent())throw stale();const result=await api(...args);if(!isCurrent())throw stale();return result;},toast:(...args)=>{if(isCurrent())toast(...args);}};}

let supportWorkspace;
async function renderSupport(){
 const context=lazyWorkspaceContext('support');
 const initialRead=context.api('/api/support/tickets?limit=21&offset=0',{fresh:true}).then(value=>({value}),error=>({error}));
 const {createSupportWorkspace}=await import('./assets/support-workspace.js');
 if(!context.isCurrent())return;
 supportWorkspace||=createSupportWorkspace({state,document,api,icon,toast,captureContext:lazyWorkspaceContext});
 return supportWorkspace.render({initialRead});
}
let agentWorkspace;
const loadAgentWorkspace=()=>import('./assets/agent-workspace.js');
function invalidateAgentChannelVisit(){agentChannelConfirmation.invalidate();knowledgeFormContext=null;knowledgeRenderVersion++;}
async function confirmAgentChannel(view,{preferredPhone=null,change=false}={}){const base=lazyWorkspaceContext(view),isCurrent=()=>base.isCurrent()&&!companySwitchInProgress;if(!isCurrent())return null;const confirmed=!change&&agentChannelConfirmation.context(view);if(confirmed)return confirmed;knowledgeFormContext=null;return agentChannelConfirmation.enter({view,visitKey:`${navigationToken}:${view}:${change?++agentChannelChangeSequence:0}`,api:base.api,isCurrent,host:document.querySelector(`#view-${view}`),onCancel:()=>navigate('overview'),preferredPhone});}
function getAgentWorkspace(){return agentWorkspace||= loadAgentWorkspace().then(({createAgentWorkspace})=>createAgentWorkspace({state,api,bindViewLinks,document,escapeHtml,icon,initials,relativeTime,scopedPreference,setLoading,setPageHeading,toast,updateAgentNavigation,channelConfirmation:agentChannelConfirmation,confirmChannel:preferredPhone=>confirmAgentChannel('agent',{preferredPhone,change:true}),captureContext:lazyWorkspaceContext,get csrfToken(){return csrfToken;},get navigationToken(){return navigationToken;}})).catch(error=>{agentWorkspace=null;throw error;});}
async function renderAgent(){const context=lazyWorkspaceContext('agent');if(!context.isCurrent())return;const authorization=await confirmAgentChannel('agent');if(!authorization||!context.isCurrent()||!agentChannelConfirmation.matches(authorization))return;const selection=createAgentChannelSelection({state,scopedPreference,storage:localStorage}),query=new URLSearchParams(),phone=selection.current(),session=selection.session();if(phone)query.set('phone_number_id',phone);if(session)query.set('session_id',session);const initialRead=context.api(`/api/agent/workspace?${query}`,{fresh:true}).then(value=>({value}),error=>({error}));try{const workspace=await getAgentWorkspace();if(context.isCurrent()&&agentChannelConfirmation.matches(authorization))return await workspace.render({initialRead,initialPhoneNumberId:phone});}catch(error){if(context.isCurrent()&&agentChannelConfirmation.matches(authorization))throw error;}}

let knowledgeRenderVersion=0,knowledgeFormContext=null,knowledgeSaveSequence=0;
async function renderKnowledge() {
  const host=document.querySelector('#view-knowledge'),version=++knowledgeRenderVersion,base=lazyWorkspaceContext('knowledge'),selection=createAgentChannelSelection({state,scopedPreference,storage:localStorage});
  const authorization=await confirmAgentChannel('knowledge');if(!authorization||!base.isCurrent()||!agentChannelConfirmation.matches(authorization))return;
  const initialScope=selection.scope(),initialPhone=selection.current();let snapshot=selection.snapshot(),context;
  const current=()=>version===knowledgeRenderVersion&&base.isCurrent()&&host.isConnected&&selection.matches(snapshot)&&agentChannelConfirmation.matches(authorization);setLoading('#view-knowledge');ensureAgentChannelStyles(document);
  try{
    let catalog;
    const path='/api/knowledge?include=channels';
    try{catalog=await base.api(agentChannelPath(path,initialPhone),{fresh:true});}
    catch(error){if(!initialPhone||error.status!==404||!current()||initialScope!==selection.scope())throw error;invalidateAgentChannelVisit();return renderKnowledge();}
    if(!current())return;selection.catalog(catalog);snapshot=selection.snapshot();
    if(!agentChannelConfirmation.matches(authorization)){invalidateAgentChannelVisit();return renderKnowledge();}
    const phoneNumberId=selection.current(),read=async(path,options)=>{if(!current())throw Object.assign(new Error('O número ou a visualização foi alterado.'),{staleRequest:true});const value=await base.api(agentChannelPath(path,phoneNumberId),options);if(!current())throw Object.assign(new Error('O número ou a visualização foi alterado.'),{staleRequest:true});return value;};
    context={...base,api:read,isCurrent:current,phoneNumberId};
    if(catalog.selected_phone_number_id!==phoneNumberId||!Array.isArray(catalog.documents))throw new Error('O número do conhecimento mudou. Atualize a visualização.');
    state.knowledge=catalog.documents;
  }catch(error){if(!current())return;host.classList.remove('is-loading');host.innerHTML=`<div class="section-head"><div><h2>Conhecimento</h2><p>Playbooks e informações usadas pelo agente deste número.</p></div></div><div class="knowledge-load-error">${icon('info')}<div><h3>Não foi possível carregar o conhecimento</h3><p>${escapeHtml(error.message)}</p><button class="primary-button" id="retry-knowledge">Tentar novamente</button></div></div>`;host.querySelector('#retry-knowledge').addEventListener('click',renderKnowledge);return;}
  host.classList.remove('is-loading');
  const agentName=state.agentConfig?.phone_number_id===selection.current()?state.agentConfig.name:'Atenva',learningContext=context,canLearn=canAccessAgentKnowledge(state.user,'knowledge'),channel=selection.channels().find(item=>item.phone_number_id===selection.current()),channelLabel=channel?whatsappNumberLabel(channel):'';
  const activeDocuments=state.knowledge.filter(doc=>doc.status==='active');
  host.innerHTML = `<div class="section-head"><div><h2>Conhecimento do ${escapeHtml(agentName)}</h2><p>Regras gerais e fontes oficiais para o agente${channelLabel?' de '+escapeHtml(channelLabel):''}.</p></div><div class="section-actions">${canLearn?`<button type="button" class="ghost-button" data-learn-conversations>${icon('sparkles')} Aprender com as conversas</button>`:''}<button class="primary-button" data-add-knowledge>${icon('plus')} Adicionar fonte</button></div></div><div class="knowledge-channel-toolbar">${agentChannelPicker(selection.channels(),selection.current(),{attribute:'data-knowledge-channel',label:'Base de conhecimento por número'})}<p>As fontes definem as regras gerais. “Aprender com as conversas” reúne o estilo de atendimento deste número; os ajustes do dia a dia são definidos no chat do Agente Atenva.</p></div>${activeDocuments.length?`<div class="knowledge-grid">${activeDocuments.map(doc => `<article class="knowledge-card ${doc.conflict_count?'has-conflict':''}"><header><span class="doc-icon">${icon('book')}</span><span class="knowledge-actions"><button data-edit-doc="${doc.id}" title="Editar">${icon('settings')}</button><button data-archive-doc="${doc.id}" title="Arquivar">${icon('trash')}</button></span></header><div><span class="status-badge">${escapeHtml(doc.category)}</span>${doc.is_authoritative?'<span class="source-badge official">Fonte oficial</span>':''}${doc.conflict_count?`<span class="source-badge conflict">${doc.conflict_count} conflito(s)</span>`:''}</div><h3>${escapeHtml(doc.title)}</h3><p>${escapeHtml(doc.content)}</p><div class="knowledge-footer"><span>Prioridade ${doc.priority} · versão ${doc.version}</span><span>Atualizado ${relativeTime(doc.updated_at)}</span></div></article>`).join('')}</div>`:`<div class="knowledge-empty">${icon('book')}<h3>Comece pelo playbook deste número</h3><p>Adicione orientações comerciais, serviços, objeções, preços e regras. O ${escapeHtml(agentName)} usará esse conteúdo nos atendimentos deste número.</p><button class="primary-button" data-add-knowledge>${icon('plus')} Adicionar primeiro conhecimento</button></div>`}`;
  host.querySelector('[data-knowledge-channel]')?.addEventListener('change',async event=>{if(!current())return;knowledgeFormContext=null;try{if(!await confirmAgentChannel('knowledge',{preferredPhone:event.currentTarget.value,change:true}))return;await renderKnowledge();}catch(error){if(base.isCurrent())toast('Não foi possível abrir o conhecimento',error.message,'error');}});
  host.querySelector('[data-learn-conversations]')?.addEventListener('click',async()=>{try{const {openConversationLearning}=await import('./assets/conversation-learning.js');if(!current()||!learningContext.isCurrent())return;openConversationLearning({api:learningContext.api,isCurrent:()=>current()&&learningContext.isCurrent(),channelLabel,autoStart:true,onDocument:async()=>{if(current())await renderKnowledge();},onComplete:async job=>{if(current()){toast('Análise concluída',job.document_available?'O documento já está na lista de Conhecimento deste número.':'Leitura concluída sem padrões humanos suficientes.');await renderKnowledge();}}});}catch(error){if(current())toast('Não foi possível abrir',error.message,'error');}});
  host.querySelectorAll('[data-add-knowledge]').forEach(button=>button.addEventListener('click', () => {if(!current())return;knowledgeFormContext=context;knowledgeSaveSequence++;const form=document.querySelector('#knowledge-form');const save=form.querySelector('[type="submit"]');if(save)save.disabled=false;form.reset();form.elements.id.value='';document.querySelector('#knowledge-modal-title').textContent='Novo conhecimento'+(channelLabel?' · '+channelLabel:'');openModal('knowledge-modal'); }));
  const documentsById=new Map(activeDocuments.map(doc=>[doc.id,doc]));
  host.querySelectorAll('[data-edit-doc]').forEach(button=>button.addEventListener('click',()=>{if(!current())return;const doc=documentsById.get(Number(button.dataset.editDoc));if(!doc)return;knowledgeFormContext=context;knowledgeSaveSequence++;const form=document.querySelector('#knowledge-form');const save=form.querySelector('[type="submit"]');if(save)save.disabled=false;form.reset();form.elements.id.value=doc.id;form.elements.title.value=doc.title;form.elements.category.value=doc.category;form.elements.content.value=doc.content;form.elements.priority.value=doc.priority??50;form.elements.is_authoritative.checked=Boolean(doc.is_authoritative);document.querySelector('#knowledge-modal-title').textContent='Editar conhecimento'+(channelLabel?' · '+channelLabel:'');openModal('knowledge-modal');}));
  host.querySelectorAll('[data-archive-doc]').forEach(button=>button.addEventListener('click',async()=>{
    if(!current()||button.disabled)return;button.disabled=true;
    try{await context.api(`/api/knowledge/${button.dataset.archiveDoc}`,{method:'DELETE'});if(current()){toast('Fonte arquivada','O agente deste número deixou de usar este conteúdo.');await renderKnowledge();}}
    catch(error){if(current())toast('Não foi possível arquivar',error.message,'error');}finally{button.disabled=false;}
  }));
}
async function openClientOnboarding() {
  if(!isPlatformOperator(state.user))return;
  await navigate('platform-administration');
  document.querySelector('#view-platform-administration [data-platform-create-company]')?.click();
}

let administrationWorkspace;
const loadAdministrationWorkspace=()=>import('./assets/administration-workspace.js');
function getAdministrationWorkspace(){return administrationWorkspace||= loadAdministrationWorkspace().then(({createAdministrationWorkspace})=>createAdministrationWorkspace({state,api,applyCompanyBrand,canUse,closeModals,companyRequestHeaders,creationPayload,document,escapeHtml,icon,initials,loadCompanySwitcher,manageCompanyTaskTypes,manageContactTypes,manageLeadSources,manageLossReasons,navigate,openAutomaticAdvancementSettings,openModal,openTextSizeSettings,relativeTime,scopedPreference,submitCompanyOnce,toast,captureContext:lazyWorkspaceContext,get csrfToken(){return csrfToken;},get navigationToken(){return navigationToken;}})).catch(error=>{administrationWorkspace=null;throw error;});}
async function renderAdministration(payload={}){const context=lazyWorkspaceContext('administration');if(!context.isCurrent())return;const initialRead=context.api('/api/administration/workspace').then(value=>({value}),error=>({error}));try{const workspace=await getAdministrationWorkspace();if(context.isCurrent())return await workspace.render({initialRead,intelligence:payload?.intelligence});}catch(error){if(context.isCurrent())throw error;}}

function finishOwnAccessChange({email,emailChanged,passwordChanged}={}){
 closeModals();showLogin();
 const form=document.querySelector('#login-form');form.elements.email.value=String(email||'');form.elements.password.value='';passwordVisibility.reset(form);
 const success=document.querySelector('#login-success');success.textContent=emailChanged&&passwordChanged?'E-mail e senha atualizados. Entre novamente com seus novos dados.':emailChanged?'E-mail atualizado. Entre novamente com seu novo e-mail e sua senha atual.':'Senha atualizada. Entre novamente com sua nova senha.';success.hidden=false;
 form.elements.password.focus();
}
let platformAdministrationWorkspace;
const loadPlatformAdministrationWorkspace=()=>import('./assets/platform-administration-workspace.js');
function getPlatformAdministrationWorkspace(){return platformAdministrationWorkspace||=loadPlatformAdministrationWorkspace().then(({createPlatformAdministrationWorkspace})=>createPlatformAdministrationWorkspace({state,document,api,captureContext:lazyWorkspaceContext,escapeHtml,icon,relativeTime,scopedPreference,openModal,closeModals,toast,creationPayload,submitCompanyOnce,activateCompany:activatePlatformCompany,onOwnAccessChanged:finishOwnAccessChange})).catch(error=>{platformAdministrationWorkspace=null;throw error;});}
async function renderPlatformAdministration(){
  const context=lazyWorkspaceContext('platform-administration');if(!context.isCurrent())return;
  const initialRead=context.api('/api/platform/workspace').then(value=>({value}),error=>({error}));
  const workspace=await getPlatformAdministrationWorkspace();
  if(context.isCurrent())await workspace.render({initialRead});
}

async function completeTask(id, completed = true) { await api(`/api/tasks/${id}`, { method: 'PATCH', body: { status: completed ? 'completed' : 'pending' } }); toast(completed?'Tarefa concluída':'Tarefa reaberta', 'O histórico e o calendário foram atualizados.'); await refreshTaskSurfaces(); }

let emailModule;
async function renderEmail(){
  const context=lazyWorkspaceContext('email');
  const initialRead=!emailModule?context.api(gmailInboxPath(),{suppressSessionExpiry:true}).then(value=>({value}),error=>({error})):null;
  const module=await (emailModule ||= import('./email.js?v=20261110.2').then(({createEmailModule})=>createEmailModule({state,api,escapeHtml,icon,openModal,closeModals,toast,relativeTime,getNavigationToken:()=>navigationToken,onExit:()=>navigate('overview')})).catch(error=>{emailModule=null;throw error;}));
  if(context.isCurrent())return module.renderEmail({initialRead});
}

let relationshipModule;
async function renderRelationships({initial=false}={}){
  const context=lazyWorkspaceContext('automations');
  const initialRead=initial?context.api('/api/automations/overview?offset=0&segment=all').then(value=>({value}),error=>({error})):null;
  const module=await (relationshipModule ||= import('./relationships.js?v=20261107.2').then(({createRelationshipModule})=>createRelationshipModule({state,api,escapeHtml,icon,openModal,closeModals,toast,initials,money,relativeTime,setLoading,canUse,captureContext:()=>lazyWorkspaceContext('automations')})).catch(error=>{relationshipModule=null;throw error;}));
  if(context.isCurrent()&&state.automationTab==='relationships')return module.renderRelationships({initialRead});
}
async function renderOutcomeAutomations(){const host=document.querySelector('#view-outcome-automations'),scope=scopedPreference('pipeline-outcome-automations'),context=workflowContext();const {renderPipelineOutcomes}=await import('./assets/pipeline-outcomes.js');if(!host.isConnected||scope!==scopedPreference('pipeline-outcome-automations'))return;return renderPipelineOutcomes(host,{api:context.api,isCurrent:()=>context.isCurrent()&&scope===scopedPreference('pipeline-outcome-automations')&&state.view==='automations',canEdit:canUse(state.user,'pipelines.edit'),onSaved:()=>toast('Automação salva','Os próximos resultados seguirão os destinos configurados.')});}
let chatbotsWorkspaceController=null;
async function renderAutomations(){
  if(state.automationTab==='pipelines'){state.automationTab='relationships';if(canUse(state.user,'account.view')){await navigate('administration',{intelligence:'automatic_advancement'},{force:true});return;}}
  chatbotsWorkspaceController?.destroy();chatbotsWorkspaceController=null;
  const host=document.querySelector('#view-automations');
  host.innerHTML=`<div class="automation-hub-head"><div><h2>Automações</h2><p>Ativações da base, disparos e continuidade dos negócios em um só lugar.</p></div><div class="automation-hub-tabs" role="tablist"><button type="button" data-automation-tab="relationships" role="tab">Ativações da Base</button><button type="button" data-automation-tab="campaigns" role="tab">Disparos</button><button type="button" data-automation-tab="distribution" role="tab">Distribuição de Leads</button><button type="button" data-automation-tab="outcomes" role="tab">Automação entre Funis</button><button type="button" data-automation-tab="chatbots" role="tab">Chatbots</button></div></div><div id="view-relationships"></div><div id="view-campaigns"></div><div id="view-lead-distribution"></div><div id="view-outcome-automations"></div><div id="view-chatbots"></div>`;
  const loadedTabs = new Map();
  let chatbotsTicket=0;
  const renderChatbots=async()=>{const target=host.querySelector('#view-chatbots'),context=lazyWorkspaceContext('automations'),request=++chatbotsTicket,current=()=>context.isCurrent()&&target.isConnected&&state.automationTab==='chatbots'&&request===chatbotsTicket;target.innerHTML='<section class="panel" role="status">Carregando chatbots…</section>';try{const {renderChatbotsWorkspace}=await import('./assets/chatbots-workspace.js');if(!current())return;const controller=await renderChatbotsWorkspace(target,{api:context.api,isCurrent:current,canEdit:canUse(state.user,'pipelines.edit'),onSaved:()=>{}});if(current())chatbotsWorkspaceController=controller;else controller.destroy();}catch(error){if(current()){target.innerHTML=`<section class="panel"><p role="alert">${escapeHtml(error.message)}</p><button type="button" class="secondary-button" data-retry-chatbots-module>Tentar novamente</button></section>`;target.querySelector('[data-retry-chatbots-module]').onclick=()=>{if(current())void renderChatbots();};}}};
  const renderDistribution=async()=>{
    const target=host.querySelector('#view-lead-distribution'),context=lazyWorkspaceContext('automations'),alive=()=>context.isCurrent()&&target.isConnected,current=()=>alive()&&state.automationTab==='distribution';
    if(!canUse(state.user,'pipelines.edit')){target.innerHTML='<section class="panel"><p>Solicite ao administrador acesso para configurar a distribuição de leads.</p></section>';return;}
    target.innerHTML='<section class="panel" role="status">Carregando distribuição…</section>';
    try{const [data,{renderSalesAutomation}]=await Promise.all([context.api('/api/sales-automation'),import('./assets/sales-automation.js')]);if(alive())renderSalesAutomation(target,data,{api:async(...args)=>{if(!current())throw Object.assign(new Error('A visualização foi alterada.'),{staleRequest:true});return context.api(...args);},toast:context.toast,isCurrent:current,isAlive:alive});}
    catch(error){if(alive()){target.innerHTML=`<section class="panel"><p role="alert">${escapeHtml(error.message)}</p><button type="button" class="secondary-button" data-retry-distribution>Tentar novamente</button></section>`;target.querySelector('[data-retry-distribution]').onclick=()=>{if(current())void renderDistribution();};}}
  };
  const tabRenderers={relationships:()=>renderRelationships({initial:true}),campaigns:renderCampaigns,distribution:renderDistribution,outcomes:renderOutcomeAutomations,chatbots:renderChatbots};
  const selectTab=async tab=>{if(state.automationTab==='chatbots'&&tab!=='chatbots'){if(chatbotsWorkspaceController&&!chatbotsWorkspaceController.canLeave())return;chatbotsWorkspaceController?.destroy();chatbotsWorkspaceController=null;chatbotsTicket++;loadedTabs.delete('chatbots');}state.automationTab=Object.hasOwn(tabRenderers,tab)?tab:'relationships';host.querySelector('#view-chatbots').hidden=state.automationTab!=='chatbots';host.querySelector('#view-lead-distribution').hidden=state.automationTab!=='distribution';host.querySelector('#view-outcome-automations').hidden=state.automationTab!=='outcomes';host.querySelector('#view-relationships').hidden=state.automationTab!=='relationships';host.querySelector('#view-campaigns').hidden=state.automationTab!=='campaigns';host.querySelectorAll('[data-automation-tab]').forEach(button=>{const active=button.dataset.automationTab===state.automationTab;button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));});
    const selected = state.automationTab;
    if (!loadedTabs.has(selected)) {
      const loading = tabRenderers[selected]().catch(error => { loadedTabs.delete(selected); throw error; });
      loadedTabs.set(selected, loading);
    }
    await loadedTabs.get(selected);
  };
  host.querySelectorAll('[data-automation-tab]').forEach(button=>button.addEventListener('click',()=>selectTab(button.dataset.automationTab).catch(error=>toast('Não foi possível carregar',error.message,'error'))));
  await selectTab(state.automationTab);
}
let formsWorkspace,formsScope='';
async function renderForms(){
  const context=lazyWorkspaceContext('forms'),scope=scopedPreference('forms');
  const initialRead=context.api('/api/forms?summary=1').then(value=>({value}),error=>({error}));
  const {createFormsWorkspace}=await import('./assets/forms.js');
  if(!context.isCurrent())return;
  const preferences=formsScope===scope?formsWorkspace?.preferences():undefined;
  formsScope=scope;
  formsWorkspace=createFormsWorkspace({...context,preferences});
  return formsWorkspace.render({initialRead});
}
async function renderApprovalWorkspace(){
  const {api,isCurrent}=lazyWorkspaceContext('content-approval');
  const initialRead=api('/api/content-approval',{dedupe:false}).then(value=>({value}),error=>({error}));
  const {renderContentApproval} = await import('./assets/content-approval.js');
  if (isCurrent()) return renderContentApproval(document.querySelector('#view-content-approval'), {api,isCurrent,user:state.user,initialRead,openInstagram:async()=>{
    await navigate('meta');
    if (state.view !== 'meta' || state.user?.companySlug !== CONTENT_APPROVAL_COMPANY_SLUG) return;
    const card = document.querySelector('.instagram-integration-card');
    if (!card) return;
    const provider = card.closest('.integration-provider-disclosure');
    if (provider) provider.open = true;
    card.open = true;
    card.querySelector('summary')?.focus();
    card.scrollIntoView({block:'center'});
  }});
}

const renderers = { 'content-approval':renderApprovalWorkspace, 'padock-orders':()=>renderPadock('padock-orders'),'padock-quotes':()=>renderPadock('padock-quotes'),'padock-clients':()=>renderPadock('padock-clients'),'padock-finance':()=>renderPadock('padock-finance'),'padock-fiscal':()=>renderPadock('padock-fiscal'),'padock-print':()=>renderPadock('padock-print'), forms:renderForms, overview: options=>state.user?.companySlug==='padock-camiseteria'?renderPadock('overview'):renderOverview(options), inbox: preselectedId=>renderInbox(preselectedId,{loadContactTypes:true}), email:renderEmail, deal:renderDealPage, pipeline: renderPipeline, qualification: renderQualification, contacts: renderContacts, automations:renderAutomations, tasks: renderTasks, agent: renderAgent, knowledge: renderKnowledge, 'meta-ads': renderChannels, meta: renderMeta, administration: renderAdministration, 'platform-administration': renderPlatformAdministration, support:renderSupport };
renderers.deal=async payload=>{const token=navigationToken,scope=contactTypesScope();await ensureContactTypes();if(token!==navigationToken||scope!==contactTypesScope()||state.view!=='deal')return;return renderDealPage(payload);};
const titles = { 'content-approval':'Aprovação de conteúdo', 'padock-orders':'Pedidos','padock-quotes':'Orçamentos','padock-clients':'Clientes','padock-finance':'Financeiro','padock-fiscal':'Notas fiscais','padock-print':'Ordens de produção', forms:'Formulários', overview: 'Visão geral', inbox: 'Conversas', email:'E-mail', deal:'Negócio', pipeline: 'Funis', qualification: 'Relatórios', contacts: 'Contatos', automations:'Automações', tasks: 'Tarefas', agent: 'Agente Atenva', knowledge: 'Conhecimento', 'meta-ads': 'Canais', meta: 'Integrações', administration: 'Configurações da Conta', 'platform-administration': 'Administração Atenva', support:'Contato com suporte' };

function rememberedWorkspaceView(){
 if(state.managementWorkspace)return (['#tarefas','#agenda'].includes(location.hash)||(!location.hash&&managementSlug()))?'tasks':'platform-administration';
 if(!hasActiveCompany(state.user)&&isPlatformOperator(state.user))return 'platform-administration';
 if(dealIdFromHash(location.hash))return 'deal';
 let saved='';try{saved=localStorage.getItem(scopedPreference('last-view'))||'';}catch{}
 const view=restoredWorkspaceView(location.hash,saved,canOpenAccountSettings(state.user),{canPlatform:isPlatformOperator(state.user),hasCompany:hasActiveCompany(state.user)});
 return isAgentKnowledgeView(view)&&!canAccessAgentKnowledge(state.user,view)?'overview':view;
}
let navigationToken = 0,navigationIntent=0;

async function navigate(view, payload, {force=false,fromHistory=false}={}) {
  if(companySwitchInProgress)return;
  if(state.managementWorkspace&&!['tasks','platform-administration'].includes(view))return;
  const previousView=state.view;
  if(view==='relationships'||view==='campaigns'){state.automationTab=view;view='automations';}
  if(view==='platform-administration'&&!isPlatformOperator(state.user))view='overview';
  if(!state.managementWorkspace&&!hasActiveCompany(state.user)&&isPlatformOperator(state.user))view='platform-administration';
  if(view==='administration'&&!canOpenAccountSettings(state.user))view='overview';
  if(isAgentKnowledgeView(view)&&!canAccessAgentKnowledge(state.user,view))view='overview';
  if (!renderers[view]) return;
  const loadKey = () => `${scopedPreference('view-load')}:${view}:${navigationToken}`;
  if(state.view===view&&!force&&!payload){const pending=viewLoads.get?.(loadKey());if(pending)return pending;}
  if(state.view==='automations'&&chatbotsWorkspaceController){
    if(view==='automations'&&state.automationTab==='chatbots'&&!force&&!payload)return;
    if(!chatbotsWorkspaceController.canLeave()){state.automationTab='chatbots';if(fromHistory)history.pushState({},'',location.pathname+location.search+'#'+workspaceRoutes.automations);return;}
    chatbotsWorkspaceController.destroy();chatbotsWorkspaceController=null;
  }
  const intent=++navigationIntent;
  if(state.view==='overview'&&view!=='overview'&&overviewLayoutController?.isDirty?.()){
    const controller=overviewLayoutController,scope=scopedPreference('overview-layout');
    const saved=await controller.flush();
    if(intent!==navigationIntent||scope!==scopedPreference('overview-layout')||controller!==overviewLayoutController||state.view!=='overview')return;
    if(!saved){if(fromHistory)history.replaceState({},'',location.pathname+location.search+'#'+workspaceRoutes.overview);return;}
  }
  const targetDeal=view==='deal'?Number(payload?.dealId||dealIdFromHash(location.hash)||state.activeDealId):null;
  if(state.view==='deal'&&dealWorkspaceController){if(!dealWorkspaceController.canLeave()){if(fromHistory)history.pushState({},'',location.pathname+location.search+dealHash(state.activeDealId));return;}dealWorkspaceController.close();dealWorkspaceController=null;}
  if(view==='deal'){state.activeDealId=targetDeal;payload={...(payload||{}),dealId:targetDeal};}
  if(view.startsWith('padock-')&&state.user?.companySlug!=='padock-camiseteria')view='overview';
  if (view === 'content-approval' && state.user?.companySlug !== CONTENT_APPROVAL_COMPANY_SLUG) view = 'overview';
  if(!view.startsWith('padock-'))padockWorkspace?.close();
  document.querySelector('#view-content-approval dialog')?.close();
  if(state.view==='forms'&&view!=='forms'&&formsWorkspace&&!formsWorkspace.canLeave())return;
  if(view==='platform-administration'&&hasActiveCompany(state.user)){
    try{await enterPlatformContext();if(intent!==navigationIntent)return;}
    catch(error){if(!error.staleRequest)toast('Não foi possível abrir a Administração Atenva',error.message,'error');return;}
  }
  if(state.view==='inbox'){inboxComposerBinding?.flush();if(view!=='inbox'){inboxComposerBinding?.destroy();inboxComposerBinding=null;conversationViewportBinding?.destroy();conversationViewportBinding=null;inboxProductivityBinding?.destroy();inboxProductivityBinding=null;inboxProductivityScope=null;}}
  passwordVisibility.reset();
  const token = ++navigationToken;
  invalidateAgentChannelVisit();
  cancelWorkspaceCodeWarmup();
  if(view!=='inbox'){conversationPreviewCleanup?.();conversationPreviewCleanup=null;closeInboxTagPopover();messageActionsCleanup?.();messageActionsCleanup=null;chatToolsCleanup?.();chatToolsCleanup=null;chatMediaCleanup?.();chatMediaCleanup=null;voiceRecorderCleanup?.();voiceRecorderCleanup=null;voicePlayersCleanup?.();voicePlayersCleanup=null;}
  state.view = view;
  try{if(!state.managementWorkspace)localStorage.setItem(scopedPreference('last-view'),view==='deal'?'pipeline':view);const hash=view==='deal'?dealHash(state.activeDealId):'#'+(state.managementWorkspace?(view==='tasks'?'tarefas':'administracao'):workspaceRoutes[view]),url=location.pathname+location.search+hash;if((view==='deal'||previousView==='deal')&&!fromHistory&&location.hash!==hash)history.pushState({},'',url);else history.replaceState({},'',url);}catch{}
  if(previousView==='meta-ads'&&view!=='meta-ads')integrationsWorkspace?.closeChannels();
  if(view!=='inbox')stopInboxLive();
  if(view!=='pipeline')stopPipelineLive();
  if(!['qualification','overview'].includes(view))reportsSync.stop();
  setPageHeading(view);
  closeMobileSidebar();
  const target = document.querySelector(`#view-${view}`);
  document.querySelectorAll('.view').forEach(item => item.classList.toggle('active', item === target));
  document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === view||view==='deal'&&item.dataset.view==='pipeline'));
  const reusable=!force&&!payload&&['overview','pipeline','contacts'].includes(view)&&
    !(view==='overview'&&state.user?.companySlug==='padock-camiseteria')&&
    Date.now()-(recentViews.get(view)||0)<15000&&target?.children.length&&!target.querySelector('.view-load-error');
  if(reusable){target.classList.remove('is-loading');if(view==='overview')reportsSync.schedule(0);if(view==='pipeline'){pipelinePolling.activity();schedulePipelineLive(0);}scheduleWorkspaceCodeWarmup(view,token);return;}
  if(view!=='tasks')setLoading(`#view-${view}`);
  const finishReadIntent=viewLoads.beginNavigation?.(!force&&!payload?token:null);
  try {
    if(payload)await renderers[view](payload);
    else await viewLoads.run(loadKey(),()=>token===navigationToken?renderers[view](['overview','qualification'].includes(view)?{reuseRead:!force}:undefined):undefined);
    if(token===navigationToken&&(view!=='qualification'||reportsSync.isFresh()))recentViews.set(view,Date.now());
    if (token !== navigationToken) return;
    bindViewLinks();
  } catch (error) {
    if (token !== navigationToken) return;
    if (!error.sessionExpired && !error.staleRequest) {
      recentViews.delete(view);
      if(target){target.innerHTML=`<div class="view-load-error">${icon('info')}<div><h3>Esta área não pôde ser aberta</h3><p>${escapeHtml(error.message)}</p><button class="primary-button" data-retry-view="${escapeHtml(view)}">Tentar novamente</button></div></div>`;document.querySelectorAll('.view').forEach(item=>item.classList.toggle('active',item===target));document.querySelectorAll('.nav-item').forEach(item=>item.classList.toggle('active',item.dataset.view===view));target.querySelector('[data-retry-view]')?.addEventListener('click',()=>navigate(view,payload,{force:true}));}
      toast('Não foi possível carregar', error.message, 'error');
    }
  } finally {
    finishReadIntent?.();
    if (token === navigationToken || state.view !== view) target?.classList.remove('is-loading');
    if (token === navigationToken && target) {
      if(view==='inbox')scheduleInboxLive();
      if(view==='pipeline')schedulePipelineLive();
      scheduleWorkspaceCodeWarmup(view,token);
    }
  }
}

function bindViewLinks() { document.querySelectorAll('[data-view-link]').forEach(button => { button.onclick = () => navigate(button.dataset.viewLink); }); }
window.addEventListener('popstate',()=>{if(!state.user)return;const id=dealIdFromHash(location.hash);if(id&&state.view==='deal'&&state.activeDealId===id)return;void navigate(id?'deal':rememberedWorkspaceView(),id?{dealId:id}:undefined,{force:true,fromHistory:true});});
document.querySelectorAll('.nav-item').forEach(button => button.addEventListener('click', () => {
  if(button.dataset.view===state.view)closeMobileSidebar();
  else void navigate(button.dataset.view);
}));
let workspaceWarmTimer=null,workspaceWarmCount=0,workspaceCodeWarmTimer=null;
const workspaceCodeWarmup=createIdleCodeWarmup(),workspaceWarmJobs=new Map();
function cancelWorkspaceCodeWarmup(){clearTimeout(workspaceCodeWarmTimer);workspaceCodeWarmTimer=null;workspaceCodeWarmup.cancel();}
function scheduleWorkspaceCodeWarmup(view,token){
 if(state.managementWorkspace)return;
 if(view.startsWith('padock-')||view==='content-approval'||!state.user||navigator.connection?.saveData||['slow-2g','2g'].includes(navigator.connection?.effectiveType))return;
 const scope=scopedPreference('workspace-code'),isCurrent=()=>Boolean(state.user)&&scope===scopedPreference('workspace-code')&&token===navigationToken&&!document.hidden;
 workspaceCodeWarmTimer=setTimeout(()=>{workspaceCodeWarmTimer=null;if(isCurrent())workspaceCodeWarmup.start({scope,currentView:view,isCurrent});},700);
}
function warmWorkspace(view){
 if(state.managementWorkspace&&!hasActiveCompany(state.user))return;
 if(!state.user||(isAgentKnowledgeView(view)&&!canAccessAgentKnowledge(state.user,view))||state.view===view||document.hidden||navigator.connection?.saveData||workspaceWarmCount>=2)return;
 const selected=['agent','knowledge'].includes(view)?createAgentChannelSelection({state,scopedPreference,storage:localStorage}).current():null;
 const key=JSON.stringify([scopedPreference('workspace-warm'),csrfToken,view,selected,state.user.role,state.user.companyRole,state.user.permissions]);if(workspaceWarmJobs.has(key))return workspaceWarmJobs.get(key);
 workspaceWarmCount++;
 const padock=state.user.companySlug==='padock-camiseteria';
 const jobs=(['agent','knowledge'].includes(view)?[]:(padock&&padockWarmReads[view])||workspaceWarmReads[view]||[]).map(path=>api(path,{...workspaceWarmReadOptions(path),warmIntent:true}).catch(()=>{}));
 const warm=path=>jobs.push(api(path,{warmIntent:true}).catch(()=>{}));
 if(['inbox','pipeline','contacts','deal'].includes(view))jobs.push(ensureContactTypes().catch(()=>{}));
 if(view==='pipeline')warm(pipelineReadPath());
 if(view==='contacts'){
  const {initialQuery,contactScope,browserPrefs,activeFilters}=contactReadQuery();
  const companies=(state.contactViewScope===contactScope?state.contactView:browserPrefs.view)==='companies';
  if(!companies)warm(`/api/contacts/page?${initialQuery}`);
  if(companies||activeFilters.company)warm('/api/organizations');
 }
 if(view==='qualification'){let filters={};try{filters=JSON.parse(localStorage.getItem(scopedPreference('insights-report-filters'))||'{}')||{};}catch{}filters=normalizeReportFilter(filters);warm('/api/insights/dashboard?'+new URLSearchParams(Object.entries(filters).filter(([key,value])=>['start','end','owner','pipeline'].includes(key)&&value)));}
 if(view==='tasks'&&state.taskView==='list'){const params=new URLSearchParams({start:'0001-01-01',end:'9999-12-31',internal_only:'1',include_undated:'1',all_dates:'1'});if(state.taskOwnerFilter)params.set('assigned_to',state.taskOwnerFilter);warm('/api/tasks?'+params);}
 if(view==='overview'&&!padock)warm(`/api/dashboard?${overviewQuery()}`);
 jobs.push(warmWorkspaceCode(view,{padock}));
 const pending=Promise.allSettled(jobs).finally(()=>{workspaceWarmCount--;if(workspaceWarmJobs.get(key)===pending)workspaceWarmJobs.delete(key);});workspaceWarmJobs.set(key,pending);return pending;
}
document.querySelectorAll('.nav-item').forEach(button=>{
 const schedule=()=>{clearTimeout(workspaceWarmTimer);const scope=scopedPreference('workspace-warm');workspaceWarmTimer=setTimeout(()=>{if(scope===scopedPreference('workspace-warm'))warmWorkspace(button.dataset.view);},140);};
 button.addEventListener('pointerenter',schedule,{passive:true});button.addEventListener('focus',schedule);
 button.addEventListener('pointerdown',()=>{
  clearTimeout(workspaceWarmTimer);
  if(button.dataset.view==='inbox'&&state.user&&state.view!=='inbox'&&!navigator.connection?.saveData&&
     (!state.conversations.length||Date.now()-state.conversationsLoadedAt>=30000)){
    const mobile=window.matchMedia('(max-width: 820px)').matches;
    const selectedId=!mobile&&!inboxSelectionDismissed?(state.selectedConversation?.id||state.conversations[0]?.id):null;
    void api(inboxBootstrapPath(selectedId,mobile)).catch(()=>{});
  }
  void warmWorkspace(button.dataset.view);
 },{passive:true});
 button.addEventListener('pointerleave',()=>clearTimeout(workspaceWarmTimer),{passive:true});button.addEventListener('blur',()=>clearTimeout(workspaceWarmTimer));
});
document.querySelectorAll('.nav-item').forEach(button=>button.title=button.querySelector('span')?.textContent?.trim()||'');
const sidebar = document.querySelector('#sidebar');
sidebarOrderController=createSidebarOrderController({nav:sidebar.querySelector('.main-nav'),button:document.querySelector('#organize-sidebar'),api,getUser:()=>state.user,onError:message=>toast('Não foi possível organizar o menu',message,'error')});

function closeProfilePopover() {
  document.querySelector('#profile-popover').hidden = true;
  document.querySelector('#profile-menu-button').setAttribute('aria-expanded', 'false');
}

function setSidebarExpanded(expanded) {
  if(expanded&&state.view==='overview'&&overviewLayoutController?.isEditing())return;
  if (!expanded) closeProfilePopover();
  if (state.sidebarExpanded === expanded) return;
  state.sidebarExpanded = expanded;
  applySidebarState();
}

bindSidebarHover({
  sidebar, viewport: window, document,
  expand: () => setSidebarExpanded(true),
  collapse: () => setSidebarExpanded(false),
});

function applySidebarState() {
  const desktop = window.innerWidth > 820;
  const expanded = desktop && state.sidebarExpanded;
  const shell = document.querySelector('#app-shell');
  const button = document.querySelector('#sidebar-collapse');
  shell.classList.toggle('sidebar-collapsed', desktop);
  shell.classList.toggle('sidebar-expanded', expanded);
  button.setAttribute('aria-expanded', String(expanded));
  button.setAttribute('aria-label', expanded ? 'Recolher menu lateral' : 'Expandir menu lateral');
  button.title = expanded ? 'Recolher menu lateral' : 'Expandir menu lateral';
}

document.querySelector('#sidebar-collapse').addEventListener('click', () => {
  if (window.innerWidth <= 820) return closeMobileSidebar();
  setSidebarExpanded(!state.sidebarExpanded);
});
function closeMobileSidebar(){document.querySelector('#sidebar').classList.remove('open');document.querySelector('#sidebar-scrim').hidden=true;document.body.classList.remove('mobile-menu-open');document.querySelector('#mobile-menu').setAttribute('aria-expanded','false');}
document.querySelector('#mobile-menu').addEventListener('click', event => {const open=!document.querySelector('#sidebar').classList.contains('open');document.querySelector('#sidebar').classList.toggle('open',open);document.querySelector('#sidebar-scrim').hidden=!open;document.body.classList.toggle('mobile-menu-open',open);event.currentTarget.setAttribute('aria-expanded',String(open));});
document.querySelector('#sidebar-scrim').addEventListener('click',closeMobileSidebar);
window.addEventListener('resize', () => {
  if (window.innerWidth > 820) closeMobileSidebar();
  else {
    state.sidebarExpanded = false;
  }
  applySidebarState();
});

let tutorialSteps = [];
let tutorialIndex = 0;
let tutorialTimer = null;

function buildTutorialSteps() {
  const webhook = document.querySelector('.webhook-box code')?.textContent?.trim() || `${location.origin}/api/webhooks/whatsapp`;
  const path = label => `<span class="tutorial-path">${label}</span>`;
  return [
    {
      title: 'Antes de começar: confira o que você precisa',
      text: 'Separe de 15 a 30 minutos e use um computador. Você precisa ser administrador do negócio no Meta Business e ter um número que possa receber SMS ou ligação.',
      details: ['Login pessoal do Facebook com acesso de administrador', 'Empresa criada no Meta Business Portfolio', 'Número de telefone ainda não conectado a outro WhatsApp'],
      tip: 'Se o número já está no WhatsApp comum ou Business, não avance sem planejar a migração: ele pode precisar ser removido do aplicativo atual.',
      visual: '<div class="tutorial-checklist"><b>Checklist inicial</b><i>✓ Acesso de administrador</i><i>✓ Empresa no Meta</i><i>✓ Número disponível</i></div>'
    },
    {
      title: 'Crie o aplicativo da empresa',
      text: 'Abra o Meta for Developers, clique em “Meus apps” e depois em “Criar aplicativo”. Quando a Meta perguntar o caso de uso, escolha uma opção relacionada a empresa/Business e vincule o portfólio empresarial correto.',
      details: ['Dê um nome fácil, como “WhatsApp Atenva”', 'Informe um e-mail de contato válido', 'Confirme o portfólio empresarial da sua empresa'],
      tip: 'Os nomes dos botões podem mudar um pouco conforme a versão do painel da Meta.',
      visual: `<span class="tutorial-logo">f</span><div><b>Criar aplicativo</b>${path('Meus apps → Criar aplicativo → Empresa')}</div>`
    },
    {
      title: 'Adicione o produto WhatsApp',
      text: 'Dentro do painel do aplicativo, localize a seção de produtos. Ao lado de WhatsApp, clique em “Configurar”. Depois abra WhatsApp → Configuração da API no menu lateral.',
      details: ['Selecione a conta empresarial pedida pela Meta', 'Aceite os termos, se forem exibidos', 'Você verá uma tela com token temporário e número de teste'],
      tip: 'O número de teste serve só para validar o fluxo. Para atendimento real, adicione o número da empresa nas próximas etapas.',
      visual: `<span class="tutorial-logo whatsapp">◉</span><div><b>WhatsApp</b>${path('Produtos → WhatsApp → Configurar')}</div>`
    },
    {
      title: 'Adicione o número que atenderá os clientes',
      text: 'Em Configuração da API, procure “Adicionar número de telefone”. Preencha nome de exibição, categoria, fuso horário e o número com DDD. A Meta enviará um código por SMS ou ligação.',
      details: ['Digite o código recebido para confirmar o número', 'Anote o nome de exibição enviado para análise', 'Ative a verificação em duas etapas se a Meta solicitar'],
      tip: 'O nome de exibição deve representar claramente a empresa. A aprovação desse nome é feita pela Meta, não pelo CRM.',
      visual: `<div class="tutorial-form-mock"><b>Adicionar telefone</b><i>Nome da empresa</i><i>+55 (DDD) número</i><span>Receber código</span></div>`
    },
    {
      title: 'Copie os dois IDs corretos',
      text: 'Na tela WhatsApp → Configuração da API, copie “ID do número de telefone” e “ID da conta do WhatsApp Business”. São sequências numéricas diferentes; não copie o número de telefone visível.',
      details: ['ID do número de telefone → campo Phone Number ID no CRM', 'ID da conta do WhatsApp Business → campo Business Account ID', 'Cole apenas números, sem espaços ou aspas'],
      tip: 'Erro comum: usar o App ID no lugar do WABA ID. Confira o rótulo antes de copiar.',
      visual: '<div class="credential-map"><b>Meta</b><i>ID do número</i><i>ID da conta do WhatsApp</i></div><span class="map-arrow">→</span><div class="credential-map"><b>CRM</b><i>Phone Number ID</i><i>Business Account ID</i></div>'
    },
    {
      title: 'Crie um token permanente',
      text: 'Não use o token temporário da tela de testes: ele expira. No Meta Business, abra Configurações do negócio → Usuários → Usuários do sistema, crie um usuário Administrador e atribua a ele o aplicativo e a conta do WhatsApp.',
      details: ['Clique em “Gerar novo token” e selecione seu aplicativo', 'Marque whatsapp_business_messaging e whatsapp_business_management', 'Gere o token e copie-o imediatamente para “Token permanente” no CRM'],
      tip: 'A Meta mostra o token completo uma única vez. Guarde-o em local seguro e nunca envie por chat ou e-mail.',
      visual: `<span class="tutorial-lock">●●●</span><div><b>Token permanente</b>${path('Configurações do negócio → Usuários do sistema')}</div>`
    },
    {
      title: 'Encontre o App Secret',
      text: 'Volte ao painel do aplicativo no Meta for Developers. Abra Configurações do app → Básico, localize “Chave secreta do aplicativo” e clique em “Mostrar”. A Meta pode pedir sua senha novamente.',
      details: ['Copie a chave para o campo App Secret do CRM', 'Não confunda App Secret com App ID', 'O CRM armazena este segredo de forma criptografada'],
      tip: 'Nunca publique o App Secret. Ele será usado para validar que os webhooks recebidos realmente vieram da Meta.',
      visual: `<div class="secret-mock"><b>Chave secreta do aplicativo</b><i>••••••••••••••••</i><span>Mostrar</span></div>`
    },
    {
      title: 'Salve primeiro as credenciais no CRM',
      text: 'Volte à tela Integrações e preencha Token permanente, Phone Number ID, Business Account ID e App Secret. No Token de verificação, invente uma frase difícil de adivinhar e anote-a.',
      details: ['Exemplo de formato: verde-crm-webhook-2026-segredo', 'Mantenha a versão da API sugerida pelo sistema', 'Clique em “Salvar credenciais” antes de configurar o webhook'],
      tip: 'O token de verificação é criado por você. Ele não é o token permanente e não vem da Meta.',
      visual: '<div class="tutorial-form-mock crm"><b>Credenciais no CRM</b><i>Token permanente</i><i>Phone Number ID · WABA ID</i><span>Salvar credenciais</span></div>'
    },
    {
      title: 'Cadastre o webhook na Meta',
      text: 'No aplicativo da Meta, abra WhatsApp → Configuração → Webhooks e clique em “Editar”. Em URL de retorno de chamada, cole exatamente a URL abaixo. Em Verificar token, digite exatamente o token que você criou no CRM.',
      details: [`URL para copiar: ${webhook}`, 'O token diferencia maiúsculas, minúsculas, hífens e espaços', 'Clique em “Verificar e salvar” e aguarde a confirmação da Meta'],
      tip: 'A URL precisa estar pública e começar com https://. Se o link temporário mudar, atualize o webhook na Meta.',
      visual: `<div class="webhook-mock"><b>URL de retorno de chamada</b><i>${escapeHtml(webhook)}</i><span>Verificar e salvar</span></div>`
    },
    {
      title: 'Assine o evento messages',
      text: 'Ainda na área de Webhooks, localize o objeto WhatsApp Business Account. Clique em “Gerenciar” ou “Assinar campos” e ative o campo messages.',
      details: ['Confirme que messages aparece como “Assinado”', 'Não é necessário assinar todos os campos', 'Esse evento traz mensagens recebidas, enviadas, entregues e lidas'],
      tip: 'Sem a assinatura de messages, o teste de credenciais pode funcionar, mas novas conversas não chegarão ao CRM.',
      visual: '<div class="event-mock"><b>Campos de webhook</b><i><span>✓</span> messages</i><i>□ message_template_status_update</i></div>'
    },
    {
      title: 'Teste a conexão e faça uma prova real',
      text: 'No CRM, clique em “Testar conexão”. Depois envie uma mensagem de outro celular para o número conectado. A conversa deve aparecer na aba Conversas; responda por lá para confirmar o envio.',
      details: ['Conexão validada mostra nome e número da conta', 'Mensagem recebida cria ou atualiza o contato sem duplicar', 'Sincronizar agora atualiza as métricas disponíveis'],
      tip: 'Se falhar, confira nesta ordem: token permanente, Phone Number ID, webhook público, token de verificação e assinatura de messages.',
      visual: '<span class="success-orb">✓</span><div><b>Conexão concluída</b><i>Receber → responder → conferir métricas</i></div>'
    }
  ];
}

function renderTutorialStep() {
  const step = tutorialSteps[tutorialIndex];
  document.querySelector('#tutorial-screen').innerHTML = `<div class="tutorial-scene scene-${tutorialIndex}">${step.visual}</div>`;
  document.querySelector('#tutorial-caption').innerHTML = `<div class="tutorial-step-label">ETAPA ${tutorialIndex + 1} DE ${tutorialSteps.length}</div><strong>${step.title}</strong><p>${step.text}</p><ol>${step.details.map(detail => `<li>${escapeHtml(detail)}</li>`).join('')}</ol><aside><b>Dica importante</b>${escapeHtml(step.tip)}</aside>`;
  document.querySelector('#tutorial-time').textContent = `${tutorialIndex + 1} de ${tutorialSteps.length}`;
  document.querySelector('#tutorial-progress').style.width = `${(tutorialIndex + 1) / tutorialSteps.length * 100}%`;
  document.querySelector('#tutorial-prev').disabled = tutorialIndex === 0;
  const next = document.querySelector('#tutorial-next');
  next.disabled = tutorialIndex === tutorialSteps.length - 1;
  next.textContent = tutorialIndex === tutorialSteps.length - 1 ? '✓' : '›';
}

function stopTutorial() { if (tutorialTimer) clearInterval(tutorialTimer); tutorialTimer = null; const play = document.querySelector('#tutorial-play'); if (play) play.textContent = '▶ Continuar'; }
function openMetaTutorial() {
  tutorialSteps = buildTutorialSteps(); tutorialIndex = 0; renderTutorialStep(); openModal('meta-tutorial-modal');
  document.querySelector('#tutorial-prev').onclick = () => { stopTutorial(); tutorialIndex = Math.max(0, tutorialIndex - 1); renderTutorialStep(); };
  document.querySelector('#tutorial-next').onclick = () => { stopTutorial(); tutorialIndex = Math.min(tutorialSteps.length - 1, tutorialIndex + 1); renderTutorialStep(); };
  document.querySelector('#tutorial-play').onclick = event => { if (tutorialTimer) return stopTutorial(); event.currentTarget.textContent = '❚❚ Pausar'; tutorialTimer = setInterval(() => { if (tutorialIndex >= tutorialSteps.length - 1) return stopTutorial(); tutorialIndex += 1; renderTutorialStep(); }, 11000); };
}

let guidedSteps = [];
let guidedIndex = 0;
let guidedCompleted = new Set();

function buildGuidedSteps() {
  const webhook = document.querySelector('.webhook-box code')?.textContent?.trim() || `${location.origin}/api/webhooks/whatsapp`;
  return [
    { title: 'Confirmar seus acessos', text: 'Primeiro, confirme que você consegue administrar a empresa no Meta. Abra as configurações e procure seu nome em Usuários → Pessoas.', route: 'Meta Business → Configurações → Usuários → Pessoas', checks: ['Seu nome aparece na lista', 'A opção “Controle total” está ativa', 'Você sabe qual portfólio empresarial será usado'], warning: 'Se você não tiver controle total, peça acesso ao proprietário antes de continuar.', href: 'https://business.facebook.com/settings/', cta: 'Abrir configurações do negócio' },
    { title: 'Criar ou escolher o aplicativo', text: 'Abra “Meus Apps”. Se já existe um aplicativo exclusivo para o WhatsApp da empresa, selecione-o. Caso contrário, crie um aplicativo empresarial.', route: 'Meta for Developers → Meus Apps → Criar aplicativo', checks: ['Nomeie o aplicativo de forma reconhecível', 'Use um e-mail corporativo', 'Vincule o portfólio empresarial correto'], warning: 'Não use um aplicativo de outra empresa ou cliente.', href: 'https://developers.facebook.com/apps/', cta: 'Abrir Meus Apps' },
    { title: 'Adicionar o produto WhatsApp', text: 'Dentro do aplicativo escolhido, encontre WhatsApp na lista de produtos e clique em Configurar.', route: 'Painel do aplicativo → Adicionar produtos → WhatsApp → Configurar', checks: ['O produto WhatsApp aparece no menu lateral', 'A conta empresarial correta está selecionada', 'A tela “Configuração da API” abre normalmente'], warning: 'Se WhatsApp não aparecer, confirme se o aplicativo foi criado para uso empresarial.', href: 'https://developers.facebook.com/apps/', cta: 'Voltar aos aplicativos da Meta' },
    { title: 'Cadastrar o número da empresa', text: 'Na Configuração da API, adicione o número que será usado no atendimento e confirme o código recebido por SMS ou ligação.', route: 'WhatsApp → Configuração da API → Adicionar número de telefone', checks: ['Preencha o nome de exibição da empresa', 'Informe o número com país e DDD', 'Digite o código de verificação recebido'], warning: 'Um número ainda conectado ao aplicativo WhatsApp pode exigir migração antes de ser usado na Cloud API.', href: 'https://developers.facebook.com/apps/', cta: 'Abrir o painel do aplicativo' },
    { title: 'Copiar os IDs da conta', text: 'Na mesma página, localize os dois identificadores numéricos. Deixe a página aberta: você os colará no CRM em seguida.', route: 'WhatsApp → Configuração da API → Configuração da API', checks: ['Copie o ID do número de telefone', 'Copie o ID da conta do WhatsApp Business', 'Não copie o App ID nem o telefone com DDD'], warning: 'Phone Number ID e Business Account ID são números diferentes.', href: 'https://developers.facebook.com/apps/', cta: 'Localizar os IDs na Meta' },
    { title: 'Gerar o token permanente', text: 'Crie um Usuário do sistema com função Administrador, atribua o aplicativo e a conta do WhatsApp e gere um token para esse aplicativo.', route: 'Configurações do negócio → Usuários → Usuários do sistema', checks: ['Permissão whatsapp_business_messaging marcada', 'Permissão whatsapp_business_management marcada', 'Token copiado e guardado com segurança'], warning: 'Não use o token temporário da Configuração da API: ele expira rapidamente.', href: 'https://business.facebook.com/settings/system-users', cta: 'Abrir Usuários do sistema' },
    { title: 'Copiar o App Secret', text: 'No painel do aplicativo, abra as configurações básicas e mostre a chave secreta. A Meta pode pedir sua senha.', route: 'Configurações do app → Básico → Chave secreta do aplicativo', checks: ['Copie a Chave secreta do aplicativo', 'Não copie o App ID', 'Não compartilhe essa chave com ninguém'], warning: 'O App Secret protege a validação das notificações enviadas pela Meta.', href: 'https://developers.facebook.com/apps/', cta: 'Abrir configurações do aplicativo' },
    { title: 'Preencher e salvar no CRM', text: 'Agora volte ao formulário da Atenva. Cole os quatro dados e crie um token de verificação próprio. Depois clique em Salvar credenciais.', route: 'Atenva → Integrações → Conectar conta da Meta', checks: ['Token permanente preenchido', 'Phone Number ID e Business Account ID preenchidos', 'App Secret e token de verificação preenchidos'], warning: 'O token de verificação é uma frase criada por você; não reutilize o token permanente.', action: 'crm', cta: 'Ir para o formulário do CRM' },
    { title: 'Configurar o webhook', text: 'Volte ao aplicativo da Meta, abra Webhooks e informe a URL e o mesmo token de verificação salvo no CRM.', route: 'WhatsApp → Configuração → Webhooks → Editar', checks: [`Cole esta URL: ${webhook}`, 'Digite exatamente o token de verificação criado por você', 'Clique em Verificar e salvar'], warning: 'A URL pública pode mudar enquanto o projeto usa um link temporário. Se mudar, atualize-a na Meta.', href: 'https://developers.facebook.com/apps/', cta: 'Abrir a Meta para cadastrar', copyValue: webhook },
    { title: 'Assinar o campo messages', text: 'Na configuração de Webhooks, gerencie os campos da WhatsApp Business Account e assine messages.', route: 'Webhooks → WhatsApp Business Account → Gerenciar', checks: ['O campo messages está marcado', 'O status aparece como Assinado', 'As alterações foram salvas'], warning: 'Sem essa assinatura, as mensagens recebidas não aparecem no CRM.', href: 'https://developers.facebook.com/apps/', cta: 'Abrir Webhooks na Meta' },
    { title: 'Testar com uma mensagem real', text: 'Volte ao CRM, teste a conexão e mande uma mensagem de outro celular para o número cadastrado.', route: 'Atenva → Integrações → Testar conexão', checks: ['O CRM mostra “Cloud API conectada”', 'A mensagem apareceu em Conversas', 'Uma resposta enviada pelo CRM chegou ao celular'], warning: 'Se algo falhar, volte à etapa correspondente; seu progresso continuará salvo.', action: 'crm-test', cta: 'Voltar e testar a conexão' }
  ];
}

function saveGuidedProgress() {
  localStorage.setItem(scopedPreference('meta-guided'), JSON.stringify({ index: guidedIndex, completed: [...guidedCompleted] }));
}

function renderGuidedStep() {
  const step = guidedSteps[guidedIndex];
  const percent = Math.round(guidedCompleted.size / guidedSteps.length * 100);
  document.querySelector('#guided-percent').textContent = `${percent}%`;
  document.querySelector('#guided-progress').style.width = `${percent}%`;
  document.querySelector('#guided-current').textContent = `ETAPA ${guidedIndex + 1} DE ${guidedSteps.length}`;
  document.querySelector('#guided-step-title').textContent = step.title;
  document.querySelector('#guided-step-text').textContent = step.text;
  document.querySelector('#guided-route').textContent = step.route;
  document.querySelector('#guided-checklist').innerHTML = step.checks.map(item => `<li><i>✓</i><span>${escapeHtml(item)}</span></li>`).join('');
  document.querySelector('#guided-warning').innerHTML = `<b>Atenção</b><span>${escapeHtml(step.warning)}</span>`;
  document.querySelector('#guided-step-list').innerHTML = guidedSteps.map((item, index) => `<button type="button" class="${index === guidedIndex ? 'active' : ''} ${guidedCompleted.has(index) ? 'done' : ''}" data-guided-step="${index}"><i>${guidedCompleted.has(index) ? '✓' : index + 1}</i><span>${escapeHtml(item.title)}</span></button>`).join('');
  const pageAction = document.querySelector('#guided-page-action');
  pageAction.innerHTML = `${step.href ? `<a class="primary-button" href="${step.href}" target="_blank" rel="noopener">${escapeHtml(step.cta)} ↗</a>` : `<button type="button" class="primary-button" data-guided-action="${step.action}">${escapeHtml(step.cta)}</button>`}${step.copyValue ? '<button type="button" class="ghost-button" id="copy-guided-webhook">Copiar URL do webhook</button>' : ''}<small>A página será aberta em outra aba. Deixe este guia aberto para voltar e continuar.</small>`;
  document.querySelector('#guided-prev').disabled = guidedIndex === 0;
  const complete = document.querySelector('#guided-complete');
  complete.textContent = guidedIndex === guidedSteps.length - 1 ? 'Finalizar configuração ✓' : (guidedCompleted.has(guidedIndex) ? 'Etapa concluída →' : 'Concluí esta etapa →');
  document.querySelectorAll('[data-guided-step]').forEach(button => button.onclick = () => { guidedIndex = Number(button.dataset.guidedStep); saveGuidedProgress(); renderGuidedStep(); });
  document.querySelector('.guided-step-list button.active')?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  document.querySelector('[data-guided-action="crm"]')?.addEventListener('click', () => { closeModals(); document.querySelector('#meta-config-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); document.querySelector('#meta-config-form input')?.focus(); });
  document.querySelector('[data-guided-action="crm-test"]')?.addEventListener('click', () => { closeModals(); document.querySelector('#test-meta')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); document.querySelector('#test-meta')?.focus(); });
  document.querySelector('#copy-guided-webhook')?.addEventListener('click', async event => { try { await navigator.clipboard.writeText(step.copyValue); event.currentTarget.textContent = 'URL copiada ✓'; toast('Webhook copiado', 'Agora cole a URL no campo de Webhooks da Meta.'); } catch { toast('Não foi possível copiar', 'Selecione a URL exibida no checklist e copie manualmente.', 'error'); } });
}

function openGuidedSetup() {
  guidedSteps = buildGuidedSteps();
  try { const saved = JSON.parse(localStorage.getItem(scopedPreference('meta-guided')) || localStorage.getItem('verde-meta-guided') || '{}'); guidedIndex = Math.min(Number(saved.index) || 0, guidedSteps.length - 1); guidedCompleted = new Set((saved.completed || []).filter(index => Number.isInteger(index) && index >= 0 && index < guidedSteps.length)); } catch { guidedIndex = 0; guidedCompleted = new Set(); }
  renderGuidedStep(); openModal('meta-guided-modal');
  document.querySelector('#guided-prev').onclick = () => { guidedIndex = Math.max(0, guidedIndex - 1); saveGuidedProgress(); renderGuidedStep(); };
  document.querySelector('#guided-complete').onclick = () => { guidedCompleted.add(guidedIndex); if (guidedIndex < guidedSteps.length - 1) guidedIndex += 1; else toast('Guia concluído', 'Agora confirme o recebimento e o envio de uma mensagem real.'); saveGuidedProgress(); renderGuidedStep(); };
}

let modalOrigin=null,activeRecordSearchCleanup=null;
function openModal(id) {
  const overlay=document.querySelector(`#${id}`);
  if(!document.querySelector('.modal-backdrop:not([hidden])'))modalOrigin=document.activeElement;
  if(state.user)applyPermissionControls(overlay,state.user);
  overlay.hidden=false;
  const dialog=overlay.querySelector('.modal')||overlay.firstElementChild;
  if(dialog){dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');const title=dialog.querySelector('h2');if(title){title.id||=`${id}-title`;dialog.setAttribute('aria-labelledby',title.id);}}
  (overlay.querySelector('input:not([type=hidden]):not(:disabled),textarea:not(:disabled),select:not(:disabled)')||overlay.querySelector('button:not(:disabled)'))?.focus();
}
function closeModals() {
  passwordVisibility.reset();
  stopTutorial();const wasOpen=Boolean(document.querySelector('.modal-backdrop:not([hidden])'));
  activeRecordSearchCleanup?.();activeRecordSearchCleanup=null;
  document.querySelectorAll('.modal-backdrop').forEach(modal=>{modal.hidden=true;});
  if(organizationRefreshPending)queueMicrotask(refreshOrganizationData);
  if(wasOpen){const origin=modalOrigin;modalOrigin=null;(origin?.isConnected?origin:document.querySelector('#global-search'))?.focus({preventScroll:true});}
}
function trapModalFocus(event) {
  if(event.key!=='Tab'||document.querySelector('dialog[open]'))return;
  const modal=[...document.querySelectorAll('.modal-backdrop:not([hidden])')].at(-1);
  if(!modal)return;
  const controls=[...modal.querySelectorAll('a[href],button,input,select,textarea,[tabindex]')].filter(x=>!x.disabled&&x.tabIndex>=0&&x.getClientRects().length);
  if(!controls.length)return;
  const first=controls[0],last=controls.at(-1),outside=!modal.contains(document.activeElement);
  if(event.shiftKey&&(document.activeElement===first||outside)){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&(document.activeElement===last||outside)){event.preventDefault();first.focus();}
}
document.addEventListener('keydown',trapModalFocus);
document.querySelectorAll('[data-close-modal]').forEach(button => button.addEventListener('click', closeModals));
document.querySelectorAll('.modal-backdrop').forEach(modal => modal.addEventListener('click', event => { if (event.target === modal) closeModals(); }));
document.addEventListener('keydown', event => { if (event.key === 'Escape'&&!document.querySelector('dialog[open]')) closeModals(); if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); document.querySelector('#global-search').click(); } });
let searchModulePromise=null,globalSearchTicket=0;
function globalSearchAuthority(){return JSON.stringify([scopedPreference('record-search'),csrfToken,globalSearchTicket,state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),Boolean(state.user?.isPlatformAdmin),Boolean(state.user?.isPlatformOwner),state.user?.permissions]);}
function globalSearchScope(){return globalSearchAuthority()+':'+navigationToken;}
function globalSearchVisibleViews(){return [...document.querySelectorAll('.nav-item:not([hidden])')].filter(button=>!button.closest('[hidden]')&&(!isAgentKnowledgeView(button.dataset.view)||canAccessAgentKnowledge(state.user,button.dataset.view))).map(button=>({view:button.dataset.view,label:button.querySelector('span')?.textContent||button.title}));}
async function openGlobalSearch() {
  if(state.managementWorkspace)return;
  const ticket=++globalSearchTicket,scope=globalSearchScope();
  try {
    const {openRecordSearch,buildSearchActions,createSearchNavigator}=await(searchModulePromise ||= Promise.all([
      import('./assets/record-search.js?v=20261124.1'),import('./assets/global-search-actions.js'),import('./assets/search-navigation.js')
    ]).then(modules=>Object.assign({},...modules)));
    if(ticket!==globalSearchTicket||scope!==globalSearchScope())return;
    activeRecordSearchCleanup?.();
    const host=document.querySelector('#detail-modal-content'),visibleViews=globalSearchVisibleViews(),actions=buildSearchActions(state.user,visibleViews),authority=globalSearchAuthority();
    const headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken},visible=new Set(visibleViews.map(item=>item.view));
    const targets={contact:'contacts',company:'contacts',deal:'pipeline',pipeline:'pipeline',stage:'pipeline',task:'tasks',form:'forms',knowledge:'knowledge',campaign:'automations',cadence:'automations'};
    const read=async(path,options={})=>{
      if(authority!==globalSearchAuthority())throw Object.assign(Error('A empresa ou sessão mudou. Reabra a busca.'),{staleRequest:true});
      if(path.startsWith('/api/search?')&&!hasActiveCompany(state.user))return {results:[]};
      const response=await api(path,{...options,headers:{...headers,...options.headers},...(path.startsWith('/api/search?')?{fresh:true}:{})});
      return path.startsWith('/api/search?')?{...response,results:(response.results||[]).filter(item=>visible.has(targets[item.type]))}:response;
    };
    const navigator=createSearchNavigator({state,document,api:read,navigate,openModal,closeModals,getAuthority:globalSearchAuthority,getNavigationToken:()=>navigationToken,actions,
      openContactDetail,openDealDetail,openTaskModal,openNewDeal,openNewPipeline,openPipelineEditor,openManualConversation,openTextSizeSettings,escapeHtml,dateFromUtc,
      rememberCompany:id=>{try{localStorage.setItem(scopedPreference('contact-filters'),JSON.stringify({company:String(id)}));localStorage.setItem(scopedPreference('contact-browser'),JSON.stringify({q:'',scope:'all',page:1}));}catch{}},
      preparePipeline:({pipelineId,mode}={})=>{const key=scopedPreference('pipeline-filters');if(pipelineFilter.scope!==key)pipelineFilter={scope:key,status:'open',preset:'all',mode:'kanban',start:'',end:''};if(pipelineId)state.selectedPipelineId=pipelineId;if(mode)pipelineFilter.mode=mode;}
    });
    const handle=handler=>async(...args)=>{try{return await handler(...args);}catch(error){if(authority===globalSearchAuthority()&&document.querySelector('#detail-modal').hidden)toast('Não foi possível abrir o resultado',error.message,'error');else throw error;}};
    activeRecordSearchCleanup=openRecordSearch({host,api:read,escapeHtml,openModal,scopeKey:globalSearchScope,isOpen:()=>!document.querySelector('#detail-modal').hidden,views:actions,onClose:closeModals,
      onNavigate:handle(navigator.onNavigate),onAction:handle(navigator.onAction),onResult:handle(navigator.onResult)
    });
  }catch(error){searchModulePromise=null;if(scope===globalSearchScope())toast('Busca indisponível',error.message,'error');}
}
document.querySelector('#global-search').addEventListener('click',openGlobalSearch);
document.querySelector('#global-search').setAttribute('aria-label','Pesquisar no Atenva');
const searchShortcut=document.querySelector('#global-search kbd');if(searchShortcut)searchShortcut.textContent=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K';

bindKnowledgeFileInput(document.querySelector('#knowledge-form'),{getContext:()=>knowledgeFormContext});
document.querySelector('#knowledge-form').addEventListener('submit', async event => {
  event.preventDefault();const context=knowledgeFormContext;if(!context?.isCurrent())return;
  const form=event.currentTarget,button=form.querySelector('[type="submit"]');if(button?.disabled)return;const saveSequence=++knowledgeSaveSequence,current=()=>context.isCurrent()&&knowledgeFormContext===context&&saveSequence===knowledgeSaveSequence&&!document.querySelector('#knowledge-modal')?.hidden;if(button)button.disabled=true;
  try{
   const data=await prepareKnowledgeDraft(form,{api:context.api,isCurrent:current,context,values:new FormData(form)});if(!current())return;
   await context.api(data.id?`/api/knowledge/${data.id}`:'/api/knowledge',{method:data.id?'PUT':'POST',body:data});
   if(!current())return;knowledgeFormContext=null;closeModals();form.reset();toast('Conhecimento atualizado','Os próximos atendimentos deste número usarão estas orientações.');await renderKnowledge();
  }catch(error){if(current()&&!error.staleRequest)toast('Não foi possível salvar o conhecimento',error.message,'error');}
  finally{if(button&&saveSequence===knowledgeSaveSequence)button.disabled=false;}
});

document.querySelector('#task-form').addEventListener('submit',async event=>{
 event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type="submit"]');if(button?.disabled)return;const taskId=form.elements.task_id.value,scope=scopedPreference('task-save'),session=csrfToken,attempt={};form._saveAttempt=attempt;const current=()=>scope===scopedPreference('task-save')&&session===csrfToken&&form._saveAttempt===attempt&&!document.querySelector('#task-modal').hidden;if(button)button.disabled=true;
 try{const data=Object.fromEntries(new FormData(form));data.contact_id=data.contact_id?Number(data.contact_id):null;data.conversation_id=data.conversation_id?Number(data.conversation_id):null;data.deal_id=data.deal_id?Number(data.deal_id):null;data.assigned_to=Number(data.assigned_to);const due=new Date(`${data.due_date}T${data.due_time}`);if(!Number.isFinite(due.getTime()))throw new Error('Informe uma data e um horário válidos.');data.due_at=due.toISOString();delete data.due_date;delete data.due_time;delete data.task_id;
  const result=await api(taskId?`/api/tasks/${taskId}`:'/api/tasks',{method:taskId?'PATCH':'POST',body:data});if(!current())return;closeModals();toast(taskId?'Tarefa atualizada':'Tarefa criada',result.calendar_sync_warning||(result.deal_id?'A tarefa ficou vinculada ao negócio e à pessoa selecionada.':'A tarefa foi salva.'));await refreshTaskSurfaces();
 }catch(error){if(current())toast(taskId?'Não foi possível atualizar':'Não foi possível criar',error.message,'error');}
 finally{if(button&&form._saveAttempt===attempt)button.disabled=false;}
});

document.querySelector('#delete-task').addEventListener('click',async()=>{const id=document.querySelector('#task-form').elements.task_id.value;if(!id||!confirm('Excluir esta tarefa?'))return;try{await api(`/api/tasks/${id}`,{method:'DELETE'});closeModals();toast('Tarefa excluída','Ela também foi removida do Google Agenda, quando sincronizada.');await refreshTaskSurfaces();}catch(error){toast('Não foi possível excluir',error.message,'error');}});

document.querySelector('#pipeline-form').addEventListener('submit', async event => {
  event.preventDefault(); const form = event.currentTarget; const data = Object.fromEntries(new FormData(form)); data.stages=[...form.querySelectorAll('[data-stage-name]')].map(input=>input.value.trim());if(!data.stages.length||data.stages.some(name=>!name))return toast('Nome obrigatório','Preencha o nome de todas as etapas.','error');const button=form.querySelector('[type=submit]');button.disabled=true;
  try { const pipeline = await api('/api/pipelines', { method: 'POST', body: data }); state.pipelines = []; state.selectedPipelineId = pipeline.id; closeModals(); toast('Funil criado', 'O novo fluxo já está disponível.'); await renderPipeline(); }
  catch (error) { toast('Não foi possível criar', error.message, 'error'); }
  finally{button.disabled=false;}
});

document.querySelector('#deal-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget; const button = form.querySelector('[type=submit]'); const values = Object.fromEntries(new FormData(form));if(button.disabled)return;const scope=scopedPreference('deal-create'),session=csrfToken;
  const value = Number(values.value || 0);
  const body = { lead_source_id:values.deal_lead_source_id?Number(values.deal_lead_source_id):undefined,lead_temperature:values.deal_lead_temperature||null,title: values.title, contact_id: values.contact_id ? Number(values.contact_id) : null, contact: values.contact_id ? null : { first_name:values.contact_first_name, last_name:values.contact_last_name, name:`${values.contact_first_name||''} ${values.contact_last_name||''}`.trim(), phone:values.contact_phone, email:values.contact_email, social:values.contact_social, company:values.contact_company, company_phone:values.company_phone, company_email:values.company_email, company_socials:values.company_socials, company_website:values.company_website, source:(state.leadSources||[]).find(source=>source.id===Number(values.deal_lead_source_id))?.code, temperature:values.deal_lead_temperature||undefined, tags:values.contact_tags, segment:values.contact_segment, notes:values.contact_notes, client_type:values.client_type, budget:values.budget, payment_method:values.payment_method, objective:values.client_objective }, stage_id: Number(values.stage_id), value_cents: Math.round(value * 100), expected_close_at: values.expected_close_at || null };
  const signature=JSON.stringify(body);if(form.dataset.creationSignature!==signature){form.dataset.creationSignature=signature;form.dataset.creationKey=crypto.randomUUID();}const requestKey=form.dataset.creationKey;button.dataset.creationAttempt=requestKey;
  button.disabled = true; button.textContent = 'Criando…';
  try {
    const created=await api('/api/deals',{method:'POST',timeoutMs:90_000,headers:{'Idempotency-Key':requestKey},body});if(scope!==scopedPreference('deal-create')||session!==csrfToken||button.dataset.creationAttempt!==requestKey)return;delete form.dataset.creationKey;delete form.dataset.creationSignature;
    closeModals(); form.reset(); toast('Negócio criado','O novo card já está disponível no funil.'); await renderPipeline();
  } catch(error){if(scope===scopedPreference('deal-create')&&session===csrfToken&&button.dataset.creationAttempt===requestKey)toast('Não foi possível criar o negócio',error.message,'error');}
  finally{if(button.dataset.creationAttempt===requestKey){delete button.dataset.creationAttempt;button.disabled=false;button.textContent='Criar negócio';}}
});

document.querySelector('#edit-pipeline-form').addEventListener('submit', async event => {
  event.preventDefault(); const form=event.currentTarget; const button=form.querySelector('[type=submit]');
  const editor=form.__pipelineEditor,current=()=>editor&&form.__pipelineEditor===editor&&editor.ticket===pipelineEditorTicket&&editor.scope===scopedPreference('pipeline-editor')&&editor.context.isCurrent()&&state.selectedPipelineId===editor.pipelineId;
  if(!current())return toast('Reabra o funil','A conta ou o funil selecionado mudou. Reabra a edição para continuar.','error');
  const rows=[...document.querySelectorAll('#pipeline-stage-editor .pipeline-stage-row')];
  const stages=rows.map(row=>({id:row.dataset.stageId?Number(row.dataset.stageId):null,name:row.querySelector('[data-stage-name]').value.trim(),trigger_phrases:row.querySelector('[data-stage-triggers]').value.split(/[,;\n]/).map(value=>value.trim()).filter(Boolean)}));
  if(stages.some(stage=>!stage.name))return toast('Nome obrigatório','Preencha o nome de todas as etapas.','error');
  const name=form.elements.pipeline_name.value.trim();
  if(!name)return toast('Nome obrigatório','Preencha o nome do funil.','error');
  button.disabled=true;button.textContent='Salvando…';
  try{


    const updated=await editor.context.api(`/api/pipelines/${editor.pipelineId}/stages`,{method:'PUT',timeoutMs:90000,body:{name,stages,expected_uuid:editor.deletion?.uuid,expected_version:editor.deletion?.version}});
    if(!current())return;state.pipelines=state.pipelines.map(pipeline=>pipeline.id===editor.pipelineId?{...pipeline,name:updated.name}:pipeline);
    closeModals();toast('Funil atualizado','Nome e etapas foram salvos.');
    await renderPipeline().catch(error=>toast('Funil salvo','Não foi possível atualizar a visualização. Reabra a seção Funis.','error'));
  }
  catch(error){if(current()&&!error.staleRequest)toast('Não foi possível editar',error.message,'error');}
  finally{if(current()){button.disabled=false;button.textContent='Salvar funil';}}
});

bindLossReasonControls(document.querySelector('#loss-modal'));
document.querySelector('#loss-reason-select').addEventListener('change',event=>{const other=/^outros?$/i.test(event.target.selectedOptions[0]?.textContent.trim()||''),label=document.querySelector('#legacy-loss-details'),field=label.querySelector('textarea');label.hidden=!other;field.disabled=!other;field.required=other;});
document.querySelector('#loss-form').addEventListener('submit', async event => {
 event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type=submit]');if(button.disabled)return;const data=Object.fromEntries(new FormData(form)),context=lazyWorkspaceContext('pipeline');button.disabled=true;
 try{const body=await prepareWorkflowMutation(Number(data.deal_id),{status:'lost',lost_reason_id:Number(data.lost_reason_id),lost_reason_details:data.lost_reason_details,recovery_strategy:data.recovery_strategy});if(!context.isCurrent())return;const signature=JSON.stringify(body);if(form.dataset.lossRequestSignature!==signature){form.dataset.lossRequestKey=crypto.randomUUID();form.dataset.lossRequestSignature=signature;}await context.api(`/api/deals/${data.deal_id}`,{method:'PATCH',timeoutMs:90000,headers:{'Idempotency-Key':form.dataset.lossRequestKey},body});if(!context.isCurrent())return;delete form.dataset.lossRequestKey;delete form.dataset.lossRequestSignature;closeModals();toast('Perda registrada','O motivo foi registrado nas anotações do negócio.');await renderPipeline();}
 catch(error){if(context.isCurrent())toast('Não foi possível encerrar',error.message,'error');}
 finally{if(form.isConnected)button.disabled=false;}
});

document.querySelector('#dashboard-form').addEventListener('submit', async event => {
  event.preventDefault(); const cards = new FormData(event.currentTarget).getAll('cards');
  if (!cards.length) return toast('Escolha pelo menos um card', 'O dashboard precisa de um indicador.', 'error');
  state.dashboardPreferences = await api('/api/dashboard/preferences', { method: 'PUT', body: { cards } }); closeModals(); toast('Dashboard personalizado', 'Sua seleção foi salva.'); await renderOverview();
});

document.querySelector('#add-organization-button').addEventListener('click',async event=>{
 event.stopPropagation();
 if(state.managementWorkspace||!hasActiveCompany(state.user)||!['owner','admin'].includes(state.user.companyRole))return;
 if(state.view==='deal'&&dealWorkspaceController&&!dealWorkspaceController.canLeave())return;
 const source=state.user,session=csrfToken,headers={...companyRequestHeaders(),'X-CSRF-Token':session};
 const identity=()=>JSON.stringify([state.user?.id,state.user?.companyId,state.user?.companyRole,Boolean(state.managementWorkspace),csrfToken]);
 const initial=identity(),isCurrent=()=>initial===identity()&&state.user?.id===source.id;
 closeProfilePopover();
 try{
  const {openOrganizationCreate}=await import('./assets/company-organization-create.js');
  if(!isCurrent())return;
  openOrganizationCreate({host:document.querySelector('#detail-modal-content'),overlay:document.querySelector('#detail-modal'),api:(path,options)=>{
   if(!isCurrent())throw Object.assign(new Error('A organização foi alterada.'),{staleRequest:true});
   return api(path,{...options,headers});
  },isCurrent,open:()=>openModal('detail-modal'),close:closeModals,icon,toast,onCreated:async company=>{
   if(!isCurrent())return;
   toast('Organização criada',`${company.name} já está disponível no seu perfil.`);
   await loadCompanySwitcher(()=>api('/api/companies',{headers,fresh:true,dedupe:false}));
  },onOpen:activateMemberCompany});
 }catch(error){if(isCurrent())toast('Não foi possível abrir o cadastro',error.message,'error');}
});

document.querySelector('#new-company-button').addEventListener('click',async event=>{event.stopPropagation();document.querySelector('#profile-popover').hidden=true;await openClientOnboarding();});
document.querySelector('#company-form').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;try{await submitCompanyOnce(form,async()=>{const company=await api('/api/companies',{method:'POST',body:creationPayload(form,Object.fromEntries(new FormData(form)))});await api(`/api/companies/${company.id}/activate`,{method:'POST',body:{}});location.assign(company.access_url);});}catch(error){toast('Não foi possível criar',error.message,'error');}});
document.querySelector('#template-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('[type=submit]');button.disabled=true;try{await api('/api/message-templates',{method:'POST',body:Object.fromEntries(new FormData(event.currentTarget))});closeModals();toast('Modelo salvo','A mensagem já pode ser selecionada em uma campanha.');await renderCampaigns(state.selectedCampaignId);}catch(error){toast('Não foi possível salvar',error.message,'error');}finally{button.disabled=false;}});

let systemTourIndex=0,systemTourPaint=0;let activeTourTarget=null;let activeTourClickHandler=null;
const currentProductTour=()=>{const tour=companyProductTour(state.user?.companySlug,{version:productTourVersion,steps:systemTourSteps});return {...tour,steps:tour.steps.filter(step=>!isAgentKnowledgeView(step.view)||canAccessAgentKnowledge(state.user,step.view))};};
const tourPreference=key=>scopedPreference(`product-tour:${currentProductTour().version}:${key}`);
function clearTourTarget(){if(activeTourTarget&&activeTourClickHandler)activeTourTarget.removeEventListener('click',activeTourClickHandler,true);activeTourTarget?.classList.remove('tour-target');activeTourTarget=null;activeTourClickHandler=null;}
function stopSystemTour(completed=false){systemTourPaint++;const host=document.querySelector('#product-tour');host.hidden=true;clearTourTarget();if(completed){localStorage.setItem(tourPreference('complete'),'1');localStorage.setItem(tourPreference('index'),String(currentProductTour().steps.length));toast('Tour concluído','Você pode reabrir o tutorial quando quiser.');}}
function positionTour(target){
  const focus=document.querySelector('#product-tour-focus');const card=document.querySelector('#product-tour-card');const rect=target.getBoundingClientRect();
  const edge=16;const focusGap=10;const cardGap=18;const viewportWidth=document.documentElement.clientWidth;const viewportHeight=document.documentElement.clientHeight;
  const focusLeft=Math.max(6,rect.left-focusGap);const focusTop=Math.max(6,rect.top-focusGap);const focusRight=Math.min(viewportWidth-6,rect.right+focusGap);const focusBottom=Math.min(viewportHeight-6,rect.bottom+focusGap);
  focus.style.left=`${focusLeft}px`;focus.style.top=`${focusTop}px`;focus.style.width=`${Math.max(0,focusRight-focusLeft)}px`;focus.style.height=`${Math.max(0,focusBottom-focusTop)}px`;
  if(matchMedia('(max-width: 700px)').matches){card.style.left=`${edge}px`;card.style.top='auto';return;}
  const cardWidth=Math.min(card.offsetWidth||390,viewportWidth-edge*2);const cardHeight=Math.min(card.offsetHeight||260,viewportHeight-edge*2);
  const clamp=(value,min,max)=>Math.min(Math.max(value,min),Math.max(min,max));
  const candidates=[
    {space:viewportHeight-focusBottom,top:focusBottom+cardGap,left:clamp(rect.left,edge,viewportWidth-cardWidth-edge)},
    {space:focusTop,top:focusTop-cardHeight-cardGap,left:clamp(rect.left,edge,viewportWidth-cardWidth-edge)},
    {space:viewportWidth-focusRight,left:focusRight+cardGap,top:clamp(rect.top,edge,viewportHeight-cardHeight-edge)},
    {space:focusLeft,left:focusLeft-cardWidth-cardGap,top:clamp(rect.top,edge,viewportHeight-cardHeight-edge)}
  ];
  const fitting=candidates.find((candidate,index)=>candidate.space>=(index<2?cardHeight:cardWidth)+cardGap);
  const position=fitting||{left:viewportWidth-cardWidth-edge,top:viewportHeight-cardHeight-edge};
  card.style.left=`${clamp(position.left,edge,viewportWidth-cardWidth-edge)}px`;card.style.top=`${clamp(position.top,edge,viewportHeight-cardHeight-edge)}px`;
}
async function renderSystemTour(){
 const paint=++systemTourPaint,scope=tourPreference('index'),step=currentProductTour().steps[systemTourIndex];
 clearTourTarget();document.querySelector('#product-tour').hidden=true;
 if(state.view!==step.view)await navigate(step.view);
 if(state.view!==step.view){stopSystemTour();return;}
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 if(paint!==systemTourPaint||scope!==tourPreference('index'))return;
 const selected=document.querySelector(step.selector),target=selected||document.querySelector(`#view-${step.view}`);
 if(!target)return stopSystemTour();
 target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'});
 activeTourTarget=target;target.classList.add('tour-target');
 document.querySelector('#product-tour-title').textContent=step.title;
 document.querySelector('#product-tour-text').textContent=step.text;
 document.querySelector('#product-tour-instruction').textContent=selected?step.instruction:'Este recurso aparecerá quando houver dados, permissão ou uma integração conectada. Você pode continuar o tour.';
 document.querySelector('#product-tour-count').textContent=`PASSO ${systemTourIndex+1} DE ${currentProductTour().steps.length}`;
 document.querySelector('#system-tour-progress').style.width=`${(systemTourIndex+1)/currentProductTour().steps.length*100}%`;
 document.querySelector('#system-tour-prev').disabled=systemTourIndex===0;
 const next=document.querySelector('#system-tour-next');next.disabled=false;next.textContent=systemTourIndex===currentProductTour().steps.length-1?'Concluir ✓':'Próximo →';
 document.querySelector('#product-tour').hidden=false;positionTour(target);localStorage.setItem(scope,String(systemTourIndex));
}
function startSystemTour(){const saved=Number(localStorage.getItem(tourPreference('index'))||0);systemTourIndex=Number.isInteger(saved)&&saved>=0&&saved<currentProductTour().steps.length?saved:0;renderSystemTour();}
document.querySelector('#system-tour-button').addEventListener('click',startSystemTour);
document.querySelectorAll('[data-tour-exit]').forEach(button=>button.addEventListener('click',()=>stopSystemTour(false)));
document.querySelector('#system-tour-prev').addEventListener('click',()=>{systemTourIndex=Math.max(0,systemTourIndex-1);renderSystemTour();});
document.querySelector('#system-tour-next').addEventListener('click',()=>{if(systemTourIndex===currentProductTour().steps.length-1)return stopSystemTour(true);systemTourIndex++;renderSystemTour();});
addEventListener('resize',()=>{if(!document.querySelector('#product-tour').hidden&&activeTourTarget)positionTour(activeTourTarget);});
addEventListener('scroll',()=>{if(!document.querySelector('#product-tour').hidden&&activeTourTarget)positionTour(activeTourTarget);},{passive:true});

let activeInviteToken = '';

async function showInvitation(token) {
  clearPasswordRecovery();
  activeInviteToken = token;
  state.user = null;
  csrfToken = '';
  document.querySelector('#app-boot').hidden = true;
  document.querySelector('#app-shell').hidden = true;
  document.querySelector('#login-screen').hidden = false;
  document.querySelector('#login-form').hidden = true;
  const form = document.querySelector('#invite-accept-form');
  const errorBox = document.querySelector('#invite-error');
  form.hidden = false;
  errorBox.hidden = true;
  try {
    const invitation = await api(`/api/invitations/${encodeURIComponent(token)}`);
    const role = { master: 'Onboarding Manager Atenva', admin: 'Administrador', manager: 'Gestor', agent: 'Atendente' }[invitation.role] || invitation.role;
    form.querySelector('[name=email]').value = invitation.email;
    const password=form.querySelector('[name=password]'),name=form.querySelector('[name=name]');name.value=invitation.name||'';name.readOnly=invitation.existing_account;password.minLength=invitation.existing_account?1:10;password.autocomplete=invitation.existing_account?'current-password':'new-password';document.querySelector('#invite-password-label').textContent=invitation.existing_account?'Sua senha atual do Atenva':'Crie sua senha';document.querySelector('#invite-password-help').textContent=invitation.existing_account?'Seu login e sua senha continuam iguais. Ao aceitar, você adiciona este perfil à sua conta.':'Só você define a senha. O administrador não tem acesso a ela.';
    document.querySelector('#invite-description').textContent = `${invitation.inviter_name || 'A equipe Atenva'} convidou você para ${invitation.company_name} como ${role}.`;
    form.querySelector('[name=name]').focus();
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
    form.querySelector('[type=submit]').disabled = true;
  }
}

document.querySelector('#invite-accept-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget; const button = form.querySelector('[type=submit]'); const errorBox = document.querySelector('#invite-error');
  button.disabled = true; button.textContent = 'A criar seu acesso…'; errorBox.hidden = true;
  try {
    const data = Object.fromEntries(new FormData(form));
    const result = await api(`/api/invitations/${encodeURIComponent(activeInviteToken)}/accept`, { method: 'POST', body: { name: data.name, password: data.password } });
    history.replaceState({}, '', `${location.pathname}${location.hash}`);
    showLogin();
    document.querySelector('#login-form input[name=email]').value = result.email;
    document.querySelector('#login-form input[name=password]').focus();
    toast('Convite aceito', 'Seu acesso foi criado. Entre com a senha que você acabou de definir.');
  } catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; }
  finally { button.disabled = false; button.innerHTML = `Aceitar convite ${icon('arrow')}`; }
});

document.querySelector('#back-to-login').addEventListener('click', () => {
  history.replaceState({}, '', `${location.pathname}${location.hash}`);
  showLogin();
});

document.querySelector('#open-register')?.addEventListener('click',()=>{
  clearPasswordRecovery();
  document.querySelector('#login-form').hidden=true;document.querySelector('#register-form').hidden=false;
  document.querySelector('#register-error').hidden=true;document.querySelector('#register-form input[name=company_name]').focus();
});
document.querySelector('#register-back').addEventListener('click',()=>showLogin());
document.querySelector('#register-form').addEventListener('submit',async event=>{
  event.preventDefault();const form=event.currentTarget;const button=form.querySelector('[type=submit]');const errorBox=document.querySelector('#register-error');const data=Object.fromEntries(new FormData(form));
  errorBox.hidden=true;if(data.password!==data.password_confirmation){errorBox.textContent='As senhas não coincidem.';errorBox.hidden=false;return;}
  button.disabled=true;button.textContent='Criando seu ambiente…';
  try{const result=await api('/api/public/register',{method:'POST',body:data});await api('/api/auth/login',{method:'POST',body:{email:data.email,password:data.password,company_slug:result.company.slug}});location.assign(result.company.access_url);}
  catch(error){errorBox.textContent=error.message;errorBox.hidden=false;}
  finally{button.disabled=false;button.innerHTML=`Criar conta ${icon('arrow')}`;}
});

document.querySelector('#open-password-recovery').addEventListener('click',async()=>{
 if(state.user||document.querySelector('#login-form').hidden)return;
 clearPasswordRecovery();const scope=passwordRecoveryScope(),email=document.querySelector('#login-form input[name=email]').value;document.querySelector('#login-form input[name=password]').value='';
 try{const recovery=await getPasswordRecovery();if(scope===passwordRecoveryScope()&&!state.user)recovery.openForgot(email);}
 catch(error){if(scope===passwordRecoveryScope()){const box=document.querySelector('#login-error');box.textContent=error.message;box.hidden=false;}}
});

document.querySelector('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type=submit]');
  const errorBox = document.querySelector('#login-error');
  if(button.disabled||form.hidden)return;
  authScreenRevision++;const attempt=authScreenRevision,scope=passwordRecoveryScope();const success=document.querySelector('#login-success');if(success)success.hidden=true;
  button.disabled = true;
  button.textContent = 'A verificar…';
  errorBox.hidden = true;
  try {
    const loginBody = Object.fromEntries(new FormData(form));
    loginBody.company_slug = (state.managementWorkspace ? managementSlug() : entryProfile()?.slug) || '';
    // Creating a durable session may wait briefly for an in-flight database
    // write. Keep this single attempt alive beyond that reservation budget.
    const result = await api('/api/auth/login', { method: 'POST', body: loginBody, timeoutMs: 45_000 });
    if(scope!==passwordRecoveryScope()||form.hidden||state.user)return;
    if(result.passwordResetRequired===true){
      form.elements.password.value='';passwordVisibility.reset(form);
      try{const recovery=await getPasswordRecovery();if(scope===passwordRecoveryScope()&&!form.hidden&&!state.user)recovery.requireReset({email:loginBody.email,temporaryPassword:loginBody.password});}
      finally{loginBody.password='';}
      return;
    }
    csrfToken = result.csrfToken;
    state.user = result.user;
    await applyEntryProfile();
    if(authScreenRevision!==attempt||!state.user)return;
    startupRetryDelay=5_000;
    showApp(state.user);
    await navigate(rememberedWorkspaceView());
    // O tour continua disponível no cabeçalho, sem interromper o primeiro cadastro.
  } catch (error) {
    if(authScreenRevision===attempt&&!form.hidden){errorBox.textContent=error.message;errorBox.hidden=false;}
  } finally {
    button.disabled = false;
    button.innerHTML = `Entrar com segurança ${icon('arrow')}`;
  }
});

document.querySelectorAll('[data-profile-admin]').forEach(button=>button.addEventListener('click',async event=>{event.stopPropagation();document.querySelector('#profile-popover').hidden=true;await navigate('administration');}));
document.querySelector('#contact-support-button').addEventListener('click',async event=>{event.stopPropagation();closeProfilePopover();if(hasActiveCompany(state.user))await navigate('support');});
document.querySelector('#profile-menu-button').addEventListener('click', event => {
  event.stopPropagation();
  if (window.innerWidth > 820 && !state.sidebarExpanded) {
    setSidebarExpanded(true);
  }
  const popover = document.querySelector('#profile-popover');
  popover.hidden = !popover.hidden;
  event.currentTarget.setAttribute('aria-expanded', String(!popover.hidden));
  if(!popover.hidden)void loadCompanySwitcher(()=>api('/api/companies',{fresh:true,dedupe:false}),{background:true});
});
document.addEventListener('click', () => { document.querySelector('#profile-popover').hidden = true; document.querySelector('#profile-menu-button').setAttribute('aria-expanded','false'); });
async function endSession(event){
  event.stopPropagation();
  try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* A sessão local será encerrada mesmo se a rede falhar. */ }
  showLogin();
  toast('Sessão encerrada', 'Seu acesso foi terminado com segurança.');
}
document.querySelector('#logout-button').addEventListener('click',endSession);
document.querySelector('#sidebar-logout-button').addEventListener('click',endSession);

let startupRetryTimer=null;
let startupRetryDelay=5_000;
let startupRestricted=false;
const bootstrap=singleFlight(runBootstrap);
function scheduleStartupRetry() {
  clearTimeout(startupRetryTimer);
  startupRetryTimer=setTimeout(()=>{startupRetryTimer=null;if(document.querySelector('#app-boot').hidden)return;if(navigator.onLine!==false&&document.visibilityState!=='hidden')void bootstrap();else scheduleStartupRetry();},startupRetryDelay);
  startupRetryDelay=Math.min(60_000,startupRetryDelay*2);
}
function resumeStartup() {
  if(startupRestricted||state.user||document.querySelector('#app-boot').hidden||navigator.onLine===false||document.visibilityState==='hidden')return;
  clearTimeout(startupRetryTimer);startupRetryTimer=null;void bootstrap();
}
addEventListener('online',resumeStartup);
addEventListener('pageshow',resumeStartup);
document.addEventListener('visibilitychange',resumeStartup);
async function runBootstrap() {
  const initialAuthScope=typeof window==='undefined'?null:{revision:initialAuthRevision(window),origin:location.origin,route:location.pathname+location.search};
  const formRequest=!state.managementWorkspace&&location.pathname&&location.pathname!=='/'?fetch('/api/public/forms/resolve?path='+encodeURIComponent(location.pathname),{signal:AbortSignal.timeout(12000)}).catch(()=>null):null;
  const invitationToken = state.managementWorkspace?null:new URLSearchParams(location.search).get('invite');
  const boot=document.querySelector('#app-boot');const retry=document.querySelector('#retry-bootstrap');const bootMessage=document.querySelector('#app-boot-message');
  // Resolve the public route and verify the session together. A public form
  // still takes precedence; its unused session result cannot reject unhandled.
  const sessionRequest=invitationToken?null:recoverSession(timeoutMs=>api('/api/auth/me',{timeoutMs,headers:state.managementWorkspace?undefined:{'X-Atenva-Company':''}}),{onRetry:()=>{bootMessage.textContent='Reconectando automaticamente…';retry.hidden=false;}}).then(session=>({session}),error=>({error}));
  if(formRequest){const response=await formRequest;if(response?.ok){if(typeof window!=='undefined')discardInitialAuth(window);const link=await response.json();const {showPublicForm}=await import('./assets/forms.js');await showPublicForm(link.id);return;}}
  startupRestricted=false;
  document.querySelector('.app-boot-loader')?.removeAttribute('hidden');
  clearTimeout(startupRetryTimer);startupRetryTimer=null;
  if (invitationToken) {
    await showInvitation(invitationToken);
    return;
  }
  boot.hidden=false;retry.hidden=true;bootMessage.textContent='Abrindo seu ambiente…';
  try {
    let session;
    try {
      const result=await sessionRequest;if(result.error)throw result.error;session=result.session;
    } catch(error) {
      if(error.status!==401)throw error;
      showLogin();
      if(state.managementWorkspace)return;
      void api('/api/health',{timeoutMs:5_000}).then(health=>{
        if(health?.demo&&!state.user){document.querySelector('#login-form input[name=email]').value='ana@verdecrm.local';document.querySelector('#login-form input[name=password]').value='VerdeDemo!2026';document.querySelector('#demo-hint').hidden=false;}
      }).catch(()=>{});
      return;
    }
    csrfToken = session.csrfToken;
    state.user = session.user;
    await applyEntryProfile();
    startupRetryDelay=5_000;
    showApp(state.user);
    await navigate(rememberedWorkspaceView());
    if(state.managementWorkspace)return;
    const integrationParams=new URLSearchParams(location.search);if(['google','meta','google-ads','instagram'].includes(integrationParams.get('integration'))){const providerKey=integrationParams.get('integration');const provider=providerKey==='instagram'?'Instagram':providerKey==='google'?'Google Agenda':providerKey==='google-ads'?'Google Ads':'Meta';const ok=['connected','authorized'].includes(integrationParams.get('status'));const synced=integrationParams.get('synced')==='1';const items=Number(integrationParams.get('items')||0);if(ok){await navigate('meta');if(providerKey==='instagram'){const card=document.querySelector('.instagram-integration-card');if(card){for(const parent of [card.closest('.integration-provider-disclosure'),card])if(parent)parent.open=true;card.scrollIntoView({block:'center'});}}}toast(ok?`${provider} conectado`:`Falha ao conectar ${provider}`,ok?(providerKey==='instagram'?'Autorização recebida. Escolha a conta do Instagram para concluir a conexão.':synced?`Conexão concluída e dados atualizados automaticamente${items?` (${items} item${items===1?'':'s'})`:''}.`:`A conta foi conectada. ${integrationParams.get('message')||'A sincronização automática será repetida.'}`):integrationParams.get('message')||'Tente novamente pela área de Integrações.',ok?'success':'error');history.replaceState({},'',location.pathname+location.hash);}
  } catch (error) {
    if(error.staleRequest){
      if(error.initialAuthResume&&initialAuthScope&&!state.user&&!boot.hidden){
        // Resume after singleFlight has released the obsolete BFCache attempt.
        clearTimeout(startupRetryTimer);startupRetryTimer=setTimeout(()=>{startupRetryTimer=null;if(initialAuthScope.revision===initialAuthRevision(window)&&initialAuthScope.origin===location.origin&&initialAuthScope.route===location.pathname+location.search)resumeStartup();},0);
      }
      return;
    }
    if(error.sessionExpired||error.status===401){showLogin(error.message);return;}
    if (error.status === 403) { showLogin(error.message); return; }
    boot.hidden=false;retry.hidden=false;
    if(error.code==='DATA_SERVICE_RESTRICTED'){
      startupRestricted=true;
      bootMessage.textContent='O Atenva está temporariamente indisponível por um limite no serviço de dados. A administração precisa regularizar o serviço. Sua sessão foi mantida. Tente novamente após a liberação.';
      document.querySelector('.app-boot-loader')?.setAttribute('hidden','');
      return;
    }
    bootMessage.textContent=navigator.onLine===false?'Sem conexão. O Atenva voltará automaticamente quando a internet retornar.':'A conexão está instável. O Atenva está tentando reconectar automaticamente.';
    if(transientSessionError(error))scheduleStartupRetry();
    else bootMessage.textContent='Não foi possível abrir o ambiente. Tente novamente.';
  }
}

document.querySelector('#retry-bootstrap').addEventListener('click',bootstrap);

// Measure the actual header after wrapping, font changes and viewport resizing.
const topbar = document.querySelector('.topbar');
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--topbar-height', `${topbar.getBoundingClientRect().height}px`);
}).observe(topbar);

const publicFormRoute=location.pathname.match(/^\/f\/([a-f0-9-]{36})\/?$/);
const publicApprovalRoute=location.pathname.match(/^\/aprovar\/([A-Za-z0-9_-]{43})\/?$/);
if(publicApprovalRoute){const {showPublicContentApproval}=await import('./assets/content-approval.js');await showPublicContentApproval(publicApprovalRoute[1]);}
else if(publicFormRoute){const {showPublicForm}=await import('./assets/forms.js');await showPublicForm(publicFormRoute[1]);}else bootstrap();











let permissionRefreshPending=false;
async function refreshLevelPermissions(){
 if(!state.user||document.hidden||permissionRefreshPending)return;
 permissionRefreshPending=true;
 const user=state.user,session=csrfToken;
 try{
  const {permissions}=await api('/api/user/permissions',{fresh:true,suppressSessionExpiry:true});
  if(state.user!==user||session!==csrfToken)return;
  const previous=user.permissions||{};
  const entries=Object.entries(permissions);
  if(entries.length===Object.keys(previous).length&&entries.every(([key,value])=>previous[key]===value))return;
  user.permissions=permissions;
  recentViews.clear();
  applyPermissionControls(document,user);
  document.querySelectorAll('.nav-item').forEach(button=>{if(isAgentKnowledgeView(button.dataset.view))button.hidden=Boolean(state.managementWorkspace)||!canAccessAgentKnowledge(user,button.dataset.view);});
  document.querySelectorAll('.account-settings-only').forEach(element=>{element.hidden=Boolean(state.managementWorkspace)||!canOpenAccountSettings(user);});
  invalidateAgentChannelVisit();
  if((isAgentKnowledgeView(state.view)&&!canAccessAgentKnowledge(user,state.view))||(state.view==='administration'&&!canOpenAccountSettings(user))){
   closeModals();
   await navigate('overview',undefined,{force:true});
  }else if(isAgentKnowledgeView(state.view)||state.view==='administration'){
   await navigate(state.view,undefined,{force:true});
  }
 }catch{}finally{permissionRefreshPending=false;}
}
window.addEventListener('focus',()=>void refreshLevelPermissions());setInterval(()=>void refreshLevelPermissions(),30000);
observePermissionControls(document.querySelector('#app-shell'),()=>state.user);

async function openManualConversation(){if(!canUse(state.user,'conversations.create'))return;const dialog=document.createElement('dialog');dialog.className='task-types-dialog';dialog.innerHTML=`<header><h2>Nova conversa</h2><button type="button" data-close aria-label="Fechar">×</button></header><p>Informe o WhatsApp com DDI e DDD. Nenhuma mensagem será enviada ao criar a conversa.</p><form><label>Nome<input name="name" required minlength="2" maxlength="120" autocomplete="name"></label><label>WhatsApp<input name="phone" type="tel" required placeholder="55 11 99999-9999" autocomplete="tel"></label><p role="alert" data-error></p><button type="submit" class="primary-button">Criar conversa</button></form>`;document.body.append(dialog);dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.showModal();const scope=scopedPreference('conversation-create'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};dialog.querySelector('form').onsubmit=async event=>{event.preventDefault();const button=event.target.querySelector('[type=submit]');button.disabled=true;try{const created=await api('/api/conversations',{method:'POST',headers,body:Object.fromEntries(new FormData(event.target))});dialog.close();if(scope===scopedPreference('conversation-create')){state.inboxQuery='';state.inboxFolder='inbox';state.inboxFilter='all';await renderInbox(created.id);}}catch(error){dialog.querySelector('[data-error]').textContent=error.message;button.disabled=false;}};}

async function manageLeadSources({readOnly=false}={}){const scope=scopedPreference('lead-sources'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};const {openCompanyCatalog}=await import('./assets/company-catalog-editor.js');await openCompanyCatalog({title:'Canais de Origens',singular:'canal',description:'Configure os canais disponíveis nos negócios desta empresa.',defaultIcon:'flag',defaultColor:'#598176',permissions:Object.fromEntries(['create','edit','delete','reorder'].map(action=>[action,!readOnly&&canUse(state.user,`lead_sources.${action}`)])),isCurrent:()=>scope===scopedPreference('lead-sources'),onChange:()=>window.dispatchEvent(new Event('lead-sources-updated')),load:()=>api('/api/lead-sources',{fresh:true,headers}),mutate:(action,body)=>api(action==='order'?'/api/lead-sources/order':action==='create'?'/api/lead-sources':`/api/lead-sources/${body.id}`,{method:{order:'PUT',create:'POST',edit:'PATCH',delete:'DELETE'}[action],body,headers,timeoutMs:90_000})});}
async function manageLeadTracking(){try{const scope=scopedPreference('lead-tracking'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};const {openLeadTracking}=await import('./assets/lead-tracking-ui.js');await openLeadTracking({api:(path,options={})=>{if(scope!==scopedPreference('lead-tracking'))throw Error('A empresa ativa mudou. Reabra o rastreamento nos Relatórios.');return api(path,{...options,headers:{...headers,...options.headers}});},isCurrent:()=>scope===scopedPreference('lead-tracking')});}catch(error){toast('Não foi possível abrir o rastreamento',error.message,'error');}}


