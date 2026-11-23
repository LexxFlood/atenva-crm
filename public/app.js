import {inboxBusinessPill,openInboxBusiness,contactBusinessFields,originFilterOptions,createOriginCatalog} from './assets/inbox-business.js';
import {dealOriginDetails} from './assets/deal-origin.js';
import {dealPersonName,dealBusinessName,dealLeadFields,leadSourceOptions,temperatureOptions,bindDealLeadControls} from './assets/deal-lead-fields.js';
import { CONTENT_APPROVAL_COMPANY_SLUG } from './assets/content-approval-scope.js';
import {canUse} from './assets/role-permission-policy.js';
import {applyPermissionControls} from './assets/permission-controls.js';
import {lossReasonReport} from './assets/loss-reason-report.js';
import {padockIcons,companyProductTour} from './assets/padock-tour.js';
import {workspaceReadTimeouts,recoverWorkspaceRead} from './assets/workspace-read-recovery.js';
import {createWorkspaceBootstrapReads} from './assets/workspace-bootstrap.js';
import {taskActivityPresentation} from './assets/task-activity.js';
import {openRelatedTaskPanel} from './assets/related-tasks.js';
import {bindTaskLinks} from './assets/task-links.js';
import {bindMobileViewport} from './assets/mobile-viewport.js';
import {channelMetricHeading} from './assets/channel-card-icons.js';
import {systemTourSteps,productTourVersion} from './assets/product-tour.js';
import {createReportReads,animateMetrics as animateChannelMetrics} from './assets/meta-report-controls.js';
import {bindFunnelDropdown} from './assets/funnel-dropdown.js';
import {workspaceReadMaxAge,workspaceReadKey,mutationAffectedViews,workspaceWarmReads,workspaceWarmReadOptions,warmWorkspaceCode,createIdleCodeWarmup,createViewLoads} from './assets/workspace-performance.js';
import {decorateInsights,companyAvatar,bindCompanyAvatarFallbacks} from './assets/workspace-visuals.js';
import {bindTaskCellEditors} from './assets/task-cell-editor.js';
import {taskTable} from './assets/task-table.js';
import {defaultTaskTypes,taskDefinition,taskIcon,taskDeadlineRange,taskMatchesStatus,taskMatchesPeriod,normalizeTaskFilters} from './assets/task-policy.js';
import {taskWorkspaceControls,taskOwnerControl} from './assets/task-filters.js';
const loadTaskTypesEditor=()=>import('./assets/task-types-ui.js');
import {contactTypes,contactType} from './assets/contact-type-policy.js';
import {pipelinePeriod} from './assets/pipeline-tools.js';
import {bindOverviewLayout} from './assets/overview-layout.js';
import {overviewMetricSelection,overviewMetrics} from './assets/overview-layout-model.js';
import {overviewPresentationModels,insightPresentationModels} from './assets/dashboard-presentations.js';
import {insightFunnelOrientation} from './assets/insights-layout-model.js';
import {reportFunnelMarkup} from './assets/report-funnel.js';
import {responseDuration,responseTrendHtml} from './assets/response-trend.js';
import {overviewReportPeriods,reportPresetRange,selectedReportPeriod,validReportRange,reportPeriodOptions,bindReportPeriodFields,normalizeReportFilter} from './assets/report-periods.js';
import {linkifyMessageText} from './assets/message-links.js';
import {creationPayload,submitCompanyOnce} from './assets/company-creation.js';
import {createSidebarOrderController} from './assets/sidebar-order.js?v=20261113.1';
import {openInboxTagPopover,closeInboxTagPopover,warmInboxTagCatalog,tagSymbol,tagColor,tagStyle} from './assets/inbox-tags.js?v=20261113.2';
import {bindInboxActions} from './assets/inbox-actions.js?v=20261113.2';
import {bindMessageActions,messageExtras,messageToolsBar,messageSummary} from './assets/message-actions.js?v=20261112.7';
import {chatToolsHtml,bindChatTools,attachmentMessageHtml} from './assets/chat-tools.js?v=20261112.7';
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
let whatsAppOnboardingView;
import {readIntegrationSummary} from './assets/provider-status.js';
import { calendarRange, moveCalendar, renderCalendar, eventStyle, eventBounds, dateKey } from './calendar.js?v=20261110.3';
import { createRequestPool } from './request-pool.js?v=20261108.1';
import { dateFromUtc } from './date-utils.js';
import { bindSidebarHover } from './assets/sidebar.js?v=20261109.3';

bindMobileViewport();
const requestPool = createRequestPool();
const viewLoads=createViewLoads();
const conversationReads=createReadCache({ttl:20000,maxEntries:8});
let conversationPrefetches=0;
function conversationReadKey(id){const row=state.conversations.find(item=>Number(item.id)===Number(id));return `${scopedPreference('conversation-read')}:${id}:${row?.last_message_id||0}:${row?.mode||''}:${row?.status||''}`;}
function rememberConversation(conversation){conversationReads.put(conversationReadKey(conversation.id),structuredClone(conversation));}
function prefetchConversation(id){if(navigator.connection?.saveData||conversationPrefetches>=2||!state.user||state.view!=='inbox'||state.selectedConversation?.id===id)return;const scope=scopedPreference('conversation-read'),key=conversationReadKey(id);if(conversationReads.get(key))return;conversationPrefetches++;conversationReads.load(key,async()=>{const value=await api(`/api/conversations/${id}?message_limit=50`);if(scope!==scopedPreference('conversation-read'))throw Object.assign(new Error('Ambiente alterado.'),{staleRequest:true});return value;}).catch(()=>{}).finally(()=>conversationPrefetches--);}
function conversationMediaUrl(conversationId,messageId,{playback=false}={}){const slug=companyRequestHeaders()['X-Atenva-Company'];return `/api/conversations/${Number(conversationId)}/messages/${Number(messageId)}/media?binary=1&company=${encodeURIComponent(slug||'')}${playback?'&playback=1':''}`;}
const referenceReads = new Set(['/api/users', '/api/pipelines', '/api/pipeline-stages', '/api/dashboard/preferences', '/api/company/profile','/api/loss-reasons']);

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
let scheduledMessageHeartbeat = null;
let voicePlayersCleanup=null;
let voiceRecorderCleanup=null;
let chatMediaCleanup=null;
let chatToolsCleanup=null;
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
function pipelineWriteScope(){return `${scopedPreference('pipeline-write')}:${pipelineSession}`;}
function stopPipelineLive(){clearTimeout(pipelineLiveTimer);pipelineLiveTimer=null;}
function schedulePipelineLive(delay=pipelinePolling.delay()){stopPipelineLive();if(state.user&&state.view==='pipeline'&&!document.hidden&&navigator.onLine!==false)pipelineLiveTimer=setTimeout(refreshPipelineLive,delay);}

function stopInboxLive() { clearTimeout(inboxLiveTimer); inboxLiveTimer=null; }

function scheduleInboxLive(delay=inboxPolling.delay()) {
  stopInboxLive();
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
 const scope=scopedPreference('inbox-business'),businessApi=inboxTagApi();
 await openInboxBusiness({api:businessApi,item,isCurrent:()=>scope===scopedPreference('inbox-business')&&state.view==='inbox',canEdit:canUse(state.user,'deals.edit'),canChooseBusiness:canUse(state.user,'conversations.edit'),prepareStageChange:async values=>{const {prepareInboxStageChange}=await import('./assets/inbox-stage-transition.js');return prepareInboxStageChange({...values,api:businessApi,isCurrent:()=>scope===scopedPreference('inbox-business')&&state.view==='inbox',canOverride:canUse(state.user,'pipelines.override')});},onSaved:async updated=>{
  if(scope!==scopedPreference('inbox-business')||state.view!=='inbox')return;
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
   const fields=document.querySelector('#contact-business-fields');if(fields)fields.innerHTML=contactBusinessFields(selected);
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
  if(inboxLivePending||!state.user||state.view!=='inbox'||document.hidden||navigator.onLine===false){scheduleInboxLive();return;}
  const companyId=state.user.companyId;const requestId=state.inboxRequestId;
  const permissionSignature=()=>JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]);
  const scope=scopedPreference('inbox-live'),session=csrfToken,navigation=navigationToken,permissions=permissionSignature(),isCurrent=()=>state.view==='inbox'&&state.user?.companyId===companyId&&requestId===state.inboxRequestId&&scope===scopedPreference('inbox-live')&&session===csrfToken&&navigation===navigationToken&&permissions===permissionSignature()&&!document.hidden;
  const selectedId=state.selectedConversation?.id;
  const afterId=Math.max(0,...(state.selectedConversation?.messages||[]).map(message=>Number(message.id)||0));
  inboxLivePending=true;let retryDelay;
  try{
    const query=new URLSearchParams(selectedId?{conversation_id:String(selectedId),after_id:String(afterId)}:{});
    if(selectedId&&contactDetailsAreOpen())query.set('contact_details','1');
    query.set('list_delta','1');
    const listBaseVersion=state.inboxListVersion||'';if(listBaseVersion)query.set('list_version',listBaseVersion);
    const result=await api(`/api/inbox/updates?${query}`,{timeoutMs:12_000});
    if(!isCurrent())return;
    const listUpdate=mergeInboxListUpdate(state.conversations,state.inboxListVersion||'',result,listBaseVersion),listChanged=listUpdate.changed;
    if(listUpdate.valid)inboxPolling.success(listChanged||result.messages?.length>0);else if(listBaseVersion)retryDelay=1000;
    state.conversations=listUpdate.conversations;state.inboxListVersion=listUpdate.version;state.conversationsLoadedAt=listUpdate.valid?Date.now():0;syncInboxFunnelStages(result.funnel_stages);refreshInboxTags();
    const list=document.querySelector('#conversation-list');
    if(list){if(listChanged)updateInboxList(list,filteredInboxRows(),selectedId);else refreshInboxListClock(list);}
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
    for(const message of result.messages){if(message.id>(state.selectedConversation.inbox_preferences?.clear_before||0)&&!byId.has(message.id)){messages.push(message);byId.set(message.id,message);changed=true;const scroll=document.querySelector('#message-scroll');if(scroll&&!state.selectedConversation.message_filter&&!(state.selectedConversation.message_preferences?.hidden||[]).includes(message.id)){const atBottom=scroll.scrollHeight-scroll.clientHeight-scroll.scrollTop<100;scroll.insertAdjacentHTML('beforeend',renderMessage(message,state.selectedConversation));if(atBottom)scroll.scrollTop=scroll.scrollHeight;}}}
    Object.assign(state.selectedConversation,result.conversation,{messages});
    const header=document.querySelector('.chat-header'),profile=state.selectedConversation;
    if(header){const title=header.querySelector('.chat-header-copy strong');if(title)title.textContent=contactDisplayName(profile);const avatar=header.querySelector('.contact-avatar');if(avatar&&(avatar.getAttribute('aria-label')!==contactDisplayName(profile)||(avatar.querySelector('img')?.getAttribute('src')||'')!==(profile.profile_picture_url||'')))avatar.outerHTML=contactAvatar(profile);}
    syncContactSummary(profile);
    syncConversationMode();const businessFields=document.querySelector('#contact-business-fields');const businessKey=JSON.stringify([profile.business_deal_id,profile.commercial_type,profile.lead_source_id,profile.lead_source?.name,profile.lead_source?.color,profile.lead_source?.icon,profile.lead_temperature,profile.business?.title,profile.business?.pipeline_name,profile.business?.stage_name,profile.business?.currency,profile.business?.value_cents,profile.business?.score,profile.business?.owner_id,profile.business?.owner_name]);if(businessFields&&businessFields.dataset.businessKey!==businessKey&&!businessFields.contains(document.activeElement)){businessFields.innerHTML=contactBusinessFields(profile);businessFields.dataset.businessKey=businessKey;}const stageLabel=document.querySelector('[data-contact-stage]');if(stageLabel)stageLabel.textContent=state.selectedConversation.stage_name?`${state.selectedConversation.pipeline_name} · ${state.selectedConversation.stage_name}`:'Sem etapa no funil';
    if(document.hasFocus()&&state.selectedConversation.unread_count>0)acknowledgeInboxRead(state.selectedConversation);
    if(changed){messages.sort((a,b)=>dateFromUtc(a.created_at)-dateFromUtc(b.created_at)||Number(a.id)-Number(b.id));voicePlayersCleanup=bindVoicePlayers(document.querySelector('#view-inbox'));}

  }catch(error){
    if(!isCurrent())return;
    if(!error.staleRequest&&!error.sessionExpired)inboxPolling.failure(error.retryAfterMs);
    if(!error.staleRequest&&!error.sessionExpired&&state.view==='inbox'){const label=document.querySelector('[data-inbox-live]');if(label){label.textContent='Reconectando…';label.classList.add('is-offline');}}
  }finally{inboxLivePending=false;scheduleInboxLive(retryDelay);}
}

document.addEventListener('visibilitychange',()=>{if(document.hidden){stopInboxLive();stopPipelineLive();}else{scheduleInboxLive(0);schedulePipelineLive(0);}});
window.addEventListener('offline',()=>{stopInboxLive();stopPipelineLive();});
window.addEventListener('online',()=>{inboxPolling.activity();pipelinePolling.activity();scheduleInboxLive(0);schedulePipelineLive(0);});
for(const event of ['pointerdown','keydown'])document.addEventListener(event,()=>{if(state.view==='inbox'){inboxPolling.activity();if(!inboxLivePending)scheduleInboxLive();}else if(state.view==='pipeline'){pipelinePolling.activity();if(!pipelineLivePending)schedulePipelineLive();}},{passive:true});

function resetCompanyScopedState() {
  overviewLayoutController?.dispose?.();overviewLayoutController=null;overviewRenderVersion++;
  qualificationLayoutController?.destroy?.();qualificationLayoutController=null;qualificationRevenueController?.destroy?.();qualificationRevenueController=null;qualificationRequestVersion++;
  dealWorkspaceController?.close();dealWorkspaceController=null;state.activeDealId=null;if(state.view==='deal')state.view='pipeline';
  conversationPreviewCleanup?.();conversationPreviewCleanup=null;
  closeInboxTagPopover();sidebarOrderController?.close();
  const approvalPanel = document.querySelector('#view-content-approval');
  approvalPanel.querySelector('dialog')?.close();
  approvalPanel.replaceChildren();
  messageActionsCleanup?.();messageActionsCleanup=null;chatToolsCleanup?.();chatToolsCleanup=null;chatMediaCleanup?.();chatMediaCleanup=null;voiceRecorderCleanup?.();voiceRecorderCleanup=null;voicePlayersCleanup?.();voicePlayersCleanup=null;
  stopInboxLive();
  stopPipelineLive();pipelineSession++;pipelineLiveRevision++;pipelineOrderVersion='';pipelineLiveKey='';
  pendingTextByConversation.clear();
  requestPool.invalidate();conversationReads.clear();
  navigationToken += 1;
  invalidateViewData();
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
  state.invitations = [];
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

function entryProfile() {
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

async function applyEntryProfileBranding() {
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
  if (!profile.title) return;
  document.title = `${profile.title} · Atenva`;
  const title = document.querySelector('#login-title');
  const description = document.querySelector('#login-description');
  if (title) title.textContent = `Bem-vindo à ${profile.title}`;
  if (description) description.textContent = profile.description;
}

let csrfToken = '';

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

function icon(name) {
  if(name==='file')return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h5"/></svg>';
  if(name==='whatsapp')return `<svg viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">${icons.whatsapp}</svg>`;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${padockIcons[name] || icons[name] || icons.info}</svg>`;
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
  const slug = entryProfile()?.slug || state.user?.companySlug;
  return slug ? { 'X-Atenva-Company': slug } : {};
}

async function refreshSession() {
  if (!sessionRefreshPromise) {
    sessionRefreshPromise = recoverSession(timeoutMs => apiRequest('/api/auth/me', {timeoutMs, suppressSessionExpiry:true}), {timeouts:[20_000,35_000]})
      .then(payload => {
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
  if(method!=='GET'&&state.view==='pipeline'){const scope=pipelineWriteScope(),finish=pipelineWrites.start(scope);pipelineLiveRevision++;return apiRequest(path,options).finally(()=>{finish();if(scope===pipelineWriteScope())pipelineLiveRevision++;});}
  if (method !== 'GET' || options.signal || options.dedupe === false) return apiRequest(path, options);
  const headers = { ...companyRequestHeaders(), ...(options.headers || {}) };
  const history=path.match(/^\/api\/conversations\/(\d+)\?message_limit=50$/),row=history?state.conversations.find(item=>Number(item.id)===Number(history[1])):null;
  const version=row?[row.last_message_id,row.unread_count,row.mode]:null;
  const timeouts=workspaceReadTimeouts(path,options);
  const scope=JSON.stringify([scopedPreference('api-read'),state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]);
  const key = workspaceReadKey(path,{headers,scope,timeouts,suppressSessionExpiry:options.suppressSessionExpiry,version});
  return requestPool.read(key, signal => recoverWorkspaceRead(timeoutMs=>apiRequest(path,{...options,headers,signal,timeoutMs}),{timeouts,signal}), { maxAge: options.fresh ? 0 : Math.max(workspaceReadMaxAge(path),referenceReads.has(path)?15000:history?6000:0) });
}

async function apiRequest(path, options = {}) {
  const method = options.method || 'GET';
  if((method==='DELETE'&&/^\/api\/deals\/\d+$/.test(path))||(method==='POST'&&path==='/api/deals/bulk'&&options.body?.action==='delete'))options={...options,headers:{...options.headers,'Idempotency-Key':options.headers?.['Idempotency-Key']||crypto.randomUUID()}};
  if(method==='POST'&&path==='/api/deals/bulk'&&state.pipeline?.workflow_enabled&&['stage','won','lost'].includes(options.body?.action)&&!options.body.workflow_versions){const context=workflowContext(),{workflowBulkPrompt}=await import('./assets/pipeline-workflow.js'),values=await workflowBulkPrompt({count:options.body.ids.length,canOverride:canUse(state.user,'pipelines.override'),isCurrent:context.isCurrent});if(!values)throw new Error('Movimentação cancelada.');options={...options,headers:{...options.headers,'Idempotency-Key':crypto.randomUUID()},body:{...options.body,...values,workflow_versions:Object.fromEntries(options.body.ids.map(id=>{const deal=state.pipeline.deals.find(d=>d.id===id);return [id,`${deal.workflow_uuid}:${deal.workflow_version}`];}))}};}
  const workflowMutation=method==='PATCH'&&path.match(/^\/api\/deals\/(\d+)$/);
  if(workflowMutation&&options.body&&typeof options.body==='object'&&(options.body.stage_id||options.body.status)&&!options.body.workflow_expected_version){
    const prepared=await prepareWorkflowMutation(Number(workflowMutation[1]),options.body);options={...options,body:prepared,headers:{...options.headers,'Idempotency-Key':options.headers?.['Idempotency-Key']||crypto.randomUUID()}};
  }
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),Number(options.timeoutMs)||12_000);
  const {timeoutMs,dedupe,fresh,_authRetried=false,suppressSessionExpiry=false,...fetchOptions}=options;
  const signal = options.signal ? AbortSignal.any([controller.signal, options.signal]) : controller.signal;
  let response;
  let payload;
  try{response=await fetch(path, {
    ...fetchOptions,
    credentials:'same-origin',
    signal,
    headers: { 'Content-Type': 'application/json', ...companyRequestHeaders(), ...(csrfToken && !['GET', 'HEAD'].includes(method) ? { 'X-CSRF-Token': csrfToken } : {}), ...(options.headers || {}) },
    body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body
  });payload=await response.json().catch(()=>null);if(response.ok&&!payload)throw Object.assign(new Error('O servidor retornou uma resposta incompleta.'),{status:502});}catch(error){if(error.name==='AbortError' && !options.signal?.aborted){const timeoutError=new Error('A conexão demorou demais. Tente novamente.');timeoutError.status=408;throw timeoutError;}throw error;}finally{clearTimeout(timeout);}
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
  if (!response.ok) {
    const error = new Error(payload?.error || `Erro ${response.status}`);
    error.status = response.status;
    error.code = payload?.code;
    error.retryable = payload?.retryable;
    const retryAfter=response.headers.get('Retry-After');
    error.retryAfterMs=retryAfter?(Number.isFinite(Number(retryAfter))?Number(retryAfter)*1000:Math.max(0,Date.parse(retryAfter)-Date.now())):0;
    throw error;
  }
  if(!['GET','HEAD'].includes(method)){invalidateViewData(path);if(state.user&&/^\/api\/tasks(?:\/|$)/.test(path))queueMicrotask(()=>refreshNotifications(false));}
  return payload;
}

function showLogin(message = '') {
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
 if(!padockWorkspace){const {createPadockWorkspace}=await import('./assets/padock-workspace.js');padockWorkspace=createPadockWorkspace({api,toast,icon,navigate,getUser:()=>state.user,isCurrent:view=>state.view===view});}
 return padockWorkspace.render(view);
}

function syncCompanyAddress(user = state.user) {
  const slug = String(user?.companySlug || '');
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return;
  const profile = entryProfile();
  if (profile?.subdomain && profile.slug === slug) return;
  const path = `/${slug}`;
  if (location.pathname !== path) history.replaceState({}, '', `${path}${location.search}${location.hash}`);
}

function showApp(user) {
  inboxPolling.activity();
  state.user = user;
  const appScope=scopedPreference('app-session');
  const bootstrapIdentity=()=>JSON.stringify([scopedPreference('workspace-bootstrap'),csrfToken,state.user?.companySlug,state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]);
  const bootstrapScope=bootstrapIdentity();
  const startup=createWorkspaceBootstrapReads({load:()=>api('/api/workspace/bootstrap',{timeoutMs:20000}),userId:user.id,companyId:user.companyId,isCurrent:()=>state.user===user&&appScope===scopedPreference('app-session')&&bootstrapScope===bootstrapIdentity()});
  configurePadockNavigation(user);
  document.querySelector('[data-view="content-approval"]').hidden = user.companySlug !== CONTENT_APPROVAL_COMPANY_SLUG;
  syncCompanyAddress(user);
  applyCompanyBrand(user);
  document.querySelector('#app-boot').hidden = true;
  loadTextSizePreference();
  document.querySelector('#login-screen').hidden = true;
  document.querySelector('#app-shell').hidden = false;
  state.sidebarExpanded = false;
  applySidebarState();
  const role = user.isGeneralAdmin ? 'Administrador Geral' : user.isMaster ? 'Onboarding Manager' : { admin: 'Administrador', manager: 'Gestor', agent: 'Atendente' }[user.role] || user.role;
  document.querySelector('#profile-name').textContent=user.companyName||'Empresa';
  const companyIdentity=document.querySelector('#profile-company-avatar');companyIdentity.innerHTML=companyAvatar({name:user.companyName||'Empresa',logo_url:user.companyLogoUrl},escapeHtml);bindCompanyAvatarFallbacks(companyIdentity);
  document.querySelector('#sidebar-user-name').textContent = user.name;
  document.querySelector('#sidebar-user-role').textContent = role;
  document.querySelector('#sidebar-user-avatar').textContent = initials(user.name);
  document.querySelector('#profile-role').textContent = user.isMaster ? 'Central Atenva · todas as contas' : 'Perfil atual';
  document.querySelector('#profile-context-label').textContent = user.isMaster ? 'Central de clientes' : 'Perfil da empresa';
  document.querySelectorAll('.admin-only').forEach(element => { element.hidden = !(user.isMaster || user.role === 'admin' || ['owner','admin'].includes(user.companyRole)); });
  document.querySelector('#new-company-button').hidden = !user.isMaster;
  sidebarOrderController?.load(user,()=>startup.read('/api/user/preferences/sidebar-order'));
  applyPermissionControls(document,user);
  document.querySelector('#eyebrow').textContent = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }).format(new Date());
  loadCompanySwitcher(()=>startup.read('/api/companies'));
  startup.read('/api/agent/config').then(config=>{if(state.user!==user||appScope!==scopedPreference('app-session'))return;state.agentConfig=config;updateAgentNavigation(config);}).catch(()=>{});
  refreshNotifications(false,()=>startup.read('/api/notifications/summary'));
  void loadHealth(()=>startup.read('/api/notifications/summary'));
  clearInterval(scheduledMessageHeartbeat);
  scheduledMessageHeartbeat=null;
}

function updateAgentNavigation(config) {
 document.querySelector('#agent-nav-name').textContent=`Agente ${config.name}`;
 const badge=document.querySelector('[data-view="agent"] em');
 if(badge)badge.textContent=Number(config.autonomy_level)>0?'Habilitado':'Desativado';
}

function applyCompanyBrand(user=state.user){
  const root=document.documentElement;const primary=user?.companyPrimaryColor||'#103923';const accent=user?.companyAccentColor||'#a8ee32';
  root.style.setProperty('--green-950',primary);root.style.setProperty('--lime',accent);
  const defaultBrandSrc=(document.querySelector('link[data-default-brand]')||document.querySelector('link[rel="icon"]'))?.getAttribute?.('href')||'/assets/atenva-mark-green.png';
  const src=!user?.companyLogoUrl||['/assets/atenva-mark-green.png','/assets/atenva-mark-green.webp'].includes(user.companyLogoUrl)?defaultBrandSrc:user.companyLogoUrl;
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

async function loadCompanySwitcher(read=()=>api('/api/companies')) {
  try {
    const identity=`${state.user?.id}:${state.user?.companyId}`,companies=await read();
    if(identity!==`${state.user?.id}:${state.user?.companyId}`)return;
    state.companies=companies;
    const active = state.companies.find(company => Number(company.id) === Number(state.user?.companyId));
    if (active) {
      document.querySelector('#profile-name').textContent = active.name;
      const avatar=document.querySelector('#profile-company-avatar');avatar.innerHTML=companyAvatar(active,escapeHtml);bindCompanyAvatarFallbacks(avatar);
    }
    const host = document.querySelector('#company-switcher');
    host.innerHTML = `<small>Trocar perfil</small>${state.companies.map(company => `<button type="button" class="company-option ${Number(company.id) === Number(state.user?.companyId) ? 'active' : ''}" data-company-switch="${company.id}"><span class="company-switch-avatar">${companyAvatar(company,escapeHtml)}</span><strong>${escapeHtml(company.name)}</strong>${Number(company.id) === Number(state.user?.companyId) ? '<em>Atual</em>' : ''}</button>`).join('')}`;
    bindCompanyAvatarFallbacks(host);
    host.querySelectorAll('[data-company-switch]').forEach(button => button.addEventListener('click', async event => {
      event.stopPropagation();
      const companyId = Number(button.dataset.companySwitch);
      const company = state.companies.find(item => Number(item.id) === companyId);
      if (companyId === Number(state.user?.companyId)) {
        syncCompanyAddress(state.user);
        document.querySelector('#profile-popover').hidden = true;
        return;
      }
      if(state.view==='deal'&&dealWorkspaceController&&!dealWorkspaceController.canLeave())return;
      button.disabled = true;
      try {
        await api(`/api/companies/${companyId}/activate`, { method: 'POST', body: {} });
        if (company?.slug) syncCompanyAddress({companySlug:company.slug});
        const session = await api('/api/auth/me', { headers: { 'X-Atenva-Company': company?.slug || '' } });
        csrfToken = session.csrfToken;
        resetCompanyScopedState();
        showApp(session.user);
        await navigate(state.view || 'overview');
        document.querySelector('#profile-popover').hidden = true;
        toast('Perfil trocado', `Você está no perfil ${company?.name || 'selecionado'}.`);
      } catch (error) {
        toast('Não foi possível trocar o perfil', error.message, 'error');
        button.disabled = false;
      }
    }));
  }
  catch { /* perfis são opcionais para usuários sem permissão */ }
}

async function applyEntryProfile() {
  const profile = entryProfile();
  if (!state.user || !profile || profile.slug === state.user.companySlug) return;
  const companies = state.companies.length ? state.companies : await api('/api/companies');
  const target = profile ? companies.find(company => company.slug === profile.slug) : companies.find(company => Number(company.id) === Number(state.user.companyId));
  if (profile && !target) throw Object.assign(new Error('Você não possui acesso à empresa deste endereço.'), { status: 403 });
  if (!target || Number(target.id) === Number(state.user.companyId)) return;
  if(state.view==='deal'&&dealWorkspaceController&&!dealWorkspaceController.canLeave())return;
  await api(`/api/companies/${target.id}/activate`, { method: 'POST', body: {} });
  const session = await api('/api/auth/me', { headers: { 'X-Atenva-Company': target.slug } });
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
  const name = String(contact.channel==='instagram'?contact.name:(contact.whatsapp_profile_name||contact.name)||'').trim();
  if (/[\p{L}\p{N}]/u.test(name)) return name;
  const digits = String(contact.phone || '').replace(/\D/g, '');
  return digits ? `Contato • ${digits.slice(-4)}` : 'Contato do WhatsApp';
}
function contactAvatar(contact, className='conversation-avatar') {
  const name = contactDisplayName(contact || {});
  const identity = String(contact?.phone || contact?.id || name);
  const tone = [...identity].reduce((value, character) => (value * 31 + character.codePointAt(0)) % 6, 0);
  let image = '';
  try { const url = new URL(String(contact?.profile_picture_url || '')); if (url.protocol === 'https:' && !url.username && !url.password) image = url.href; } catch {}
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
  if (!amount) return 3;
  const normalized = Math.log1p(amount) / Math.log1p(Math.max(1, maximum));
  return Math.min(52, Math.max(10, 10 + normalized * 42));
}
function agentLabel(){ return state.agentConfig?.name || 'Atenva'; }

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
  if (!host.textContent.trim() && !host.querySelector('.skeleton')) host.innerHTML = '<div class="skeleton" style="height:120px"></div><div class="skeleton" style="height:280px;margin-top:14px"></div>';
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

let overviewLayoutController=null,overviewRenderVersion=0;
function overviewQuery(){
  if (!state.dashboardRange) {
    state.dashboardRange=reportPresetRange('last30');state.dashboardPeriod='last30';
  }
  return new URLSearchParams({...state.dashboardRange,include:'preferences'});
}
async function renderOverview() {
  const version=++overviewRenderVersion,scope=scopedPreference('overview-layout');
  const previous=overviewLayoutController,hadEdits=previous?.isDirty();
  if(previous){const ok=await previous.flush();if(version!==overviewRenderVersion||scope!==scopedPreference('overview-layout')||state.view!=='overview')return;if(!ok){if(state.dashboard?.range){state.dashboardRange={...state.dashboard.range};state.dashboardPeriod=selectedReportPeriod(state.dashboardRange,overviewReportPeriods,'custom');for(const [id,value]of [['dashboard-start',state.dashboardRange.start],['dashboard-end',state.dashboardRange.end],['dashboard-period',state.dashboardPeriod]]){const field=document.getElementById(id);if(field)field.value=value;}}return;}previous.dispose();if(overviewLayoutController===previous)overviewLayoutController=null;}
  setLoading('#view-overview');
  const query = overviewQuery();
  const dashboard=await api(`/api/dashboard?${query}`,hadEdits?{dedupe:false}:{});
  if(version!==overviewRenderVersion||scope!==scopedPreference('overview-layout')||state.view!=='overview')return;
  state.dashboard=dashboard;state.dashboardPreferences=dashboard.preferences;
  const { metrics, stages, recentActivities, tasks, conversations } = state.dashboard;
  document.querySelector('#nav-unread').textContent = metrics.unread_conversations;
  const cardDefinitions = {
    new_contacts: ['users', 'Novos leads', metrics.new_contacts, 'no período selecionado'],
    open_conversations: ['message', 'Conversas em andamento', metrics.open_conversations, `${metrics.handoffs} com atendimento humano`],
    unanswered_conversations: ['clock', 'Não respondidas', metrics.unanswered_conversations, 'aguardando sua equipe'],
    response_minutes: ['clock', 'Tempo médio de resposta', responseDuration(metrics.response_minutes), 'média por atendimento respondido'],
    pipeline_value: ['money', 'Valor dos funis', money(metrics.pipeline_value, true), 'negócios em acompanhamento']
  };
  const visibleCards=overviewMetricSelection(state.dashboardPreferences.cards),allCards=[...visibleCards,...overviewMetrics.filter(key=>!visibleCards.includes(key))];
  const maxTrend = Math.max(1, ...state.dashboard.trend.flatMap(item => [item.inbound, item.outbound]));
  document.querySelector('#view-overview').innerHTML = `
    <div class="section-head dashboard-head"><div><h2>Bom trabalho, ${escapeHtml((state.user?.name || 'Ana').split(' ')[0])}.</h2><p>Acompanhe o atendimento e os próximos passos da equipe.</p></div><div class="dashboard-actions"><label>Período<select id="dashboard-period">${overviewReportPeriods.map(([value,label])=>`<option value="${value}" ${value===selectedReportPeriod(state.dashboardRange,overviewReportPeriods,state.dashboardPeriod)?'selected':''}>${label}</option>`).join('')}</select></label><label>De <input id="dashboard-start" type="date" value="${state.dashboardRange.start}"></label><label>Até <input id="dashboard-end" type="date" value="${state.dashboardRange.end}"></label><button class="ghost-button" id="customize-dashboard">${icon('sliders')} Personalizar</button></div></div>
    <div class="metric-grid">
      ${allCards.map(key=>metricCard(key,...cardDefinitions[key],key===visibleCards.at(-1)).replace('data-metric=',`data-default-hidden="${!visibleCards.includes(key)}" data-metric=`)).join('')}
    </div>
    <div class="chart-grid">
      <div class="panel interactive-chart" data-chart-panel data-overview-section="traffic"><div class="panel-header"><div><h3>Volume de conversas</h3><span>Escala visual equilibrada; passe o mouse para ver os valores reais</span></div><div class="chart-tools"><div class="chart-legend"><i class="received"></i>Recebidas <i class="sent"></i>Enviadas</div><button class="icon-button" id="toggle-traffic-chart" title="Alternar gráfico">${icon(state.trafficChart === 'bars' ? 'pie' : 'chart')}</button><button class="icon-button" id="expand-traffic-chart" title="Visualizar gráfico maior">${icon('arrow')}</button></div></div>${state.trafficChart === 'bars' ? `<div class="bar-chart">${state.dashboard.trend.map(item => { const label=new Date(`${item.day}T12:00:00`).toLocaleDateString('pt-BR',{day:'2-digit',month:'short'}); const peak=Math.max(Number(item.inbound||0),Number(item.outbound||0))===maxTrend&&maxTrend>4; return `<div class="bar-group chart-hover-target ${peak?'is-peak':''}" tabindex="0" data-chart-tip="${label} · ${item.inbound} recebidas · ${item.outbound} enviadas" ${peak?`data-peak-label="Pico ${maxTrend}"`:''}><div class="bars"><i class="received" style="height:${robustBarHeight(item.inbound,maxTrend)}%"></i><i class="sent" style="height:${robustBarHeight(item.outbound,maxTrend)}%"></i></div><span>${label}</span></div>`;}).join('')}</div>` : trafficPie(state.dashboard.trend)}</div>
      <div class="panel" data-overview-section="funnel"><div class="panel-header"><div><h3>Funil de vendas</h3><span>Resumo das oportunidades que entraram nos funis</span></div><button class="link-button" data-view-link="pipeline">Ver funis completos →</button></div><div class="funnel visual-funnel">${stages.map(stage => `<div class="funnel-row chart-hover-target" tabindex="0" data-chart-tip="${escapeHtml(stage.name)} · ${stage.deal_count} negócio${stage.deal_count===1?'':'s'} · ${money(stage.value_cents)}"><label>${escapeHtml(stage.name)}</label><div class="funnel-track"><div class="funnel-fill" style="width:${Math.max(8, stages[0]?.deal_count ? stage.deal_count / stages[0].deal_count * 100 : 8)}%;background:${stage.color}"></div></div><b>${stage.deal_count}</b></div>`).join('')}</div></div>
    </div>
    <div class="overview-grid">
      <div>
        <div class="panel" data-overview-section="conversations" style="margin-bottom:17px">
          <div class="panel-header"><div><h3>Conversas em destaque</h3><span>Prioridade calculada pelo agente</span></div><button class="link-button" data-view-link="inbox">Abrir caixa de entrada</button></div>
          <div class="conversation-preview-list">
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
          <div class="panel-header"><div><h3>Próximas tarefas</h3><span>Criadas pela equipe e pela IA</span></div></div>
          <div class="task-list">${tasks.length ? tasks.map(task => `<div class="task-item"><button class="task-check" data-complete-task="${task.id}" aria-label="Concluir"></button><div><button type="button" class="link-button" data-overview-task="${task.id}">${escapeHtml(task.title)}</button><span>${escapeHtml(task.contact_name || 'Tarefa interna')} · ${escapeHtml(task.company || '')}</span></div><time>${relativeTime(task.due_at)}</time></div>`).join('') : '<div class="empty-state"><p>Nenhuma tarefa pendente.</p></div>'}</div>
        </div>
        <div class="panel" data-overview-section="activity">
          <div class="panel-header"><div><h3>Atividade recente</h3><span>Decisões e alterações</span></div></div>
          <div class="activity-list">${recentActivities.slice(0, 6).map(item => `<div class="activity-item">${item.contact_id ? contactAvatar({name:item.contact_name,phone:item.phone,profile_picture_url:item.profile_picture_url},'conversation-avatar activity-contact-avatar') : `<span class="activity-icon">${icon(item.actor_type === 'ai' ? 'spark' : 'check')}</span>`}<div><strong>${escapeHtml(item.contact_name ? contactDisplayName({name:item.contact_name,phone:item.phone}) : 'Sistema')}</strong><span>${escapeHtml(item.description)}</span></div><time>${relativeTime(item.created_at)}</time></div>`).join('')}</div>
        </div>
      </div>
    </div>`;
  const overviewScope=scopedPreference('overview-layout'),overviewHeaders={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};
  overviewLayoutController=bindOverviewLayout({root:document.querySelector('#view-overview'),layout:state.dashboardPreferences.layout||{},models:overviewPresentationModels(state.dashboard),isCurrent:()=>overviewScope===scopedPreference('overview-layout')&&state.view==='overview',onSave:async layout=>{await api('/api/dashboard/preferences',{method:'PUT',body:{layout},headers:overviewHeaders});if(overviewScope===scopedPreference('overview-layout')&&version===overviewRenderVersion&&state.dashboardPreferences)state.dashboardPreferences.layout=layout;},onError:message=>toast('Não foi possível salvar a personalização',message,'error')});
  bindViewLinks();
  bindPieTooltips(document.querySelector('#view-overview'));

  document.querySelector('#dashboard-start').addEventListener('change', updateDashboardRange);
  document.querySelector('#dashboard-end').addEventListener('change', updateDashboardRange);
  document.querySelector('#dashboard-period').addEventListener('change',event=>{const preset=event.currentTarget.value,range=reportPresetRange(preset);state.dashboardPeriod=preset;if(!range){document.querySelector('#dashboard-start').focus();return;}state.dashboardRange=range;void renderOverview();});
  document.querySelector('#customize-dashboard').addEventListener('click', openDashboardPreferences);
  document.querySelector('#toggle-traffic-chart').addEventListener('click',()=>{const modes=['default','line','pie','table'],current=overviewLayoutController.getPresentation('traffic');overviewLayoutController.setPresentation('traffic',modes[(modes.indexOf(current)+1)%modes.length]);});
  document.querySelector('#expand-traffic-chart').addEventListener('click', () => openChartPreview('Volume de conversas', document.querySelector('[data-chart-panel]')));
  document.querySelectorAll('[data-metric]').forEach(card => card.addEventListener('click', event => {if(overviewLayoutController?.isEditing()||event.target.closest('[data-resize-direction]'))return;openMetricSummary(card.dataset.metric, cardDefinitions[card.dataset.metric]);}));
  document.querySelectorAll('[data-metric]').forEach(card => card.addEventListener('keydown', event => { if (event.target===card&&!overviewLayoutController?.isEditing()&&(event.key==='Enter'||event.key===' ')) { event.preventDefault(); openMetricSummary(card.dataset.metric, cardDefinitions[card.dataset.metric]); } }));
  document.querySelectorAll('[data-overview-task]').forEach(button=>button.onclick=async()=>{try{const task=await api('/api/tasks/'+button.dataset.overviewTask);await openTaskModal(null,task);}catch(error){toast('Não foi possível abrir a tarefa',error.message,'error');}});
  document.querySelectorAll('[data-complete-task]').forEach(button => button.addEventListener('click', () => completeTask(button.dataset.completeTask)));
  document.querySelectorAll('[data-open-conversation]').forEach(button => button.addEventListener('click', () => navigate('inbox', Number(button.dataset.openConversation))));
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
  const descriptions = { new_contacts:'Leads adicionados no período selecionado. Contatos classificados como clientes, colaboradores, fornecedores, parceiros ou outros ficam fora da prospecção automática.',open_conversations:'Conversas abertas que ainda exigem acompanhamento.',unanswered_conversations:'Conversas cuja última mensagem veio do contato.',response_minutes:'Tempo médio até a primeira resposta da equipe.',pipeline_value:'Soma das oportunidades comerciais abertas.',won_deals:'Negócios marcados como ganhos.',active_leads:'Leads ativos em acompanhamento.',handoffs:'Conversas transferidas da IA para pessoas.',mqls:'Leads que atingiram os critérios de marketing.',sqls:'Leads prontos para abordagem comercial.' };
  const items=state.dashboard?.metricDetails?.[key]||[];
  const links={new_contacts:['contacts','Abrir contatos'],open_conversations:['inbox','Abrir conversas'],unanswered_conversations:['inbox','Ver não respondidas'],pipeline_value:['pipeline','Abrir funis']};
  const rows=items.map(item=>{const isPipeline=key==='pipeline_value';const primary=isPipeline?(item.contact_name||item.title):(item.name||item.contact_name||item.title||'Sem nome');const secondary=isPipeline?[item.title,item.stage_name].filter(Boolean).join(' · '):(item.company||item.stage_name||item.source||'');return `<button class="metric-detail-row ${isPipeline?'pipeline-summary-row':''}" type="button" ${item.id&&key.includes('conversations')?`data-open-metric-conversation="${item.id}"`:''}><span><strong>${escapeHtml(primary)}</strong><small>${escapeHtml(secondary)}</small></span><span>${isPipeline?`<strong class="metric-detail-money">${money(item.value_cents)}</strong>`:`<small>${escapeHtml(item.last_message||'')}</small>`}<time>${relativeTime(item.last_message_at||item.created_at)}</time></span></button>`;}).join('');
  const link=links[key];
  document.querySelector('#detail-modal-content').innerHTML = `<div class="modal-icon">${icon('trend')}</div><p class="overline">Resumo da métrica</p><h2>${escapeHtml(label)}</h2><div class="metric-detail-value">${value}</div><p>${escapeHtml(descriptions[key] || '')}</p>${rows?`<div class="metric-detail-list">${rows}</div>`:''}<div class="metric-insight">${icon('spark')}<span>${escapeHtml(change)}. Use o período do dashboard para recalcular esta leitura.</span></div>${link?`<div class="modal-actions"><button class="primary-button" data-metric-link="${link[0]}">${link[1]} →</button></div>`:''}`;
  openModal('detail-modal');
  document.querySelector('[data-metric-link]')?.addEventListener('click',event=>{closeModals();navigate(event.currentTarget.dataset.metricLink);});
  document.querySelectorAll('[data-open-metric-conversation]').forEach(button=>button.addEventListener('click',()=>{closeModals();navigate('inbox',Number(button.dataset.openMetricConversation));}));
}

async function openResponseTrend(){
 const scope=scopedPreference('response-trend'),range={...state.dashboardRange},content=document.querySelector('#detail-modal-content'),token=String(Date.now())+Math.random();content.dataset.responseRequest=token;
 const heading=`<div data-response-trend-heading><div class="modal-icon">${icon('clock')}</div><p class="overline">Evolução diária</p><h2>Tempo de resposta</h2><p>${escapeHtml(new Date(range.start+'T12:00:00').toLocaleDateString('pt-BR'))} a ${escapeHtml(new Date(range.end+'T12:00:00').toLocaleDateString('pt-BR'))}</p></div>`;
 content.innerHTML=heading+'<p role="status">Carregando a evolução diária…</p>';openModal('detail-modal');
 const load=async()=>{try{const data=await api(`/api/dashboard/response-trend?${new URLSearchParams(range)}`);if(scope!==scopedPreference('response-trend')||content.dataset.responseRequest!==token||!content.querySelector('[data-response-trend-heading]')||document.querySelector('#detail-modal').hidden)return;content.innerHTML=heading+responseTrendHtml(data);}catch(error){if(scope!==scopedPreference('response-trend')||content.dataset.responseRequest!==token||!content.querySelector('[data-response-trend-heading]')||document.querySelector('#detail-modal').hidden)return;content.innerHTML=heading+`<p role="alert">${escapeHtml(error.message)}</p><button type="button" class="ghost-button" data-retry-response>Tentar novamente</button>`;content.querySelector('[data-retry-response]').onclick=load;}};await load();
}

function metricCard(key, iconName, label, value, change, highlight = false) {
  return `<article class="metric-card ${highlight ? 'highlight' : ''}" data-metric="${key}" tabindex="0" role="button"><span class="metric-icon">${icon(iconName)}</span><span class="metric-label">${label}</span><div class="metric-row"><strong class="metric-value">${value}</strong><span class="metric-change">${change}</span></div></article>`;
}

function inboxLoadingRows() {
  return Array.from({ length: 7 }, () => '<div class="conversation-row-skeleton"><i></i><span><b></b><small></small></span></div>').join('');
}

let inboxResize=null,inboxSelectionDismissed=false,conversationPreviewCleanup=null;
const inboxBatches=createInboxBatches();
function inboxVisibleRows(items,selectedId){return inboxBatches.view(items,{selectedId,filterKey:JSON.stringify([scopedPreference('inbox-filters'),state.inboxQuery,state.inboxFilter,state.inboxTag,state.inboxOrigin,state.inboxFolder,state.inboxSelectedTags])});}
function inboxMoreMarkup(batch){return batch.total?`<div class="inbox-filter-empty inbox-load-more"><span role="status" aria-live="polite" data-inbox-count>Exibindo ${batch.shown} de ${batch.total} conversas${batch.extra?'. A conversa selecionada está incluída.':'.'}</span><button type="button" class="ghost-button" data-load-inbox ${batch.remaining?'':'hidden'}>Carregar mais conversas (${batch.remaining})</button></div>`:'';}
function updateInboxMore(list,batch){list.dataset.inboxRemaining=String(batch.remaining);let footer=list.querySelector('.inbox-load-more');if(!batch.total){footer?.remove();return;}if(!footer){const template=list.ownerDocument.createElement('template');template.innerHTML=inboxMoreMarkup(batch);footer=template.content.firstElementChild;list.append(footer);}const count=footer.querySelector('[data-inbox-count]'),text=`Exibindo ${batch.shown} de ${batch.total} conversas${batch.extra?'. A conversa selecionada está incluída.':'.'}`;if(count.textContent!==text)count.textContent=text;const button=footer.querySelector('[data-load-inbox]'),wasFocused=document.activeElement===button;button.textContent=`Carregar mais conversas (${batch.remaining})`;button.hidden=!batch.remaining;if(!batch.remaining&&wasFocused)[...list.querySelectorAll('[data-conversation]')].at(-1)?.focus({preventScroll:true});}
function loadMoreInboxRows(list){if(!list?.isConnected||state.view!=='inbox'||list.closest('.inbox-layout')?.dataset.inboxScope!==scopedPreference('inbox-filters')||!Number(list.dataset.inboxRemaining))return;inboxBatches.more();updateInboxList(list,filteredInboxRows(),state.selectedConversation?.id);}
function paintInbox(selectedId = null, options = {}) {
  const { listLoading = false, detailLoading = false } = options;
  const scope=scopedPreference('inbox-filters');if(state.inboxFilterScope!==scope){state.inboxFilterScope=scope;state.inboxFilter='all';state.inboxTag='';state.inboxQuery='';state.inboxOrigin='';state.inboxStages=[];state.inboxFolder='inbox';state.inboxSelectedTags=[];}
  const selected = Number(state.selectedConversation?.id) === Number(selectedId) ? state.selectedConversation : null;
  const host = document.querySelector('#view-inbox');
  if (!host) return;
  const oldComposer=host.querySelector('#message-form'),oldText=oldComposer?.querySelector('textarea'),wasTyping=oldText===document.activeElement;
  if(oldComposer?.dataset.draftKey&&oldText)messageDrafts.set(oldComposer.dataset.draftKey,{value:oldText.value,start:oldText.selectionStart,end:oldText.selectionEnd});
  const layout=host.querySelector('.inbox-layout'),preserveList=Boolean(layout&&layout.dataset.inboxScope===scope&&!listLoading&&!layout.classList.contains('inbox-loading')),items=filteredInboxRows(),batch=inboxVisibleRows(items,selectedId);
  const layoutClass=`inbox-layout ${selectedId ? 'chat-open' : 'list-open'} ${listLoading ? 'inbox-loading' : ''} ${contactDetailsAreOpen() ? '' : 'details-hidden'}`;
  const detailMarkup=`${selected ? renderChat(selected) : detailLoading ? '<section class="chat-column chat-loading"><div class="chat-loading-header"><i></i><span><b></b><small></small></span></div><div class="chat-loading-body"><span></span><span></span><span></span></div></section>' : '<div class="empty-state inbox-empty"><h3>Selecione uma conversa</h3><p>Escolha um contato para abrir o atendimento.</p></div>'}${selected ? renderContactDetail(selected) : ''}`;
  const markup = preserveList?detailMarkup:`
    <div data-inbox-scope="${escapeHtml(scope)}" class="${layoutClass}">
      <aside class="conversation-column">
        <div class="conversation-tools"><div class="conversation-tools-heading"><div><strong>Caixa de entrada</strong><span>${listLoading ? 'Carregando contatos…' : `${state.conversations.length} contatos`}</span></div><span class="whatsapp-channel-badge">${icon('whatsapp')} ${state.conversations.some(c=>c.channel==='instagram')?'WhatsApp e Instagram':'WhatsApp'}</span></div><button type="button" class="ghost-button new-manual-conversation" id="new-manual-conversation" data-permission="conversations.create">${icon('plus')} Nova conversa</button><div class="inbox-search">${icon('search')}<input id="conversation-search" value="${escapeHtml(state.inboxQuery)}" placeholder="Pesquisar ou iniciar nova conversa" ${listLoading ? 'disabled' : ''} /></div><div class="inbox-filters"><button class="filter-chip ${state.inboxFilter==='all'?'active':''}" data-filter="all" aria-pressed="${state.inboxFilter==='all'}">Todas</button><button class="filter-chip ${state.inboxFilter==='unread'?'active':''}" data-filter="unread" aria-pressed="${state.inboxFilter==='unread'}">Não lidas</button><label class="inbox-origin-filter"><select id="inbox-origin-filter" aria-label="Filtrar conversas por origem"><option value="">Todas as origens</option></select></label></div><label class="inbox-folder-label">Lista<select id="inbox-folder">${[['inbox','Caixa de entrada'],['favorites','Favoritas'],['archived','Arquivadas'],['hidden','Ocultas para mim']].map(([value,label])=>`<option value="${value}" ${(state.inboxFolder||'inbox')===value?'selected':''}>${label}</option>`).join('')}</select></label></div>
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
  bindInbox({bindList:!preserveList});
  if(preserveList)inboxResize?.reflow();
  else {inboxResize?.destroy();const resizeScope=scopedPreference('inbox-width');inboxResize=bindInboxResize({root:host.querySelector('.inbox-layout'),key:resizeScope,isCurrent:()=>resizeScope===scopedPreference('inbox-width')});}
  const composer=host.querySelector('#message-form'),textarea=composer?.querySelector('textarea'),saved=selectedId?messageDrafts.get(draftKey(selectedId)):null;
  if(composer)composer.dataset.draftKey=draftKey(selectedId);if(textarea&&saved){textarea.value=saved.value;if(wasTyping&&oldComposer?.dataset.draftKey===composer.dataset.draftKey){textarea.focus({preventScroll:true});textarea.setSelectionRange(saved.start,saved.end);}}
  updateReplyPreview();
  const live=document.createElement('small');live.dataset.inboxLive='';live.className='inbox-live-state';live.textContent='Atualização automática';if(!host.querySelector('[data-inbox-live]'))host.querySelector('.conversation-tools-heading')?.append(live);

}

const inboxReadRequests=new Map();
function acknowledgeInboxRead(conversation){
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
  event.preventDefault();event.stopImmediatePropagation();dismissInboxConversation();
},true);

function selectInboxConversation(id){if(state.selectedConversation?.id===id&&document.querySelector('#message-form')&&!document.querySelector('#view-inbox .chat-column[aria-busy="true"]')){acknowledgeInboxRead(state.selectedConversation);document.querySelector('#message-form textarea')?.focus({preventScroll:true});return;}if(state.selectedConversation)rememberConversation(state.selectedConversation);renderInbox(id);}

async function renderInbox(preselectedId) {
  if(!state.user||state.view!=='inbox')return;
  if(preselectedId)inboxSelectionDismissed=false;
  const requestId = ++state.inboxRequestId;
  const permissionSignature=()=>JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]);
  const scope=scopedPreference('inbox-load'),session=csrfToken,navigation=navigationToken,permissions=permissionSignature(),isCurrent=()=>requestId===state.inboxRequestId&&state.view==='inbox'&&scope===scopedPreference('inbox-load')&&session===csrfToken&&navigation===navigationToken&&permissions===permissionSignature();
  const mobile = window.matchMedia('(max-width: 820px)').matches;
  const listIsFresh = state.conversations.length && Date.now() - state.conversationsLoadedAt < 30000;
  let selectedId = preselectedId || (!mobile&&!inboxSelectionDismissed ? state.selectedConversation?.id || state.conversations[0]?.id : null);

  const warm=selectedId?conversationReads.get(conversationReadKey(selectedId)):null;
  if(warm){state.selectedConversation=structuredClone(warm);paintInbox(selectedId);}
  const currentChat=document.querySelector('#view-inbox .chat-column');
  const keepChat=Boolean(!warm&&currentChat&&state.selectedConversation&&selectedId);
  if(keepChat){currentChat.inert=true;currentChat.setAttribute('aria-busy','true');}
  else if(!warm)paintInbox(selectedId, { listLoading: !state.conversations.length, detailLoading: Boolean(selectedId && Number(state.selectedConversation?.id) !== Number(selectedId)) });

  let loadedConversation=null;
  if (!listIsFresh) {
    try {
      const query=new URLSearchParams(selectedId?{conversation_id:String(selectedId)}:{open_first:mobile||inboxSelectionDismissed?'0':'1'});
      query.set('list_delta','1');
      const bootstrap=await api(`/api/inbox/bootstrap?${query}`);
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
  if(!listIsFresh&&!keepChat&&!warm&&!loadedConversation)paintInbox(selectedId, { detailLoading: Boolean(selectedId && !cached) });

  if (!selectedId) return;

  try {
    const conversation=loadedConversation||await conversationReads.load(conversationReadKey(selectedId),()=>api(`/api/conversations/${selectedId}?message_limit=50`,warm?{dedupe:false}:{}),{force:Boolean(warm)});
    if(!isCurrent())return;
    const unchanged=warm&&JSON.stringify(state.selectedConversation)===JSON.stringify(conversation);
    state.selectedConversation = conversation;rememberConversation(conversation);
    if(!unchanged)paintInbox(selectedId);
    acknowledgeInboxRead(conversation);
  } catch (error) {
    if(!isCurrent())return;
    if(keepChat){currentChat.inert=false;currentChat.removeAttribute('aria-busy');}else paintInbox(null);
    toast('Não foi possível abrir a conversa', error.message, 'error');
  }
}

async function previewInboxConversation(item){
 const scope=scopedPreference('conversation-preview'),current=()=>state.view==='inbox'&&scope===scopedPreference('conversation-preview');
 const {openConversationPreview}=await import('./assets/conversation-preview.js');if(!current())return;
 conversationPreviewCleanup?.();
 conversationPreviewCleanup=openConversationPreview({item:{...item,name:contactDisplayName(item)},api:inboxTagApi(),isCurrent:current,onOpen:selectInboxConversation,renderHistory:conversation=>conversationHistory(conversation,true),escapeHtml,avatar:contactAvatar,icon,restoreFocus:()=>document.querySelector(`[data-inbox-row="${Number(item.id)}"] [data-inbox-menu]`)?.focus({preventScroll:true}),bindMedia:(root,conversation,isCurrent)=>bindChatMedia({root,scope,conversationId:conversation.id,api:inboxTagApi(),mediaUrl:conversationMediaUrl,isCurrent}),bindPlayers:bindVoicePlayers});
}

function bindInboxList(list){if(!list)return;if(!list.dataset.businessBound){list.dataset.businessBound='1';list.addEventListener('click',event=>{const more=event.target.closest('[data-load-inbox]');if(more){event.preventDefault();loadMoreInboxRows(list);return;}const business=event.target.closest('[data-edit-business]');if(business){event.preventDefault();event.stopPropagation();const item=state.conversations.find(c=>c.id===Number(business.dataset.editBusiness));if(item)void editInboxBusiness(item);return;}const button=event.target.closest('[data-conversation]');if(button)selectInboxConversation(Number(button.dataset.conversation));});const prefetch=event=>{const button=event.target.closest('[data-conversation]');if(button&&!button.contains(event.relatedTarget))prefetchConversation(Number(button.dataset.conversation));};list.addEventListener('pointerover',prefetch,{passive:true});list.addEventListener('focusin',prefetch);let scheduled=false;list.addEventListener('scroll',()=>{if(scheduled||!Number(list.dataset.inboxRemaining)||list.scrollHeight-list.clientHeight-list.scrollTop>240)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;if(list.scrollHeight-list.clientHeight-list.scrollTop<=240)loadMoreInboxRows(list);});},{passive:true});}const scope=scopedPreference('inbox-tags');bindInboxActions({can:permission=>canUse(state.user,permission),list,onBusiness:editInboxBusiness,onPreview:previewInboxConversation,api:inboxTagApi(),scope,getItems:()=>state.conversations,onError:message=>toast('Não foi possível concluir',message,'error'),isCurrent:()=>state.view==='inbox'&&scope===scopedPreference('inbox-tags'),onChange:refreshInboxTagData});}

function inboxRowRevision(item){return JSON.stringify([agentLabel(),relativeTime(item.last_message_at),item.inbox_preferences?.muted_until==='forever'||Date.parse(item.inbox_preferences?.muted_until)>Date.now()]);}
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
function conversationRow(c,selectedId){
  return `<div class="conversation-row ${c.id === selectedId ? 'active' : ''}" data-inbox-row="${c.id}"><button type="button" class="conversation-open" data-conversation="${c.id}">
    ${contactAvatar(c)}
    <span class="inbox-row-preview"><strong>${escapeHtml(contactDisplayName(c))}</strong><p>${c.last_sender === 'ai' ? `${escapeHtml(agentLabel())}: ` : ''}${escapeHtml(String(c.last_message==='[Áudio enviado pelo atendente]'?'Mensagem de voz':c.last_message || '').replace(/^\*([^*\r\n]{1,101}:)\*\n\n/,'$1 '))}</p>${inboxFunnelPositionHtml(c)}</span>
    <span class="conversation-meta"><time data-inbox-time="${escapeHtml(c.last_message_at||'')}">${relativeTime(c.last_message_at)}</time><span class="inbox-row-flags">${c.inbox_preferences?.pinned?'📌':''}${c.inbox_preferences?.favorite?'★':''}${c.inbox_preferences?.muted_until?`<span data-inbox-muted-until="${escapeHtml(c.inbox_preferences.muted_until)}">${c.inbox_preferences.muted_until==='forever'||Date.parse(c.inbox_preferences.muted_until)>Date.now()?'🔕':''}</span>`:''}${c.inbox_blocked?'⊘':''}</span>${c.unread_count ? `<b class="unread">${c.unread_count}</b>` : ''}</span></button>${inboxBusinessPill(c)}<button type="button" class="inbox-row-menu" data-inbox-menu aria-label="Opções da conversa com ${escapeHtml(contactDisplayName(c))}" aria-haspopup="menu" aria-expanded="false">⌄</button>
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
    if(scroll){const height=scroll.scrollHeight,top=scroll.scrollTop;olderMessageRequest=null;const oldIds=new Set([...scroll.querySelectorAll('[data-message-id]')].map(node=>Number(node.dataset.messageId)));scroll.querySelector('.older-messages')?.remove();const previous={...current,messages:result.messages.filter(message=>!oldIds.has(Number(message.id)))};scroll.insertAdjacentHTML('afterbegin',conversationHistory(previous));voicePlayersCleanup=bindVoicePlayers(document.querySelector('#view-inbox'));scroll.scrollTop=top+scroll.scrollHeight-height;}
  }catch(error){if(state.user?.companyId===company&&scope===scopedPreference('history')&&inboxVersion===state.inboxRequestId&&state.selectedConversation?.id===conversation.id)toast('Histórico não carregado',error.message,'error');}
  finally{
    if(olderMessageRequest===request)olderMessageRequest=null;
    if(state.user?.companyId===company&&scope===scopedPreference('history')&&inboxVersion===state.inboxRequestId&&state.selectedConversation?.id===conversation.id){const retry=document.querySelector('[data-load-older]');if(retry){retry.disabled=false;retry.textContent='Carregar mensagens anteriores';}}
  }
}

function renderChat(c) {
  return `<section class="chat-column">
    <header class="chat-header"><button class="back-to-list" id="back-to-list" aria-label="Voltar para conversas">${icon('chevron')}</button>${contactAvatar(c)}<div class="chat-header-copy"><strong>${escapeHtml(contactDisplayName(c))}</strong><span>${c.channel==='instagram'?'Instagram · Atendimento humano':c.mode === 'human' ? 'Atendimento humano' : c.mode === 'copilot' ? 'IA em modo copiloto' : `${escapeHtml(agentLabel())} está atendendo`}</span></div><div class="chat-header-actions"><button title="Agendar follow-up ou lembrete" id="schedule-conversation" ${canUse(state.user,'conversations.edit')?'':'disabled'}>${icon('calendar')}<span>Agendar</span></button><button title="Ligar para o contato" aria-label="Ligar para o contato">${icon('phone')}</button><button title="Informações do contato" aria-label="${contactDetailsAreOpen() ? 'Fechar informações do contato' : 'Abrir informações do contato'}" id="toggle-details" type="button" aria-controls="contact-detail" aria-expanded="${contactDetailsAreOpen()}" >${icon('contact')}</button><button id="close-conversation-view" type="button" title="Sair da conversa (Esc)" aria-label="Sair da conversa" aria-keyshortcuts="Escape">${icon('x')}</button></div></header>
    ${messageToolsBar(c)}<div class="messages" id="message-scroll">${conversationHistory(c)}</div>
    <form class="chat-composer" id="message-form"><div class="composer-toolbar"><div class="composer-settings"><button type="button" class="message-signature-button" id="edit-message-signature" title="Definir o nome do atendente na assinatura">Assinatura do atendente</button><button type="button" id="conversation-ai-switch" role="switch" aria-checked="${c.mode==='autopilot'}" title="Permitir ou pausar as respostas automáticas da IA somente nesta conversa"><span class="ai-switch-track"></span><span>IA ${c.mode==='autopilot'?(c.agent_available===false?'permitida':'ligada'):'desligada'}</span></button></div><div class="mode-banner">${icon(c.mode === 'human' ? 'users' : 'spark')} ${c.mode === 'human' ? 'Você assumiu esta conversa' : 'Ao responder, a conversa passa para atendimento humano'}</div></div><div id="reply-preview" hidden></div><div class="composer-box"><div class="composer-leading"><button type="button" id="toggle-emoji" title="Emoji" aria-label="Escolher emoji" aria-expanded="false">${icon('smile')}</button>${chatToolsHtml()}<button type="button" id="toggle-attachments" title="Anexar" aria-label="Anexar arquivo" aria-expanded="false" aria-controls="attachment-menu">${icon('paperclip')}</button></div><textarea name="content" rows="1" placeholder="Digite uma mensagem" required></textarea><div class="composer-actions"><button type="button" id="record-audio" title="Gravar áudio" aria-label="Gravar áudio">${icon('mic')}</button><span class="recording-status" id="recording-status"></span><button type="submit" class="send-button" title="Enviar mensagem" aria-label="Enviar mensagem"><span>Enviar</span>${icon('send')}</button></div></div></form>
  </section>`;
}

function messageDeliveryStatus(message){
 if(message.status==='pending')return '<span class="message-delivery pending" role="status">◷ Enviando…</span>';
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
  const ai = message.sender_type === 'ai';
  return `<div data-message-id="${escapeHtml(message.id)}" class="message ${outbound ? 'outbound' : ''} ${ai ? 'ai' : ''}">
    ${outbound ? `<span class="avatar ${ai ? '' : 'avatar-dark'}">${ai ? 'IA' : message.sender_avatar || 'AM'}</span>` : contactAvatar(conversation, 'avatar')}
    <div class="message-bubble">${readOnly?'':`<button type="button" class="message-menu-trigger" data-message-menu="${escapeHtml(message.id)}" aria-label="Abrir ações da mensagem" aria-expanded="false">⌄</button>`}${messageExtras(message,conversation)}${ai ? `<span class="ai-label">${icon('spark')} Resposta autónoma</span>` : ''}${attachmentMessageHtml(message)??richMessageBody(message,conversation.rich_media_enabled)??`${message.type === 'audio' ? `${message.metadata?.transcribed?`<span class="audio-message">${icon('mic')} Áudio transcrito pela IA</span>`:''}${message.metadata?.audio_data?`${voicePlayerHtml(message.metadata.audio_data,{duration:message.metadata.duration_seconds,waveform:message.metadata.waveform||[]})}`:''}` : ''}<p>${messageTextHtml(message)}</p>`}${ai&&!readOnly?`<button type="button" class="ai-correction-button" data-correct-ai="${message.id}">${icon('settings')} Ajustar aprendizado</button>`:''}<div class="message-reactions">${[message.metadata?.reaction,message.metadata?.reaction_received].filter(Boolean).map(e=>`<span>${escapeHtml(e)}</span>`).join('')}</div><div class="message-info"><time>${dateFromUtc(message.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time>${outbound ? messageDeliveryStatus(message) : ''}</div></div>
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
function syncContactSummary(conversation){
 const summary=document.querySelector('[data-contact-summary]'),action=document.querySelector('[data-contact-next-action]');
 if(summary&&conversation.grounded_summary)summary.textContent=conversation.grounded_summary;
 if(action&&conversation.summary_next_action)action.textContent=conversation.summary_next_action;
 const activity=document.querySelector('#contact-activity-list'),key=JSON.stringify([conversation.schedules,conversation.tasks]);if(activity&&activity.dataset.activityKey!==key&&!activity.contains(document.activeElement)){activity.innerHTML=contactActivityList(conversation);activity.dataset.activityKey=key;bindContactActivityActions();}
 const section=document.querySelector('[data-contact-business-section]');if(section)section.hidden=!['lead','prospect','customer'].includes(contactType(conversation));
}
async function refreshContactSummary(event){
 const conversation=state.selectedConversation,button=event.currentTarget,scope=scopedPreference('contact-summary'),headers=companyRequestHeaders();
 if(!conversation||button.disabled)return;button.disabled=true;button.setAttribute('aria-busy','true');button.innerHTML=`${icon('spark')} Atualizando…`;
 try{
  const result=await api(`/api/conversations/${conversation.id}/summary`,{method:'POST',headers,timeoutMs:12000});
  if(scope!==scopedPreference('contact-summary')||state.view!=='inbox'||state.selectedConversation?.id!==conversation.id)return;
  Object.assign(conversation,{summary:result.summary,grounded_summary:result.grounded_summary,summary_next_action:result.summary_next_action,summary_updated_at:result.summary_updated_at});
  const summary=document.querySelector('[data-contact-summary]'),action=document.querySelector('[data-contact-next-action]');
  if(summary)summary.textContent=result.grounded_summary;if(action)action.textContent=result.summary_next_action;
  toast('Resumo atualizado','Conversa, negócio e tarefas foram revisados.');
 }catch(error){if(scope===scopedPreference('contact-summary')&&state.selectedConversation?.id===conversation.id)toast('Não foi possível atualizar o resumo',error.message,'error');}
 finally{if(button.isConnected){button.disabled=!canUse(state.user,'conversations.edit');button.removeAttribute('aria-busy');button.innerHTML=`${icon('spark')} Atualizar resumo`;}}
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
  const fields=document.querySelector('#contact-business-fields');if(fields)fields.innerHTML=contactBusinessFields(conversation);
  const context=document.querySelector('#conversation-business-context');if(context){context.innerHTML='';delete context.dataset.loading;void mountBusinessContext();}
  const activity=document.querySelector('#contact-activity-list');if(activity){activity.innerHTML=contactActivityList(conversation);bindContactActivityActions();}
  const list=document.querySelector('#conversation-list');if(list)updateInboxList(list,filteredInboxRows(),conversation.id);
  toast('Tipo de contato atualizado',contactType(conversation)==='customer'?'O cliente fica no funil de clientes.':['staff','partner','other'].includes(contactType(conversation))?'O contato fica nas conversas e sai da prospecção comercial.':contactType(conversation)==='prospect'?'Contato disponível para prospecção ativa.':'Contato disponível para novas oportunidades.');
 }catch(error){if(scope===scopedPreference('contact-classification')){select.value=contactType(conversation)||previous;toast('Não foi possível classificar',error.message,'error');}}
 finally{if(select.isConnected)select.disabled=!canUse(state.user,'deals.edit');}
}
function renderContactDetail(c) {
  const businessAllowed=['lead','prospect','customer'].includes(contactType(c));
  return `<aside class="detail-column ${contactDetailsAreOpen() ? 'open' : ''}" id="contact-detail" aria-label="Informações do contato" ${contactDetailsAreOpen() ? '' : 'hidden'}><div class="contact-detail-heading"><strong>Informações do contato</strong><button type="button" class="detail-close" id="detail-close" aria-label="Fechar informações do contato" title="Fechar informações do contato">${icon('x')}</button></div><div class="detail-profile">${contactAvatar(c)}<h3>${escapeHtml(contactDisplayName(c))}</h3><p>${escapeHtml(c.company || 'Sem empresa informada')}</p></div>
    <div class="detail-section contact-detail-section"><header><h4>Contato</h4><button type="button" class="detail-edit-button" id="edit-contact-side">${icon('sliders')} Editar dados</button></header><label class="contact-commercial-label">Tipo de contato<select id="contact-commercial-type" aria-label="Tipo de contato" ${canUse(state.user,'deals.edit')?'':'disabled'}>${contactTypes.map(([value,label])=>`<option value="${value}" ${contactType(c)===value?'selected':''}>${label}</option>`).join('')}</select><small>Lead: novas oportunidades. Prospect: prospecção ativa. Clientes ficam no funil de clientes; colaboradores, parceiros e outros ficam apenas nas conversas.</small></label><div id="contact-detail-values"><div class="detail-field"><span>${c.channel==='instagram'?'Instagram':'WhatsApp'}</span><strong>${escapeHtml(c.channel==='instagram'?'Direct':c.phone)}</strong></div><div class="detail-field"><span>E-mail</span><strong>${escapeHtml(c.email || 'Adicionar')}</strong></div><div class="detail-field"><span>Segmento</span><strong>${escapeHtml(c.segment || 'Adicionar')}</strong></div><div class="detail-field"><span>Local</span><strong>${escapeHtml(c.location || 'Adicionar')}</strong></div></div><form class="contact-side-form" id="contact-side-form" hidden><label>Nome<input name="name" maxlength="120" value="${escapeHtml(c.name||'')}" required></label><label>Foto do contato (URL HTTPS)<input name="profile_picture_url" type="url" maxlength="1000" value="${escapeHtml(c.profile_picture_url||'')}" placeholder="https://..."></label><label>Empresa<input name="company" maxlength="120" value="${escapeHtml(c.company||'')}" placeholder="Adicionar empresa"></label><label>WhatsApp<input name="phone" maxlength="30" value="${escapeHtml(c.phone||'')}" required></label><label>E-mail<input name="email" type="email" maxlength="160" value="${escapeHtml(c.email||'')}" placeholder="Adicionar e-mail"></label><label>Segmento<input name="segment" maxlength="100" value="${escapeHtml(c.segment||'')}" placeholder="Adicionar segmento"></label><label>Local<input name="location" maxlength="160" value="${escapeHtml(c.location||'')}" placeholder="Cidade, UF"></label><label>Observações<textarea name="notes" rows="3" maxlength="1000" placeholder="Contexto e informações importantes">${escapeHtml(c.notes||'')}</textarea></label><div class="contact-side-actions"><button type="button" class="ghost-button" id="cancel-contact-side">Cancelar</button><button type="submit" class="primary-button">Salvar</button></div></form></div>
    <div class="detail-section" data-contact-business-section ${businessAllowed?'':'hidden'}><h4>Negócio</h4><div id="contact-business-fields">${contactBusinessFields(c)}</div><div id="conversation-business-context" class="workflow-business-context"></div></div>
    <div class="detail-section"><h4>Resumo do ${escapeHtml(agentLabel())}</h4><div class="ai-summary" aria-live="polite"><p data-contact-summary>${escapeHtml(c.grounded_summary || 'Ainda não há informações suficientes.')}</p><strong>Próxima ação</strong><p data-contact-next-action>${escapeHtml(c.summary_next_action || 'Atualize o resumo para definir o próximo passo.')}</p><button type="button" class="link-button" id="refresh-summary" ${canUse(state.user,'conversations.edit')?'':'disabled'}>${icon('spark')} Atualizar resumo</button></div></div>
    <div class="detail-section contact-activity-section"><h4>Atividades do contato</h4><div class="conversation-reminder-actions"><button type="button" class="soft-button" id="schedule-conversation-side" ${canUse(state.user,'conversations.edit')?'':'disabled'}>${icon('send')} Agendar mensagem</button><button type="button" class="soft-button" id="chat-view-tasks">${icon('calendar')} Ver tarefas do contato</button><button type="button" class="soft-button" id="chat-new-task" ${canUse(state.user,'tasks.create')?'':'disabled'}>${icon('plus')} Criar tarefa</button></div><div class="conversation-reminder-list" id="contact-activity-list">${contactActivityList(c)}</div></div>

    <div class="detail-section"><button type="button" class="soft-button" id="toggle-mode" style="width:100%" ${canUse(state.user,'conversations.edit')?'':'disabled'}>${c.mode !== 'autopilot' ? `${icon('spark')} Devolver para o ${escapeHtml(agentLabel())}` : `${icon('users')} Assumir conversa`}</button></div>
  </aside>`;
}

async function mountBusinessContext(){const root=document.querySelector('#conversation-business-context'),conversation=state.selectedConversation,id=conversation?.id;if(!root||!id||!['lead','prospect','customer'].includes(contactType(conversation))||!contactDetailsAreOpen()||root.dataset.loading)return;root.dataset.loading='1';if(conversation.business_count<=1&&conversation.business_deal_id){root.innerHTML='<button type="button" class="ghost-button">Histórico e automação</button>';root.querySelector('button').onclick=()=>void openBusinessWorkflow(conversation.business_deal_id);return;}const context=workflowContext(),{mountConversationBusiness}=await import('./assets/pipeline-workflow.js');await mountConversationBusiness({root,...context,conversationId:id,isCurrent:()=>context.isCurrent()&&state.selectedConversation?.id===id,onOpen:dealId=>void openBusinessWorkflow(dealId),onChange:()=>{state.inboxListVersion='';void refreshInboxLive();}});}

function bindInbox({bindList=true}={}) {
  document.querySelector('#contact-business-fields')?.addEventListener('click',event=>{if(event.target.closest('[data-edit-business]'))void editInboxBusiness(state.selectedConversation);});
  void mountBusinessContext();
  document.querySelector('#edit-message-signature')?.addEventListener('click',openMessageSignature);
  messageActionsCleanup?.();messageActionsCleanup=null;chatToolsCleanup?.();chatToolsCleanup=null;chatMediaCleanup?.();chatMediaCleanup=null;voiceRecorderCleanup?.();voiceRecorderCleanup=null;voicePlayersCleanup?.();voicePlayersCleanup=null;
  if(state.selectedConversation?.rich_media_enabled){const id=state.selectedConversation.id,scope=scopedPreference('rich-media');chatMediaCleanup=bindChatMedia({root:document.querySelector('#view-inbox'),scope,conversationId:id,api,mediaUrl:conversationMediaUrl,isCurrent:()=>state.view==='inbox'&&state.selectedConversation?.id===id&&scopedPreference('rich-media')===scope});}

  if(state.selectedConversation?.channel==='instagram'){
    document.querySelectorAll('#toggle-mode,#conversation-ai-switch,#record-audio,#schedule-conversation,#schedule-conversation-side').forEach(button=>{button.hidden=true;});
    document.querySelectorAll('#contact-side-form input[name=phone]').forEach(input=>{input.disabled=true;});
    const input=document.querySelector('#message-form textarea');if(input){input.maxLength=1000;input.placeholder='Responder pelo Instagram (até 24 horas da última mensagem)';}
  }
  if(bindList)bindInboxList(document.querySelector('#conversation-list'));
  const scroll = document.querySelector('#message-scroll'); if (scroll) scroll.scrollTop = scroll.scrollHeight;
  if(scroll)scroll.onclick=event=>{if(event.target.closest('[data-load-older]'))return void loadOlderMessages();const button=event.target.closest('[data-correct-ai]');if(button)openAiCorrection(Number(button.dataset.correctAi));};
  document.querySelector('#message-form')?.addEventListener('submit', sendMessage);
  document.querySelector('#message-form textarea')?.addEventListener('input',event=>{const el=event.target;messageDrafts.set(draftKey(state.selectedConversation.id),{value:el.value,start:el.selectionStart,end:el.selectionEnd});});
  {const id=state.selectedConversation?.id,scope=scopedPreference('message-actions');messageActionsCleanup=bindMessageActions({root:document.querySelector('#view-inbox'),api,getConversation:()=>state.selectedConversation,getConversations:()=>state.conversations,isCurrent:()=>state.view==='inbox'&&state.selectedConversation?.id===id&&scope===scopedPreference('message-actions'),onChange:refresh=>{if(refresh){scheduleInboxLive(0);return;}redrawMessageHistory();},onReply:message=>{replyTargets.set(draftKey(id),message);updateReplyPreview();document.querySelector('#message-form textarea')?.focus();},onError:(message,type)=>toast(type==='success'?'Concluído':'Ação da mensagem',message,type||'error')});}

  voicePlayersCleanup=bindVoicePlayers(document.querySelector('#view-inbox'));
  if(state.selectedConversation?.channel!=='instagram'){const id=state.selectedConversation?.id,scope=scopedPreference('voice-recorder'),session=csrfToken,isCurrent=()=>state.view==='inbox'&&state.selectedConversation?.id===id&&scope===scopedPreference('voice-recorder')&&session===csrfToken;voiceRecorderCleanup=bindVoiceRecorder({root:document.querySelector('#view-inbox'),conversationId:id,api,isCurrent,onSent:delivery=>{const message=applyMediaDelivery(delivery,id,isCurrent),status=message?.status||delivery?.status;if(!isCurrent())return;toast(status==='failed'?'Áudio recusado pelo WhatsApp':status==='queued'?'Envio em andamento':'Áudio encaminhado',status==='failed'?'Confira os dados da mensagem para ver o motivo.':'Acompanhe a confirmação de entrega na conversa.',status==='failed'?'error':'success');},onError:message=>toast('Não foi possível enviar o áudio',message,'error')});}
  document.querySelector('#message-form textarea')?.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); event.currentTarget.form.requestSubmit(); }
  });
  {const id=state.selectedConversation?.id,scope=scopedPreference('chat-tools'),session=csrfToken,isCurrent=()=>state.view==='inbox'&&state.selectedConversation?.id===id&&scope===scopedPreference('chat-tools')&&session===csrfToken;chatToolsCleanup=bindChatTools({root:document.querySelector('#view-inbox'),api,conversationId:id,whatsapp:state.selectedConversation?.channel!=='instagram',isCurrent,onSent:delivery=>{const message=applyMediaDelivery(delivery,id,isCurrent),status=message?.status||delivery?.status;if(!isCurrent())return;toast(status==='failed'?'Anexo recusado pelo WhatsApp':status==='queued'?'Envio em andamento':'Anexo encaminhado',status==='failed'?'Confira os dados da mensagem para ver o motivo.':'Acompanhe a entrega na conversa.',status==='failed'?'error':'success');},onError:message=>toast('Não foi possível anexar',message,'error')});}
  document.querySelector('#toggle-mode')?.addEventListener('click', toggleConversationMode);
  document.querySelector('#conversation-ai-switch')?.addEventListener('click',toggleConversationMode);
  document.querySelector('.chat-header-actions button[title="Ligar para o contato"]')?.addEventListener('click',()=>{const phone=String(state.selectedConversation?.phone||'').replace(/[^+\d]/g,'');if(phone)window.location.href=`tel:${phone}`;});
  document.querySelector('#schedule-conversation')?.addEventListener('click', openConversationScheduler);
  document.querySelector('#schedule-conversation-side')?.addEventListener('click',()=>void openConversationScheduler({messageOnly:true}));
  document.querySelector('#back-to-list')?.addEventListener('click',dismissInboxConversation);
  document.querySelector('#close-conversation-view')?.addEventListener('click',dismissInboxConversation);
  document.querySelector('#toggle-details')?.addEventListener('click', () => setContactDetailsOpen(!contactDetailsAreOpen()));
  document.querySelector('#detail-close')?.addEventListener('click', () => setContactDetailsOpen(false));
  document.querySelector('#contact-commercial-type')?.addEventListener('change',classifySidebarContact);
  document.querySelector('#edit-contact-side')?.addEventListener('click',()=>{document.querySelector('#contact-detail-values').hidden=true;document.querySelector('#contact-side-form').hidden=false;document.querySelector('#edit-contact-side').hidden=true;document.querySelector('#contact-side-form input[name=name]').focus();});
  document.querySelector('#cancel-contact-side')?.addEventListener('click',()=>{document.querySelector('#contact-detail-values').hidden=false;document.querySelector('#contact-side-form').hidden=true;document.querySelector('#edit-contact-side').hidden=false;});
  document.querySelector('#contact-side-form')?.addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;const button=form.querySelector('[type=submit]');button.disabled=true;button.textContent='Salvando…';try{await api(`/api/contacts/${state.selectedConversation.contact_id}`,{method:'PATCH',body:Object.fromEntries(new FormData(form))});const conversationId=state.selectedConversation.id;state.conversations=[];state.selectedConversation=null;toast('Contato atualizado','Os novos dados já estão disponíveis para toda a equipe.');await renderInbox(conversationId);}catch(error){toast('Não foi possível salvar',error.message,'error');button.disabled=false;button.textContent='Salvar';}});
  document.querySelector('#chat-view-tasks')?.addEventListener('click',()=>void openContextTasks({conversation:state.selectedConversation}));
   document.querySelector('#chat-new-task')?.addEventListener('click', () => openTaskModal(state.selectedConversation));
  bindContactActivityActions();
  document.querySelector('#refresh-summary')?.addEventListener('click',refreshContactSummary);
  document.querySelector('#contact-tag-form')?.addEventListener('submit', async event => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); await api(`/api/contacts/${state.selectedConversation.contact_id}/tags`, { method: 'POST', body: data }); toast('Tag adicionada', 'O contato foi atualizado.'); await renderInbox(state.selectedConversation.id); });
  if(!bindList)return;
  const updateFilteredInbox=()=>{const list=document.querySelector('#conversation-list');if(list)updateInboxList(list,filteredInboxRows(),state.selectedConversation?.id);};
  document.querySelector('#new-manual-conversation')?.addEventListener('click',()=>void openManualConversation());
  document.querySelector('#conversation-search')?.addEventListener('input',event=>{state.inboxQuery=event.target.value;updateFilteredInbox();});
  document.querySelector('#inbox-folder')?.addEventListener('change',event=>{state.inboxFolder=event.target.value;updateFilteredInbox();});
  bindInboxTagFilter();refreshInboxTags();
  document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{
    state.inboxFilter=button.dataset.filter;document.querySelectorAll('[data-filter]').forEach(item=>{item.classList.toggle('active',item===button);item.setAttribute('aria-pressed',String(item===button));});updateFilteredInbox();
  }));
}

function conversationScheduleRow(index,values={}){
  const date=new Date(Date.now()+3600000+index*24*60*60*1000);const day=values.day||new Date(date.getTime()-date.getTimezoneOffset()*60_000).toISOString().slice(0,10);const time=values.time||`${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`;
  return `<div class="conversation-schedule-row ${values.messageOnly?'schedule-message-row':''}" data-schedule-row><header><strong>Etapa ${index+1}</strong><button type="button" data-remove-schedule aria-label="Remover etapa">${icon('trash')}</button></header><div class="form-grid-two"><label ${values.messageOnly?'hidden':''}>Tipo<select data-schedule-kind><option value="followup" ${values.kind==='followup'||!values.kind?'selected':''}>Mensagem de follow-up</option><option value="reminder" ${values.kind==='reminder'?'selected':''}>Lembrete interno</option><option value="calendar" ${values.kind==='calendar'?'selected':''}>Compromisso no Google Agenda</option></select></label><label>Dia e horário<span class="schedule-datetime"><input type="date" data-schedule-date value="${day}" required><input type="time" data-schedule-time value="${time}" required></span></label></div><div data-followup-options><label>Modelo aprovado para WhatsApp<select data-schedule-template><option value="">Texto livre dentro da janela de atendimento</option>${(state.scheduleTemplates||[]).map(item=>`<option value="${item.id}">${escapeHtml(item.display_name)}</option>`).join('')}</select></label><label>Valores das variáveis do modelo (um por linha)<textarea data-schedule-variables rows="2" placeholder="Preencha na ordem das variáveis do modelo"></textarea></label><small>Fora da janela de atendimento, selecione um modelo aprovado. O conteúdo do modelo será enviado conforme aprovado pela Meta.</small></div><p data-schedule-help class="schedule-help" role="status"></p><label><span data-schedule-content-label>${values.kind==='followup'||!values.kind?'Mensagem':'Descrição'}</span><textarea data-schedule-content rows="3" maxlength="4000" placeholder="${values.kind==='followup'||!values.kind?'Escreva a mensagem que será enviada automaticamente…':'Descreva o que precisa ser lembrado…'}" required>${escapeHtml(values.content||'')}</textarea></label></div>`;
}

function bindConversationScheduleRows(){
  const host=document.querySelector('#conversation-schedule-rows');
  for(const row of host.querySelectorAll('[data-schedule-row]')){
    const kind=row.querySelector('[data-schedule-kind]'),template=row.querySelector('[data-schedule-template]'),content=row.querySelector('[data-schedule-content]'),help=row.querySelector('[data-schedule-help]'),options=row.querySelector('[data-followup-options]');
    const update=()=>{const message=kind.value==='followup';options.hidden=!message;options.querySelectorAll('input,textarea,select').forEach(input=>input.disabled=!message);row.querySelector('[data-schedule-content-label]').textContent=message?'Mensagem':'Descrição';content.placeholder=message?'Escreva a mensagem que será enviada automaticamente…':'Descreva o que precisa ser lembrado…';content.required=!message||!template.value;content.readOnly=message&&Boolean(template.value);help.textContent=kind.value==='reminder'?'Lembrete interno: aparece na conversa, nas tarefas e nos avisos do Atenva. Não envia mensagem ao contato.':kind.value==='calendar'?'O compromisso será salvo no Atenva. A sincronização depende da conexão com o Google Agenda.':state.scheduleTemplates.length?'Mensagens agendadas são processadas automaticamente; o executor pode levar alguns minutos após o horário escolhido.':'Não há modelos aprovados disponíveis. Texto livre só pode ser enviado dentro da janela de 24 horas do WhatsApp.';};
    kind.onchange=()=>{if(kind.value!=='followup'){template.value='';content.readOnly=false;}update();};template.onchange=()=>{const chosen=state.scheduleTemplates.find(item=>item.id===Number(template.value));if(chosen)content.value=chosen.body;else content.readOnly=false;update();};update();
  }
  host.querySelectorAll('[data-remove-schedule]').forEach(button=>button.onclick=()=>{if(host.children.length===1)return toast('Mantenha uma etapa','A sequência precisa ter pelo menos um item.','error');button.closest('[data-schedule-row]').remove();[...host.children].forEach((row,index)=>row.querySelector('header strong').textContent=`Etapa ${index+1}`);});
}

async function openConversationScheduler({messageOnly=false}={}){
  const conversation=state.selectedConversation,scope=scopedPreference('contact-scheduler'),headers=companyRequestHeaders();if(!conversation||!canUse(state.user,'conversations.edit'))return;
  state.scheduleTemplates=[];
  const host=document.querySelector('#detail-modal-content');host.innerHTML=`<div class="modal-icon">${icon('calendar')}</div><p class="overline">${escapeHtml(conversation.name)}</p><h2>${messageOnly?'Agendar mensagem':'Follow-ups e lembretes'}</h2><p>${messageOnly?'Escolha quando enviar uma mensagem a este contato. Ela será enviada automaticamente no horário agendado.':'Monte uma sequência de mensagens, lembretes internos ou compromissos sincronizados com o Google Agenda.'}</p><p class="schedule-timezone">Fuso horário: ${escapeHtml(Intl.DateTimeFormat().resolvedOptions().timeZone)}.</p><p id="schedule-form-error" role="alert"></p><form id="conversation-schedule-form"><div id="conversation-schedule-rows">${conversationScheduleRow(0,{messageOnly})}</div><button type="button" class="ghost-button add-schedule-row" id="add-conversation-schedule">${icon('plus')} ${messageOnly?'Adicionar outra mensagem':'Adicionar outra etapa ou outro dia'}</button><div class="modal-actions"><button type="button" class="ghost-button" data-close-modal>Cancelar</button><button type="submit" class="primary-button">Salvar agendamentos</button></div></form>`;openModal('detail-modal');bindConversationScheduleRows();
  host.querySelectorAll('[data-close-modal]').forEach(button=>button.addEventListener('click',closeModals));
  host.querySelector('#add-conversation-schedule').onclick=()=>{const rows=host.querySelector('#conversation-schedule-rows');if(rows.children.length>=12)return toast('Limite da sequência','Use no máximo 12 itens por conversa.','error');rows.insertAdjacentHTML('beforeend',conversationScheduleRow(rows.children.length,{messageOnly}));bindConversationScheduleRows();};
  const schedulerForm=host.querySelector('#conversation-schedule-form'),schedulerCurrent=()=>scope===scopedPreference('contact-scheduler')&&host.querySelector('#conversation-schedule-form')===schedulerForm&&!document.querySelector('#detail-modal').hidden;
  let templatesLoading=true,requestId=null,fingerprint='';
  host.querySelectorAll('[data-schedule-template]').forEach(select=>{select.disabled=true;});
  void api('/api/message-templates',{headers,timeoutMs:6000}).then(items=>{
    if(!schedulerCurrent())return;
    state.scheduleTemplates=items.filter(item=>item.source==='meta'&&item.status==='approved');
    host.querySelectorAll('[data-schedule-template]').forEach(select=>{select.innerHTML='<option value="">Texto livre dentro da janela de atendimento</option>'+state.scheduleTemplates.map(item=>`<option value="${item.id}">${escapeHtml(item.display_name)}</option>`).join('');});
  }).catch(()=>{}).finally(()=>{templatesLoading=false;if(schedulerCurrent()){host.querySelectorAll('[data-schedule-template]').forEach(select=>select.disabled=false);bindConversationScheduleRows();}});
  host.querySelector('#conversation-schedule-form').onsubmit=async event=>{
    event.preventDefault();const button=event.currentTarget.querySelector('[type=submit]'),errorLabel=host.querySelector('#schedule-form-error');if(button.disabled)return;errorLabel.textContent='';
    try{
      if(templatesLoading)throw Error('Aguarde o carregamento dos modelos antes de salvar.');
      if(scope!==scopedPreference('contact-scheduler'))return;
      const items=[...host.querySelectorAll('[data-schedule-row]')].map((row,index)=>{const kind=row.querySelector('[data-schedule-kind]').value,date=row.querySelector('[data-schedule-date]').value,time=row.querySelector('[data-schedule-time]').value,when=new Date(`${date}T${time}:00`);if(!date||!time||!Number.isFinite(when.getTime())||when.getTime()<Date.now()+30000)throw Error(`Etapa ${index+1}: escolha uma data e um horário futuros.`);const templateId=kind==='followup'?(Number(row.querySelector('[data-schedule-template]').value)||null):null;return {kind,send_at:when.toISOString(),variables:templateId?row.querySelector('[data-schedule-variables]').value.split('\n').map(value=>value.trim()).filter(Boolean):[],template_id:templateId,content:templateId?(state.scheduleTemplates.find(item=>item.id===templateId)?.body||''):row.querySelector('[data-schedule-content]').value.trim()};});
      const next=JSON.stringify(items);if(next!==fingerprint){fingerprint=next;requestId=crypto.randomUUID();}button.disabled=true;button.textContent='Salvando…';
      const result=await api(`/api/conversations/${conversation.id}/schedules`,{method:'POST',headers,body:{items,client_request_id:requestId},timeoutMs:90000});const warnings=result.created.filter(item=>item.calendar_sync_warning);closeModals();toast('Agendamentos salvos',warnings.length?warnings.map(item=>item.calendar_sync_warning).join(' '):`${result.created.length} item(ns) salvo(s).`);refreshNotifications(false);if(scope===scopedPreference('contact-scheduler')&&state.selectedConversation?.id===conversation.id){const profile=await api(`/api/conversations/${conversation.id}?message_limit=1`,{headers,fresh:true});conversation.schedules=profile.schedules;conversation.tasks=profile.tasks;const list=document.querySelector('#contact-activity-list');if(list){list.innerHTML=contactActivityList(conversation);bindContactActivityActions();}}
    }catch(error){errorLabel.textContent=error.message;toast('Não foi possível agendar',error.message,'error');}finally{button.disabled=false;button.textContent='Salvar agendamentos';}
  };
}

function openAiCorrection(messageId) {
  const messages=state.selectedConversation?.messages||[];const index=messages.findIndex(message=>Number(message.id)===Number(messageId));const message=messages[index];if(!message)return;
  const question=[...messages.slice(0,index)].reverse().find(item=>item.direction==='inbound')?.content||'';const host=document.querySelector('#detail-modal-content');
  host.innerHTML=`<div class="modal-icon">${icon('spark')}</div><p class="overline">Autoevolução supervisionada</p><h2>Ensinar com esta conversa</h2><p>Registre o ajuste como uma instrução viva. Depois de salvar, ele passa a orientar as próximas respostas.</p><div class="learning-example"><small>Mensagem do lead</small><p>${escapeHtml(question||'Contexto não identificado')}</p><small>Resposta do agente</small><p>${escapeHtml(({ '[unsupported]':'Mensagem em formato ainda não disponível', '[image]':'Imagem recebida', '[sticker]':'Figurinha recebida' })[message.content] || message.content)}</p></div><form id="conversation-learning-form" class="learning-feedback-form"><label>O que o agente deve aprender?<textarea name="instruction" rows="3" required placeholder="Ex.: Termine todas as respostas comerciais com uma pergunta relevante."></textarea></label><label>Resposta ideal para este caso<textarea name="corrected_response" rows="3" placeholder="Escreva um exemplo melhor, se quiser."></textarea></label><label>Onde essa regra vale?<input name="applies_to" placeholder="Ex.: Toda a jornada, negociação ou objeções" value="Toda a jornada comercial" required></label><div class="modal-actions"><button type="button" class="ghost-button" data-close-modal>Cancelar</button><button class="primary-button" type="submit">Salvar e aplicar agora</button></div></form>`;openModal('detail-modal');
  host.querySelectorAll('[data-close-modal]').forEach(button=>button.addEventListener('click',closeModals));
  host.querySelector('#conversation-learning-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('[type=submit]');button.disabled=true;try{const data=Object.fromEntries(new FormData(event.currentTarget));await api('/api/agent/learning',{method:'POST',body:{...data,source_type:'conversation',source_message_id:message.id,example_question:question,original_response:message.content,approve:true}});closeModals();toast('Aprendizado aplicado','A nova instrução já orienta as próximas respostas do agente.');}catch(error){toast('Não foi possível salvar',error.message,'error');button.disabled=false;}});
}

function redrawMessageHistory(){
 const c=state.selectedConversation,scroll=document.querySelector('#message-scroll');if(!c||!scroll)return;
 if(['favorites','pinned','hidden'].includes(c.message_filter))c.filtered_messages=(c.filtered_messages||[]).filter(m=>(c.message_preferences?.[c.message_filter]||[]).includes(m.id));
 const top=scroll.scrollTop,atBottom=scroll.scrollHeight-scroll.clientHeight-top<100;
 scroll.innerHTML=conversationHistory(c);voicePlayersCleanup?.();voicePlayersCleanup=bindVoicePlayers(document.querySelector('#view-inbox'));scroll.scrollTop=atBottom?scroll.scrollHeight:top;
 const bar=document.querySelector('.message-tools-bar');if(bar){const template=document.createElement('template');template.innerHTML=messageToolsBar(c);bar.innerHTML=template.content.firstElementChild.innerHTML;bar.querySelector('#clear-message-filter').hidden=!c.message_filter;if(c.message_filter)bar.querySelector('#message-filter-label').textContent=`${c.filtered_messages?.length||0} resultados`;}
}
function updateReplyPreview(){
 const id=state.selectedConversation?.id,host=document.querySelector('#reply-preview');if(!host)return;
 const reply=replyTargets.get(draftKey(id));host.hidden=!reply;
 if(reply){host.innerHTML=`<div><strong>Respondendo a ${reply.direction==='outbound'?'você':escapeHtml(contactDisplayName(state.selectedConversation))}</strong><span>${escapeHtml(messageSummary(reply).slice(0,200))}</span></div><button type="button" aria-label="Cancelar resposta">×</button>`;host.querySelector('button').onclick=()=>{replyTargets.delete(draftKey(id));updateReplyPreview();document.querySelector('#message-form textarea')?.focus();};}
}
function syncConversationMode(){
 const c=state.selectedConversation;if(!c)return;const active=c.mode==='autopilot',button=document.querySelector('#conversation-ai-switch');
 if(button){button.setAttribute('aria-checked',String(active));button.querySelector('span:last-child').textContent=active?(c.agent_available===false?'IA permitida':'IA ligada'):'IA desligada';button.title=c.agent_available===false?'O agente está pausado nas configurações gerais da empresa. Esta opção define a permissão somente nesta conversa.':'Permitir ou pausar as respostas automáticas da IA somente nesta conversa.';}
 const banner=document.querySelector('.mode-banner');if(banner)banner.innerHTML=`${icon(active?'spark':'users')} ${active?(c.agent_available===false?'Agente pausado nas configurações gerais':'IA habilitada nesta conversa'):'Você assumiu esta conversa'}`;
 const heading=document.querySelector('.chat-header-copy>span');if(heading)heading.textContent=active?(c.agent_available===false?'Agente pausado na empresa':`${agentLabel()} está atendendo`):c.mode==='copilot'?'IA em modo copiloto':'Atendimento humano';
 const side=document.querySelector('#toggle-mode');if(side){side.disabled=!canUse(state.user,'conversations.edit');side.innerHTML=active?`${icon('users')} Assumir conversa`:`${icon('spark')} Devolver para o ${escapeHtml(agentLabel())}`;}if(button)button.disabled=!canUse(state.user,'conversations.edit');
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
  Object.assign(row,{last_message_id:message.id,last_message:message.content,last_message_at:message.created_at,last_sender:'human',mode:'human'});
  const preview=list?.querySelector(`[data-inbox-row="${conversationId}"] .inbox-row-preview p`);
  if(preview)preview.textContent=messageSummary(confirmed);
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
 syncConversationMode();return confirmed;
}
async function sendMessage(event) {
 event.preventDefault();
 const textarea=event.currentTarget.elements.content,content=textarea.value.trim(),conversation=state.selectedConversation;
 if(!content||!conversation)return;
 const id=conversation.id,key=draftKey(id),scope=scopedPreference('send-message'),reply=replyTargets.get(key);
 const sameScope=()=>scope===scopedPreference('send-message');
 const activeChat=()=>sameScope()&&state.view==='inbox'&&state.selectedConversation?.id===id?state.selectedConversation:null;
 const temporary={id:`pending-${crypto.randomUUID()}`,conversation_id:id,direction:'outbound',sender_type:'human',type:'text',content,status:'pending',created_at:new Date().toISOString(),metadata:reply?{reply:{local_id:reply.id,content:messageSummary(reply).slice(0,500),sender:reply.direction==='outbound'?'Você':'Contato'}}:{}};
 const pending=(pendingTextByConversation.get(key)||[]).filter(item=>item.status!=='unconfirmed'||Date.now()-Date.parse(item.created_at)<120_000);
 pending.push(temporary);
 pendingTextByConversation.set(key,pending);
 textarea.value='';messageDrafts.set(key,{value:'',start:0,end:0});replyTargets.delete(key);updateReplyPreview();textarea.focus({preventScroll:true});
 const scroll=document.querySelector('#message-scroll');
 if(!conversation.message_filter&&scroll){scroll.insertAdjacentHTML('beforeend',renderMessage(temporary,conversation));scroll.scrollTop=scroll.scrollHeight;}
 try{
  const {message}=await api(`/api/conversations/${id}/messages`,{method:'POST',headers:companyRequestHeaders(),body:{content,...(reply?{reply_to_id:reply.id}:{})},timeoutMs:35000});
  if(!sameScope())return;
  const outstanding=(pendingTextByConversation.get(key)||[]).filter(item=>item.id!==temporary.id);
  if(outstanding.length)pendingTextByConversation.set(key,outstanding);else pendingTextByConversation.delete(key);
  const current=activeChat(),chat=current||conversation;
  const existing=chat.messages.findIndex(item=>item.id===message.id);
  if(existing===-1)chat.messages.push(message);
  chat.mode='human';
  const row=state.conversations.find(item=>item.id===id);
  if(row&&Number(row.last_message_id||0)<message.id){
   Object.assign(row,{last_message_id:message.id,last_message:message.content,last_message_at:message.created_at,last_sender:'human',mode:'human'});
   const list=document.querySelector('#conversation-list');
   const preview=list?.querySelector(`[data-inbox-row="${id}"] .inbox-row-preview p`);
   if(preview)preview.textContent=message.content.replace(/^\*([^*\r\n]{1,101}:)\*\n\n/,'$1 ');
  }
  if(!current)return;
  const placeholder=document.querySelector(`[data-message-id="${temporary.id}"]`),confirmed=document.querySelector(`[data-message-id="${message.id}"]`);
  if(placeholder&&confirmed)placeholder.remove();
  else if(placeholder)placeholder.outerHTML=renderMessage(chat.messages[existing]||message,chat);
  else if(!chat.message_filter&&!confirmed)redrawMessageHistory();
  syncConversationMode();
 }catch(error){
  temporary.status='unconfirmed';temporary.metadata.delivery_error={message:error.message};
  const current=activeChat();
  if(current){const node=document.querySelector(`[data-message-id="${temporary.id}"]`);if(node)node.outerHTML=renderMessage(temporary,current);toast('Envio não confirmado',`${error.message} Confira o histórico antes de reenviar.`,'error');}
 }
}

async function toggleConversationMode() {
 const c=state.selectedConversation;if(!c||!canUse(state.user,'conversations.edit'))return;const id=c.id,headers=companyRequestHeaders(),scope=scopedPreference('conversation-mode'),next=c.mode==='autopilot'?'human':'autopilot';
 const buttons=[document.querySelector('#conversation-ai-switch'),document.querySelector('#toggle-mode')].filter(Boolean);if(buttons.some(b=>b.disabled))return;buttons.forEach(b=>b.disabled=true);
 try{const result=await api(`/api/conversations/${id}?compact=1`,{method:'PATCH',headers,body:{mode:next}});c.mode=result.mode;c.agent_available=result.agent_available;if(scope===scopedPreference('conversation-mode')&&state.selectedConversation?.id===id){syncConversationMode();toast(next==='human'?'IA pausada nesta conversa':'IA habilitada nesta conversa',next==='human'?'O atendimento continua com a equipe.':(result.agent_available?'As próximas mensagens poderão ser respondidas pela IA.':'A permissão foi salva, mas o agente está pausado nas configurações gerais da empresa.'));}}
 catch(error){if(scope===scopedPreference('conversation-mode'))toast('Não foi possível alterar a IA',error.message,'error');}finally{buttons.forEach(b=>b.disabled=!canUse(state.user,'conversations.edit'));}
}

let pipelineSelected=new Set(),pipelineRenderVersion=0,pipelineDataKey=null,pipelinePaginationKey=null,pipelineListVisible=50;
function pipelineLiveContext(){return JSON.stringify([scopedPreference('pipeline-live'),pipelineReadPath(),state.user?.role,state.user?.companyRole,state.user?.isMaster,state.user?.isGeneralAdmin,state.user?.permissions,pipelineSession]);}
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
 const current=()=>state.user&&state.view==='pipeline'&&!document.hidden&&navigator.onLine!==false&&key===pipelineLiveContext()&&revision===pipelineLiveRevision&&renderVersion===pipelineRenderVersion&&!pipelineWrites.pending(pipelineWriteScope())&&!document.body.classList.contains('pipeline-drag-active')&&!document.querySelector('#deal-bulk-toolbar')?.dataset.busy;
 const query=new URLSearchParams(pipelineReadPath().split('?')[1]||'');query.set('order_only','1');if(pipelineOrderVersion)query.set('order_version',pipelineOrderVersion);const ticket={key,revision,renderVersion};pipelineLivePending=ticket;
 try{
  const result=await api('/api/pipeline?'+query,{fresh:true,timeoutMs:12000});if(!current())return;
  if(typeof result.order_version!=='string'||result.order!==null&&!Array.isArray(result.order))throw new Error('Ordenação indisponível.');
  if(result.order===null){pipelineOrderVersion=result.order_version;pipelinePolling.success(false);return;}
  const order=sortInboundActivity(result.order),known=new Map(state.pipeline.deals.map(deal=>[deal.id,deal])),changed=order.length!==state.pipeline.deals.length||order.some((row,index)=>{const old=state.pipeline.deals[index];return !old||['id','contact_id','workflow_uuid','deleted_archive_id','stage_id','status','last_inbound_at','last_inbound_id','inbound_sort_ms'].some(field=>old[field]!==row[field]);});
  if(!changed){pipelineOrderVersion=result.order_version;pipelinePolling.success(false);return;}
  for(const row of order){const old=known.get(row.id);if(old&&['contact_id','workflow_uuid'].some(field=>old[field]!==row[field]))pipelineSelected.delete(row.id);}
  const missing=order.filter(row=>!known.has(row.id)||['contact_id','workflow_uuid','status'].some(field=>known.get(row.id)[field]!==row[field])),stages=new Set(state.pipeline.stages.map(stage=>stage.id));
  if(pipelineFilter.status==='deleted'||missing.length>5||missing.some(row=>row.status==='deleted')||order.some(row=>!stages.has(row.stage_id))){pipelinePolling.success(true);await renderPipeline({preserve:true,fresh:true});if(key===pipelineLiveContext()&&state.view==='pipeline')pipelineOrderVersion=result.order_version;return;}
  const hydrated=await Promise.all(missing.map(row=>api(`/api/deals/${row.id}`,{fresh:true,timeoutMs:12000})));if(!current())return;
  if(hydrated.some(deal=>{const row=order.find(row=>row.id===deal.id);return !row||['contact_id','workflow_uuid','stage_id','status'].some(field=>deal[field]!==row[field]);})){pipelineOrderVersion='';pipelinePolling.success(true);return;}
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
  const requestVersion=++pipelineRenderVersion;
  pipelineLiveRevision++;
  funnelDropdown?.destroy();
  if(!preserve)pipelineSelected.clear();
  setLoading('#view-pipeline');
  const scope=scopedPreference('pipeline-filters');if(pipelineFilter.scope!==scope)pipelineFilter={scope,status:'open',preset:'all',mode:'kanban',start:'',end:''};
  const stillCurrent = () => requestVersion===pipelineRenderVersion && state.view==='pipeline' && scope===scopedPreference('pipeline-filters');
  let pipeline;
  try {
    const readKey=scope+':'+pipelineReadPath();pipeline=reuse&&pipelineDataKey===readKey&&state.pipeline?state.pipeline:await api(pipelineReadPath(),fresh?{fresh:true}:{});
  } finally {
    if (stillCurrent()) document.querySelector('#view-pipeline').classList.remove('is-loading');
  }
  if (!stillCurrent()) return;
  pipeline={...pipeline,deals:sortInboundActivity(pipeline.deals)};
  state.pipelines=pipeline.pipelines;state.pipeline=pipeline;state.selectedPipelineId=pipeline.pipeline.id;state.users=pipeline.users.filter(user=>user.is_active!==0);state.leadSources=pipeline.lead_sources||[];
  pipelineDataKey=scope+':'+pipelineReadPath();if(pipelinePaginationKey!==pipelineDataKey){pipelinePaginationKey=pipelineDataKey;pipelineStageVisible.clear();pipelineListVisible=pipelineListPageSize;}
  const restore=preserve?capturePipelineView():null;
  if(preserve){const ids=new Set(pipeline.deals.map(deal=>deal.id));pipelineSelected=new Set([...pipelineSelected].filter(id=>ids.has(id)));}
  document.querySelector('#view-pipeline').innerHTML = `<div class="section-head"><div class="funnel-title-area"><h2>Funis</h2><p>Arraste oportunidades entre etapas ou até a bandeja inferior para excluir, perder ou ganhar.</p><div class="funnel-switcher"><button type="button" id="funnel-switcher" aria-expanded="false" aria-haspopup="listbox" aria-controls="funnel-switcher-menu"><span><small>Funil atual</small><strong>${escapeHtml(state.pipeline.pipeline.name)}</strong></span>${icon('arrow')}</button><div class="funnel-switcher-menu" id="funnel-switcher-menu" role="listbox" hidden>${state.pipelines.map(item => `<button type="button" role="option" data-funnel-id="${item.id}" aria-selected="${item.id === state.selectedPipelineId}"><span>${icon('pipeline')}</span><span><strong>${escapeHtml(item.name)}</strong><small>${item.id === state.selectedPipelineId ? 'Em exibição' : 'Abrir este funil'}</small></span>${item.id === state.selectedPipelineId ? icon('check') : ''}</button>`).join('')}<button type="button" role="option" aria-selected="false" id="new-pipeline"><span>${icon('plus')}</span><span><strong>Criar novo funil</strong><small>Adicionar outro fluxo</small></span></button></div></div></div><div class="pipeline-actions"><button class="ghost-button" id="edit-pipeline">${icon('sliders')} Editar funil</button><button class="primary-button" id="new-deal">${icon('plus')} Novo negócio</button></div></div>${pipelineToolsHtml()}<div class="pipeline-stats"><span><b>${state.pipeline.deals.filter(d=>d.status==='open').length}</b> em aberto</span><span class="won"><b>${state.pipeline.deals.filter(d=>d.status==='won').length}</b> ganhos</span><span class="lost"><b>${state.pipeline.deals.filter(d=>d.status==='lost').length}</b> perdidos</span><span><b>${state.pipeline.deals.filter(d=>d.status==='deleted').length}</b> excluídos</span></div>${pipelineContentHtml()}<div class="pipeline-drop-actions" id="pipeline-drop-actions"><div class="delete" data-deal-drop="delete">${icon('trash')}<strong>Excluir</strong><small>Mover para excluídos</small></div><div class="lost" data-deal-drop="lost">${icon('x')}<strong>Perda</strong><small>Registrar motivo</small></div><div class="won" data-deal-drop="won">${icon('check')}<strong>Ganho</strong><small>Enviar para clientes</small></div></div>`;
  const switcher=document.querySelector('#funnel-switcher'),menu=document.querySelector('#funnel-switcher-menu');
  funnelDropdown=bindFunnelDropdown(switcher,menu);
  document.querySelectorAll('[data-funnel-id]').forEach(button=>button.addEventListener('click',async()=>{const selected=Number(button.dataset.funnelId);await funnelDropdown.close();state.selectedPipelineId=selected;await renderPipeline();}));
  document.querySelector('#new-pipeline').addEventListener('click',async()=>{await funnelDropdown.close();openNewPipeline();});
  document.querySelector('#new-deal').addEventListener('click', () => openNewDeal());
  document.querySelector('#edit-pipeline').addEventListener('click', openPipelineEditor);
  bindLossReasonControls(document.querySelector('#view-pipeline'));
  document.querySelectorAll('[data-new-deal-stage]').forEach(button => button.addEventListener('click', () => openNewDeal(Number(button.dataset.newDealStage))));
  bindPipelineTools();
  bindDealLeadControls({sources:state.leadSources||[],root:document.querySelector('#view-pipeline'),api,onSaved:(id,field,value,saved)=>{const deal=state.pipeline.deals.find(d=>d.id===id);if(deal){deal[field]=value;if(field==='lead_source_id'){deal.lead_source=(state.leadSources||[]).find(source=>source.id===value)||null;deal.lead_source_manual=saved?.lead_source_manual??1;}}},onError:message=>toast('Não foi possível atualizar',message,'error')});
  bindDragAndDrop();bindPipelinePages();restore?.();schedulePipelineLive();
}

function pipelineToolsHtml(){return `<div class="pipeline-filterbar"><label>Período<select id="pipeline-period">${reportPeriodOptions(pipelineFilter,{preferred:pipelineFilter.preset,allowAll:true})}</select></label><label>De<input type="date" id="pipeline-start" value="${pipelineFilter.start}"></label><label>Até<input type="date" id="pipeline-end" value="${pipelineFilter.end}"></label><label>Status<select id="pipeline-status">${[['open','Em aberto'],['won','Ganhos'],['lost','Perdidos'],['deleted','Excluídos'],['all','Todos os negócios']].map(([value,label])=>`<option value="${value}" ${pipelineFilter.status===value?'selected':''}>${label}</option>`).join('')}</select></label><div class="pipeline-view-toggle" role="group" aria-label="Visualização do funil"><button type="button" data-pipeline-view="kanban" aria-pressed="${pipelineFilter.mode==='kanban'}">${icon('pipeline')} Funil</button><button type="button" data-pipeline-view="list" aria-pressed="${pipelineFilter.mode==='list'}">${icon('menu')} Lista</button></div></div><p class="pipeline-filter-note">Abertos: entrada no funil · ganhos e perdidos: fechamento · excluídos: exclusão. Classifique clientes e colaboradores na Lista ou em Conversas para evitar novos leads automáticos.</p>`;}
function pipelineContentHtml(){const p=state.pipeline;if(pipelineFilter.mode==='kanban')return `<div class="pipeline-board" style="grid-template-columns:repeat(${Math.max(3,p.stages.length)},minmax(250px,1fr))">${p.stages.map(stage=>renderStage(stage,p.deals.filter(d=>d.stage_id===stage.id))).join('')}</div>`;return `<div class="pipeline-list-layout pipeline-list-full"><div class="panel pipeline-table-wrap">${pipelineBulkToolbarHtml()}<table class="data-table pipeline-list-table"><thead><tr><th class="deal-select-cell"><input type="checkbox" id="select-visible-deals" aria-label="Selecionar todos os negócios exibidos" ${p.deals.some(deal=>deal.status!=='deleted')?'':'disabled'}></th><th>Negócio</th><th>Contato</th><th>Etapa</th><th>Valor</th><th>Responsável</th><th>Status</th></tr></thead><tbody>${p.deals.slice(0,pipelineListVisible).map(pipelineListRow).join('')||'<tr><td colspan="7">Nenhum negócio neste filtro.</td></tr>'}</tbody></table>${pipelineListVisible<p.deals.length?`<button type="button" class="ghost-button" data-load-pipeline-list style="margin:16px">Carregar mais ${Math.min(pipelineListPageSize,p.deals.length-pipelineListVisible)} negócios (${pipelineListVisible} de ${p.deals.length} exibidos)</button>`:''}</div></div>`;}
function pipelineListRow(deal){
 const p=state.pipeline,deleted=deal.status==='deleted',name=dealBusinessName(deal),stage=p.stages.find(item=>item.id===deal.stage_id)?.name||'—',owner=deal.owner_name||'Sem responsável';
 return `<tr data-deal-list-row="${deal.id}"><td class="deal-select-cell"><input type="checkbox" data-select-deal="${deal.id}" aria-label="Selecionar negócio ${escapeHtml(deal.title)}" ${deleted?'disabled title="Negócio excluído: somente consulta"':''}></td><td><div class="deal-list-record"><div class="deal-list-title"><span class="deal-list-task-slot">${deleted?'':dealTaskButton(deal)}</span><button type="button" class="link-button" data-open-list-deal="${deal.id}" title="${escapeHtml(name)}" ${deleted?'disabled':''}>${escapeHtml(name)}</button></div>${dealLeadFields(deal,state.leadSources||[])}</div></td><td><div class="deal-list-contact"><div class="deal-list-contact-name" title="${escapeHtml(deal.contact_name)}"><span>${escapeHtml(deal.contact_name)}</span></div><label class="deal-list-contact-type"><span>Tipo de contato</span>${deleted?`<strong class="deal-list-type-readonly">${deal.commercial_type?escapeHtml(contactTypes.find(([value])=>value===contactType(deal))?.[1]||'Outros'):'—'}</strong>`:`<select class="deal-contact-type" data-deal-contact-type="${deal.contact_id}" data-source-deal-id="${deal.id}" aria-label="Tipo de contato de ${escapeHtml(deal.contact_name)}">${contactTypes.map(([value,label])=>`<option value="${value}" ${contactType(deal)===value?'selected':''}>${label}</option>`).join('')}</select>`}</label></div></td><td><div class="deal-list-cell-value"><span title="${escapeHtml(stage)}">${escapeHtml(stage)}</span></div></td><td><div class="deal-list-cell-value deal-list-money">${money(deal.value_cents)}</div></td><td><div class="deal-list-cell-value"><span title="${escapeHtml(owner)}">${escapeHtml(owner)}</span></div></td><td><div class="deal-list-cell-value deal-list-status">${({open:'Em aberto',won:'Ganho',lost:'Perdido',deleted:'Excluído'})[deal.status]}</div></td></tr>`;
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

function pipelineBulkToolbarHtml(){return `<div class="deal-bulk-toolbar" id="deal-bulk-toolbar" hidden><div class="deal-bulk-heading"><strong id="deal-selection-count" role="status" aria-live="polite"></strong><button type="button" class="link-button" id="clear-deal-selection">Limpar seleção</button></div><div class="deal-bulk-controls"><label>Ação<select id="deal-bulk-action"><option value="">Escolha uma ação</option><option value="stage">Alterar etapa</option><option value="owner">Alterar responsável</option><option value="classify">Classificar contato</option><option value="won">Marcar como ganho</option><option value="lost">Marcar como perdido</option><option value="delete">Excluir</option></select></label><label data-bulk-field="classify" hidden>Tipo de contato<select id="deal-bulk-contact-type">${contactTypes.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label><label data-bulk-field="stage" hidden>Etapa<select id="deal-bulk-stage">${state.pipeline.stages.map(stage=>`<option value="${stage.id}">${escapeHtml(stage.name)}</option>`).join('')}</select></label><label data-bulk-field="owner" hidden>Responsável<select id="deal-bulk-owner">${state.users.map(user=>`<option value="${user.id}">${escapeHtml(user.name)}</option>`).join('')}</select></label><label data-bulk-field="lost" hidden>Motivo da perda<select id="deal-bulk-reason"><option value="">Selecione o motivo</option></select></label><label data-bulk-field="lost" hidden>Após a perda<select id="deal-bulk-recovery"><option value="">Selecione o tratamento</option><option value="retomada">Retomada</option><option value="remarketing">Remarketing</option><option value="arquivar">Arquivar</option></select></label><button type="button" class="primary-button" id="apply-deal-bulk" disabled>Executar ação</button></div><small>Até 500 negócios por vez. Ganho e perda seguem as automações do funil.</small></div>`;}
function bindPipelineBulk(){
 const toolbar=document.querySelector('#deal-bulk-toolbar');if(!toolbar)return;const master=document.querySelector('#select-visible-deals'),inputs=[...document.querySelectorAll('[data-select-deal]:not(:disabled)')],action=toolbar.querySelector('#deal-bulk-action'),apply=toolbar.querySelector('#apply-deal-bulk');let busy=false;
 const fields=()=>{toolbar.querySelectorAll('[data-bulk-field]').forEach(label=>label.hidden=label.dataset.bulkField!==action.value);apply.disabled=busy||!pipelineSelected.size||!action.value;};
 const sync=()=>{toolbar.hidden=!pipelineSelected.size;toolbar.querySelector('#deal-selection-count').textContent=`${pipelineSelected.size} ${pipelineSelected.size===1?'negócio selecionado':'negócios selecionados'}`;inputs.forEach(input=>{input.checked=pipelineSelected.has(Number(input.dataset.selectDeal));input.closest('tr').classList.toggle('is-selected',input.checked);});master.checked=inputs.length>0&&inputs.every(input=>input.checked);master.indeterminate=pipelineSelected.size>0&&!master.checked;const closed=state.pipeline.deals.some(deal=>pipelineSelected.has(deal.id)&&deal.status!=='open');for(const option of action.options)if(['stage','won','lost'].includes(option.value))option.disabled=closed;if(action.selectedOptions[0]?.disabled)action.value='';fields();};
 inputs.forEach(input=>input.onchange=()=>{const id=Number(input.dataset.selectDeal);if(input.checked){if(pipelineSelected.size>=500){input.checked=false;toast('Limite de seleção','Selecione até 500 negócios por vez.','error');return;}pipelineSelected.add(id);}else pipelineSelected.delete(id);sync();});
 master.onchange=()=>{if(busy)return;if(master.checked&&inputs.length>500){master.checked=false;toast('Limite de seleção','Selecione até 500 negócios por vez.','error');return;}pipelineSelected=master.checked?new Set(inputs.map(input=>Number(input.dataset.selectDeal))):new Set();sync();};
 toolbar.querySelector('#clear-deal-selection').onclick=()=>{if(busy)return;pipelineSelected.clear();sync();};
 action.onchange=async()=>{fields();if(action.value==='lost'){try{const reasons=await api('/api/loss-reasons');toolbar.querySelector('#deal-bulk-reason').innerHTML='<option value="">Selecione o motivo</option>'+reasons.map(reason=>`<option value="${reason.id}">${escapeHtml(reason.name)}</option>`).join('');}catch(error){toast('Não foi possível carregar os motivos',error.message,'error');}}};
 apply.onclick=async()=>{if(busy||!pipelineSelected.size||!action.value)return;const selectedAction=action.value,body={ids:[...pipelineSelected],pipeline_id:state.selectedPipelineId,action:selectedAction};if(selectedAction==='classify')body.commercial_type=toolbar.querySelector('#deal-bulk-contact-type').value;if(selectedAction==='stage')body.stage_id=Number(toolbar.querySelector('#deal-bulk-stage').value);if(selectedAction==='owner')body.owner_id=Number(toolbar.querySelector('#deal-bulk-owner').value);if(selectedAction==='lost'){body.lost_reason_id=Number(toolbar.querySelector('#deal-bulk-reason').value);body.recovery_strategy=toolbar.querySelector('#deal-bulk-recovery').value;if(!body.lost_reason_id||!body.recovery_strategy)return toast('Preencha os dados da perda','Escolha o motivo e o tratamento após a perda.','error');}
 const labels={stage:'alterar a etapa de',owner:'alterar o responsável de',won:'marcar como ganho',lost:'marcar como perdido',delete:'excluir',classify:'classificar os contatos de'};if(!confirm(`Confirma ${labels[selectedAction]} ${body.ids.length} negócio(s) selecionado(s)?${selectedAction==='delete'?' Os contatos serão mantidos.':''}`))return;
 busy=true;toolbar.dataset.busy='true';const scope=scopedPreference('pipeline-bulk');toolbar.querySelectorAll('button,select').forEach(el=>el.disabled=true);inputs.forEach(input=>input.disabled=true);master.disabled=true;
 try{const result=await api('/api/deals/bulk',{method:'POST',body,timeoutMs:90000});if(scope!==scopedPreference('pipeline-bulk'))return;toast('Ação concluída',`${result.updated} negócio(s) atualizado(s).`);await renderPipeline();}catch(error){if(scope!==scopedPreference('pipeline-bulk'))return;toast('Não foi possível executar a ação',error.message,'error');busy=false;delete toolbar.dataset.busy;toolbar.querySelectorAll('button,select').forEach(el=>el.disabled=false);inputs.forEach(input=>input.disabled=false);master.disabled=false;sync();}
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
 const ticket=++pipelineEditorTicket,scope=scopedPreference('pipeline-editor'),pipelineId=state.selectedPipelineId,host=document.querySelector('#pipeline-stage-editor'),form=document.querySelector('#edit-pipeline-form');
 document.querySelector('#edit-pipeline-name').value=state.pipeline.pipeline.name;host.innerHTML=state.pipeline.stages.map(stage=>pipelineStageRow(stage)).join('');bindPipelineEditorRows();
 form.querySelector('[type=submit]').disabled=true;openModal('edit-pipeline-modal');
 try{const data=await api(`/api/pipelines/${pipelineId}/editor`);if(ticket!==pipelineEditorTicket||scope!==scopedPreference('pipeline-editor')||document.querySelector('#edit-pipeline-modal').hidden)return;
 const triggerMap=new Map(data.conversation_rules.map(rule=>[rule.stage_id,rule.trigger_phrases]));for(const row of host.children){const input=row.querySelector('[data-stage-triggers]');if(input&&!input.value)input.value=(triggerMap.get(Number(row.dataset.stageId))||[]).join(', ');}
 form.querySelector('[type=submit]').disabled=false;
 }catch(error){if(ticket===pipelineEditorTicket)toast('Não foi possível carregar as etapas',error.message,'error');}
}

function workflowContext(){const scope=scopedPreference('pipeline-workflow'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};return {api:(path,options={})=>api(path,{...options,headers:{...headers,...options.headers}}),isCurrent:()=>scope===scopedPreference('pipeline-workflow')};}
async function prepareWorkflowMutation(id,body){
 const cached=state.pipeline?.deals?.find(deal=>deal.id===id);if(cached&&Number(body.stage_id||cached.stage_id)===cached.stage_id&&(!body.status||body.status===cached.status))return body;
 if(cached&&state.pipeline.workflow_enabled===false)return body;
 const context=workflowContext(),detail=await context.api(`/api/deals/${id}/workflow`,{fresh:true});if(!context.isCurrent())throw new Error('A empresa selecionada mudou.');if(!detail.enabled)return body;
 if(cached&&`${cached.workflow_uuid}:${cached.workflow_version}`!==detail.etag)throw new Error('O negócio mudou. Atualize a lista antes de mover.');
 const {workflowMovePrompt}=await import('./assets/pipeline-workflow.js'),values=await workflowMovePrompt({...context,detail,toStageId:Number(body.stage_id)||null,status:body.status,canOverride:canUse(state.user,'pipelines.override')});
 if(!values)throw Object.assign(new Error('Movimentação cancelada.'),{code:'WORKFLOW_CANCELLED'});return {...body,...values};
}
async function openBusinessWorkflow(dealId){const context=workflowContext();try{const {openDealWorkflow}=await import('./assets/pipeline-workflow.js');if(!context.isCurrent())return;closeModals();await openDealWorkflow({...context,dealId,canEdit:canUse(state.user,'deals.edit'),canOverride:canUse(state.user,'pipelines.override'),onChange:()=>{if(state.view==='pipeline')void renderPipeline();else if(state.view==='inbox')void refreshInboxLive();}});}catch(error){toast('Não foi possível abrir o histórico',error.message,'error');}}
async function openPipelineWorkflow(pipelineId){const context=workflowContext();try{const {openWorkflowEditor}=await import('./assets/pipeline-workflow.js');if(!context.isCurrent())return;await openWorkflowEditor({...context,pipelineId,loadResources:async()=>{const [users,templates]=await Promise.all([context.api('/api/users?scope=team'),context.api('/api/message-templates')]);return {users:users.filter(user=>user.is_active!==0),templates};},onChange:()=>{toast('Regras atualizadas','O avanço automático por etapas foi atualizado.');if(state.view==='automations')void renderPipelineAutomations();}});}catch(error){toast('Não foi possível abrir as regras',error.message,'error');}}

document.querySelector('#add-pipeline-stage').addEventListener('click', () => {
  const host=document.querySelector('#pipeline-stage-editor'); if(host.children.length>=12)return toast('Limite de etapas','Use no máximo 12 colunas por funil.','error');
  host.insertAdjacentHTML('beforeend',pipelineStageRow()); bindPipelineEditorRows(); host.lastElementChild.querySelector('[data-stage-name]').focus();
});

function dealTaskButton(deal){const activity=taskActivityPresentation(deal.task_activity);return `<button type="button" class="deal-task-button activity-${activity.state}" data-task-activity="${activity.state}" data-create-deal-task="${deal.id}" aria-label="Tarefas de ${escapeHtml(deal.title)}: ${escapeHtml(activity.label)}" title="${escapeHtml(activity.label)}">${icon('calendar')}</button>`;}
function dealContactTypeControl(deal){return `<label class="deal-classification-control">Tipo de contato<select data-deal-contact-type="${deal.contact_id}" data-source-deal-id="${deal.id}" aria-label="Tipo de contato de ${escapeHtml(deal.contact_name||deal.title)}" ${deal.status==='deleted'||!canUse(state.user,'deals.edit')?'disabled':''}>${contactTypes.map(([value,label])=>`<option value="${value}" ${contactType(deal)===value?'selected':''}>${label}</option>`).join('')}</select></label>`;}
function bindDealClassificationControls(root,{closeOnSave=false}={}){const scope=scopedPreference('deal-classification'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};root?.querySelectorAll('[data-deal-contact-type]').forEach(select=>{const previous=select.value;select.disabled=select.disabled||!canUse(state.user,'deals.edit');select.onchange=async()=>{select.disabled=true;try{const saved=await api(`/api/contacts/${select.dataset.dealContactType}/commercial-type`,{method:'PATCH',body:{commercial_type:select.value,source_deal_id:Number(select.dataset.sourceDealId)||undefined},headers});if(scope!==scopedPreference('deal-classification'))return;for(const contact of state.contacts||[])if(Number(contact.id)===saved.id)Object.assign(contact,saved);state.inboxListVersion='';if(closeOnSave)closeModals();toast('Tipo de contato atualizado',saved.commercial_type==='customer'?'O contato está no funil de clientes.':saved.lifecycle?.excluded?'O contato permanece nas conversas e seu histórico foi preservado.':'Classificação salva para todas as áreas.');if(state.view==='pipeline')await renderPipeline();}catch(error){if(scope!==scopedPreference('deal-classification'))return;select.value=previous;select.disabled=false;toast('Não foi possível classificar',error.message,'error');}};});}
function refreshPipelineTaskIndicators(){if(state.view!=='pipeline'||document.hidden)return;document.querySelectorAll('[data-create-deal-task]').forEach(button=>{const deal=state.pipeline?.deals.find(item=>String(item.id)===button.dataset.createDealTask);if(!deal)return;const activity=taskActivityPresentation(deal.task_activity);button.className=`deal-task-button activity-${activity.state}`;button.dataset.taskActivity=activity.state;button.title=activity.label;button.setAttribute('aria-label',`Tarefas de ${deal.title}: ${activity.label}`);});}
setInterval(refreshPipelineTaskIndicators,30000);
function renderStage(stage, deals, showCreateCard = false) {

  return `<section class="stage-column" data-stage="${stage.id}"><header class="stage-header"><i class="stage-dot" style="background:${stage.color}"></i><strong>${escapeHtml(stage.name)}</strong><b>${deals.length}</b><span>${money(deals.reduce((sum, deal) => sum + deal.value_cents, 0), true)}</span></header>${deals.slice(0,pipelineStageVisible.get(stage.id)||pipelineStagePageSize).map(renderPipelineCard).join('')}${pipelineStageMore(stage.id,Math.min(deals.length,pipelineStageVisible.get(stage.id)||pipelineStagePageSize),deals.length)}</section>`;
}

function renderPipelineCard(deal){return `<article class="deal-item ${deal.status}" draggable="${deal.status === 'open'}" data-deal="${deal.id}">${deal.status!=='deleted'?dealTaskButton(deal):''}<div class="deal-person-heading"><span class="mini-avatar">${initials(dealPersonName(deal))}</span><h3 data-person-name>${escapeHtml(dealBusinessName(deal))}</h3></div>${deal.status !== 'open' ? `<span class="deal-status ${deal.status}">${deal.status==='deleted'?'Excluído':deal.status === 'won' ? 'Ganho' : `Perdido · ${escapeHtml(deal.lost_reason || '')}`}</span>` : ''}<div class="deal-bottom"><span class="deal-value">${money(deal.value_cents)}</span><span class="score-pill">${deal.score || 0}% fit</span></div><label class="deal-owner-control"><span class="mini-avatar">${escapeHtml(deal.owner_avatar || (deal.owner_name?initials(deal.owner_name):'—'))}</span><span>Responsável</span><select data-deal-owner="${deal.id}" ${deal.status==='deleted'?'disabled':''} aria-label="Responsável pelo negócio ${escapeHtml(deal.title)}"><option value="">- Selecionar atendente -</option>${state.users.map(user=>`<option value="${user.id}" ${Number(user.id)===Number(deal.owner_id)?'selected':''}>${escapeHtml(user.name)}</option>`).join('')}</select></label>${dealLeadFields(deal,state.leadSources||[])}${dealContactTypeControl(deal)}<label class="mobile-stage-control">Mover para<select data-deal-stage="${deal.id}" ${deal.status==='deleted'?'disabled':''}>${state.pipeline.stages.map(option => `<option value="${option.id}" ${option.id === deal.stage_id ? 'selected' : ''}>${escapeHtml(option.name)}</option>`).join('')}</select></label></article>`;}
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
  let dragged; let moved = false;
  document.querySelectorAll('.deal-item').forEach(item => {
    item.ondragstart = event => { dragged = item; moved = true; item.classList.add('dragging'); document.body.classList.add('pipeline-drag-active'); event.dataTransfer.effectAllowed='move'; event.dataTransfer.setData('text/plain',item.dataset.deal); };
    item.ondragend = () => { item.classList.remove('dragging'); document.body.classList.remove('pipeline-drag-active'); document.querySelectorAll('.stage-column,[data-deal-drop]').forEach(c=>c.classList.remove('dragover')); setTimeout(()=>{moved=false;},40); };
    item.onclick = event => { if (!moved && !event.target.closest('button,select,label')) { const deal=state.pipeline.deals.find(entry=>entry.id===Number(item.dataset.deal)); if(deal&&deal.status!=='deleted')openDealEditor(deal); } };
  });
  document.querySelectorAll('.stage-column').forEach(column => {
    column.ondragover = event => { event.preventDefault(); column.classList.add('dragover'); };
    column.ondragleave = () => column.classList.remove('dragover');
    column.ondrop = async event => {
      event.preventDefault(); column.classList.remove('dragover'); if (!dragged) return;
      const previous = dragged.parentElement; column.insertBefore(dragged,column.querySelector('[data-load-pipeline-stage]')); dragged.classList.add('just-moved');
      const scope=pipelineLiveContext();
      try { const updated=await api(`/api/deals/${dragged.dataset.deal}`, { method: 'PATCH', body: { stage_id: Number(column.dataset.stage) } });if(scope!==pipelineLiveContext()||state.view!=='pipeline')return;const cached=state.pipeline.deals.find(deal=>deal.id===updated.id);if(cached)Object.assign(cached,updated);reconcilePipelineOrder();toast('Funil atualizado', 'A oportunidade foi movida para a nova etapa.'); }
      catch(error){ if(scope!==pipelineLiveContext()||state.view!=='pipeline')return;previous.insertBefore(dragged,previous.querySelector('[data-load-pipeline-stage]'));reconcilePipelineOrder();if(error.code!=='WORKFLOW_CANCELLED')toast('Não foi possível mover',error.message,'error'); }
      finally { setTimeout(()=>dragged?.classList.remove('just-moved'),350); }
    };
  });
  document.querySelectorAll('[data-deal-stage]').forEach(select => select.onchange = async () => {
    select.disabled=true;const scope=pipelineLiveContext();
    try{const updated=await api(`/api/deals/${select.dataset.dealStage}`,{method:'PATCH',body:{stage_id:Number(select.value)}});if(scope!==pipelineLiveContext()||state.view!=='pipeline')return;const deal=state.pipeline.deals.find(item=>item.id===updated.id);if(deal)Object.assign(deal,updated);reconcilePipelineOrder();toast('Funil atualizado','A oportunidade foi movida para a nova etapa.');}
    catch(error){if(scope===pipelineLiveContext())toast('Não foi possível mover',error.message,'error');}finally{select.disabled=false;}
  });
  document.querySelectorAll('[data-deal-owner]').forEach(select=>select.onchange=async event=>{
    event.stopPropagation();select.disabled=true;const scope=pipelineLiveContext();
    try{const updated=await api(`/api/deals/${select.dataset.dealOwner}`,{method:'PATCH',body:{owner_id:select.value?Number(select.value):null}});if(scope!==pipelineLiveContext()||state.view!=='pipeline')return;const deal=state.pipeline.deals.find(item=>item.id===Number(select.dataset.dealOwner));if(deal)Object.assign(deal,updated);const avatar=select.closest('.deal-owner-control')?.querySelector('.mini-avatar');if(avatar)avatar.textContent=updated.owner_avatar||(updated.owner_name?initials(updated.owner_name):'—');reconcilePipelineOrder();toast('Responsável alterado',`${updated.owner_name || 'A pessoa escolhida'} agora cuida deste negócio.`);}
    catch(error){if(scope===pipelineLiveContext())toast('Não foi possível alterar',error.message,'error');}finally{select.disabled=false;}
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
      if(zone.dataset.dealDrop==='won'){try{await api(`/api/deals/${id}`,{method:'PATCH',body:{status:'won'}});toast('Negócio ganho','O contato foi enviado para clientes.');await renderPipeline();}catch(error){toast('Não foi possível concluir',error.message,'error');}}
      if(zone.dataset.dealDrop==='lost')await openLossDialog(id);
      if(zone.dataset.dealDrop==='delete'&&confirm('Excluir este negócio do funil? Ele ficará na lista de excluídos e o contato continuará salvo.')){try{await api(`/api/deals/${id}`,{method:'DELETE'});toast('Negócio excluído','O card foi removido e o contato foi mantido.');await renderPipeline();}catch(error){toast('Não foi possível excluir',error.message,'error');}}
    };
  });
}
function canManageLossReasons(){return ['create','edit','delete','reorder'].some(action=>canUse(state.user,`loss_reasons.${action}`));}
function bindLossReasonControls(root){root?.querySelectorAll('[data-manage-loss-reasons]').forEach(button=>button.onclick=()=>void manageLossReasons());}
async function manageLossReasons(){
 const headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken},scope=scopedPreference('loss-reasons'),fromLoss=!document.querySelector('#loss-modal').hidden,selected=document.querySelector('#loss-reason-select').value;
 try{
  const {openLossReasonManager}=await import('./assets/loss-reasons.js');
  await openLossReasonManager({permissions:Object.fromEntries(['create','edit','delete','reorder'].map(action=>[action,canUse(state.user,`loss_reasons.${action}`)])),api:(path,options={})=>api(path,{...options,headers}),isCurrent:()=>scope===scopedPreference('loss-reasons'),onClose:async changed=>{
   if(!changed||scope!==scopedPreference('loss-reasons'))return;
   if(fromLoss){const reasons=await api('/api/loss-reasons',{fresh:true});document.querySelector('#loss-reason-empty').hidden=reasons.length>0;document.querySelector('#loss-reason-select').innerHTML='<option value="">Selecione…</option>'+reasons.map(reason=>`<option value="${reason.id}">${escapeHtml(reason.name)}</option>`).join('');document.querySelector('#loss-reason-select').value=reasons.some(reason=>String(reason.id)===selected)?selected:'';}
   else if(state.view==='pipeline')await renderPipeline();
   else if(state.view==='qualification')await renderQualification();
   else if(state.view==='overview')await renderOverview();
  }});
 }catch(error){toast('Não foi possível abrir os motivos',error.message,'error');}
}
async function openLossDialog(dealId){document.querySelector('#loss-modal [data-manage-loss-reasons]').hidden=!canManageLossReasons();const reasons=await api('/api/loss-reasons');document.querySelector('#loss-reason-empty').hidden=reasons.length>0;document.querySelector('#loss-form [name=deal_id]').value=dealId;document.querySelector('#loss-reason-select').innerHTML=`<option value="">Selecione…</option>${reasons.map(reason=>`<option value="${reason.id}">${escapeHtml(reason.name)}</option>`).join('')}`;openModal('loss-modal');}

function openDealDetail(id,loadedDeal=null){return openDealPage(id,loadedDeal);}
function openDealEditor(deal){if(deal)return openDealPage(deal.id,deal);}
function openDealPage(id,record=null){closeModals();return navigate('deal',{dealId:Number(id),record});}
let dealWorkspaceController=null;
async function renderDealPage(payload={}){
 const dealId=Number(payload?.dealId||dealIdFromHash(location.hash)||state.activeDealId);if(!Number.isSafeInteger(dealId)||dealId<1)throw new Error('Negócio não encontrado.');state.activeDealId=dealId;
 const scope=scopedPreference('deal-page'),token=navigationToken,headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken},isCurrent=()=>scope===scopedPreference('deal-page')&&token===navigationToken&&state.view==='deal'&&state.activeDealId===dealId;
 const scopedApi=(path,options={})=>{if(!isCurrent())throw Object.assign(new Error('A visualização mudou.'),{staleRequest:true});return api(path,{...options,headers:{...headers,...options.headers}});};
 const {renderDealWorkspace}=await import('./assets/deal-workspace.js');if(!isCurrent())return;
 const controller=await renderDealWorkspace(document.querySelector('#view-deal'),{dealId,api:scopedApi,isCurrent,canEdit:canUse(state.user,'deals.edit'),canDelete:canUse(state.user,'deals.delete'),icon,notify:toast,
  prepareMutation:async(deal,body)=>{
   if(!body.stage_id&&!body.status)return body;const cancelled=()=>Object.assign(new Error('Movimentação cancelada.'),{code:'WORKFLOW_CANCELLED'}),detail=await scopedApi(`/api/deals/${deal.id}/workflow`,{fresh:true});
   if(!isCurrent())throw cancelled();if(detail.deal.workflow_uuid!==deal.workflow_uuid||detail.etag!==`${deal.workflow_uuid}:${deal.workflow_version}`)throw new Error('O negócio mudou. Atualize a página antes de mover.');
   const target=body.stage_id?detail.stages.find(stage=>Number(stage.id)===Number(body.stage_id)):null;let prepared={...body,workflow_expected_version:detail.etag};
   if(target?.type==='WON')prepared.status='won';else if(['LOST','ARCHIVED'].includes(target?.type))prepared.status='lost';
   if(detail.enabled){const {workflowMovePrompt}=await import('./assets/pipeline-workflow.js'),values=await workflowMovePrompt({api:scopedApi,isCurrent,detail,toStageId:Number(body.stage_id)||null,status:prepared.status,canOverride:canUse(state.user,'pipelines.override')});if(!values||!isCurrent())throw cancelled();prepared={...prepared,...values};}
   if(prepared.status==='lost'&&!prepared.lost_reason_id&&!prepared.lost_reason){const {lossFields}=await import('./assets/inbox-stage-transition.js');if(!isCurrent())throw cancelled();const values=await lossFields(scopedApi,isCurrent);if(!values||!isCurrent())throw cancelled();prepared={...prepared,...values};}
   return prepared;
  },
  onBack:deal=>{state.selectedPipelineId=deal.pipeline_id;void navigate('pipeline',{refresh:true});},onDeleted:deal=>{if(isCurrent()){state.selectedPipelineId=deal.pipeline_id;void navigate('pipeline',{refresh:true});}},onConversation:deal=>void navigate('inbox',deal.conversation_id),onTasks:deal=>void openContextTasks({deal}),onWorkflow:deal=>void openBusinessWorkflow(deal.id),onIntegrations:()=>void navigate('meta'),onSaved:()=>{state.inboxListVersion='';recentViews.delete('pipeline');recentViews.delete('contacts');}});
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
  host.innerHTML=`<div class="deal-edit-top"><div><div class="modal-icon">${icon('sliders')}</div><p class="overline">Editar oportunidade</p></div>${deal.conversation_id?`<button type="button" class="ghost-button deal-conversation-top" data-open-deal-conversation="${deal.conversation_id}">${icon('message')} Ir para a conversa</button>`:''}</div><h2>${escapeHtml(deal.title)}</h2><p>Atualize os dados do negócio e do contato. Somente o nome do negócio e a etapa são obrigatórios.</p><form id="deal-edit-form" class="deal-edit-form"><label>Nome do negócio<input name="title" maxlength="160" value="${escapeHtml(deal.title)}" required></label><div class="form-grid-two"><label>Contato<input name="contact_name" maxlength="120" value="${escapeHtml(deal.contact_name||'')}"></label><label>Empresa<input name="company" maxlength="120" value="${escapeHtml(deal.company||'')}"></label></div><div class="form-grid-two"><label>Telefone<input name="phone" maxlength="30" value="${escapeHtml(phone)}"></label><label>E-mail<input name="email" type="email" maxlength="160" value="${escapeHtml(deal.email||'')}"></label></div><label>Segmento<input name="segment" maxlength="100" value="${escapeHtml(deal.segment||'')}"></label><div class="form-grid-two"><label>Etapa<select name="stage_id" required>${state.pipeline.stages.map(stage=>`<option value="${stage.id}" ${stage.id===deal.stage_id?'selected':''}>${escapeHtml(stage.name)}</option>`).join('')}</select></label><label>Valor estimado (R$)<input name="value" type="number" min="0" step="0.01" value="${(Number(deal.value_cents)||0)/100}"></label></div><div class="form-grid-two"><label>Previsão de fechamento<input name="expected_close_at" type="date" value="${escapeHtml(String(deal.expected_close_at||'').slice(0,10))}"></label><label>Fit comercial (%)<input name="score" type="number" min="0" max="100" value="${Number(deal.score)||0}"></label></div><label class="sdr-notes-field"><span>Anotação do SDR</span><textarea name="sdr_notes" rows="4" maxlength="1000" placeholder="Registre contexto da abordagem, objeções, combinados e próximos passos…">${escapeHtml(deal.sdr_notes||'')}</textarea><small>Esta anotação fica vinculada ao contato e disponível para toda a equipe.</small></label><div class="modal-actions"><button type="button" class="ghost-button" data-cancel-deal-edit>Cancelar</button><button type="submit" class="primary-button">Salvar alterações</button></div></form>`;
  openModal('detail-modal');
  host.querySelector('#deal-edit-form').insertAdjacentHTML('afterbegin',dealContactTypeControl(deal));bindDealClassificationControls(host,{closeOnSave:true});
  host.querySelector('#deal-edit-form').insertAdjacentHTML('beforeend',`<button type="button" class="ghost-button" data-deal-workflow="${deal.id}">Histórico e automação do negócio</button>`);
  host.querySelector('[data-deal-workflow]').onclick=()=>void openBusinessWorkflow(deal.id);
  host.querySelector('#deal-edit-form').insertAdjacentHTML('afterbegin',`<div class="form-grid-two"><label>Origem<select name="lead_source_id" aria-label="Origem">${leadSourceOptions(state.leadSources||[],deal.lead_source_id)}</select></label><label>Intenção<select name="lead_temperature" aria-label="Intenção">${temperatureOptions(deal.lead_temperature)}</select></label></div>`);
  host.querySelector('#deal-edit-form .form-grid-two').insertAdjacentHTML('afterend',`<details class="deal-origin-disclosure"><summary>Rastreamento de origem</summary>${dealOriginDetails(deal)}</details>`);
  host.querySelector('[data-cancel-deal-edit]').addEventListener('click',closeModals);
  host.querySelector('[data-open-deal-conversation]')?.addEventListener('click',event=>{closeModals();navigate('inbox',Number(event.currentTarget.dataset.openDealConversation));});
  if(String(deal.phone||'').startsWith('instagram:')){const phoneInput=host.querySelector('#deal-edit-form input[name=phone]');if(phoneInput){phoneInput.value='Instagram Direct';phoneInput.disabled=true;}}
  host.querySelector('#deal-edit-form').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;const button=form.querySelector('[type=submit]');const values=Object.fromEntries(new FormData(form));button.disabled=true;button.textContent='Salvando…';try{await api(`/api/deals/${deal.id}`,{method:'PATCH',body:{lead_source_id:values.lead_source_id?Number(values.lead_source_id):null,lead_temperature:values.lead_temperature||null,title:values.title,stage_id:Number(values.stage_id),value_cents:Math.round(Number(values.value||0)*100),score:Number(values.score||0),expected_close_at:values.expected_close_at||null,contact:{name:values.contact_name,company:values.company,phone:values.phone,email:values.email,segment:values.segment,notes:values.sdr_notes}}});closeModals();toast('Lead atualizado','As alterações já aparecem no funil.');await renderPipeline();}catch(error){toast('Não foi possível editar',error.message,'error');button.disabled=false;button.textContent='Salvar alterações';}});
}

function contactReadQuery(){
 const contactScope=scopedPreference('contact-browser');
  let activeFilters={},browserPrefs={};
  try{activeFilters=JSON.parse(localStorage.getItem(scopedPreference('contact-filters'))||'{}')||{};browserPrefs=JSON.parse(localStorage.getItem(contactScope)||'{}')||{};}catch{}
  const initialPage=Number.isSafeInteger(browserPrefs.page)&&browserPrefs.page>0?browserPrefs.page:1;
  const initialQuery=new URLSearchParams({...activeFilters,q:browserPrefs.q||'',scope:browserPrefs.scope||'all',page:String(initialPage)});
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
async function renderContacts() {
  setLoading('#view-contacts');
  const {contactScope,browserPrefs,initialQuery,activeFilters:storedFilters}=contactReadQuery();let activeFilters=storedFilters;
  const [initialContacts,organizations]=await Promise.all([api(`/api/contacts/page?${initialQuery}`),api('/api/organizations')]);
  if(contactScope!==scopedPreference('contact-browser'))return;
  let contactResponse=initialContacts;
  state.organizations=organizations;
  const rememberContacts=items=>{state.contacts=[...new Map([...state.contacts.filter(c=>state.selectedContacts.has(c.id)),...items].map(c=>[c.id,c])).values()];};
  rememberContacts(contactResponse.items);
  if(state.contactViewScope!==contactScope){state.contactViewScope=contactScope;state.contactViewChoice=['people','companies'].includes(browserPrefs.view);state.contactView=browserPrefs.view==='companies'?'companies':'people';}
  if(state.contactView==='companies'){
    document.querySelector('#view-contacts').innerHTML=`<div class="section-head"><div><h2>Empresas</h2><p>Cada empresa pode reunir vários contatos e oportunidades.</p></div><div class="section-actions"><button class="primary-button" id="new-organization">${icon('plus')} Nova empresa</button></div></div><div class="table-panel"><div class="table-toolbar contact-toolbar"><div class="contact-search-group">${contactViewSelectorHtml()}<div class="inbox-search">${icon('search')}<input id="organization-search" placeholder="Pesquisar empresa" aria-label="Pesquisar empresas" value="${escapeHtml(browserPrefs.companyQuery||'')}" /></div></div></div></div><div class="organization-grid">${state.organizations.map(org=>`<article class="panel organization-card" data-organization-id="${org.id}"><span class="mini-avatar">${initials(org.name)}</span><div><h3>${escapeHtml(org.name)}</h3><p>${org.contact_count} contato(s) · ${money(org.pipeline_value)} em aberto</p>${org.segment?`<span class="stage-badge">${escapeHtml(org.segment)}</span>`:''}</div></article>`).join('')||'<div class="empty-state"><h3>Nenhuma empresa</h3><p>Crie a primeira empresa e vincule seus contatos.</p></div>'}</div>`;
    bindContactViewSelector(contactScope);
    const organizationSearch=document.querySelector('#organization-search');const filterOrganizations=()=>{const query=organizationSearch.value.trim().toLocaleLowerCase('pt-BR');document.querySelectorAll('#view-contacts [data-organization-id]').forEach(card=>{card.hidden=!card.textContent.toLocaleLowerCase('pt-BR').includes(query);});try{const saved=JSON.parse(localStorage.getItem(contactScope)||'{}')||{};localStorage.setItem(contactScope,JSON.stringify({...saved,companyQuery:organizationSearch.value}));}catch{}};organizationSearch.addEventListener('input',filterOrganizations);filterOrganizations();
    document.querySelector('#new-organization').addEventListener('click',async()=>{const name=prompt('Nome da empresa');if(!name)return;try{await api('/api/organizations',{method:'POST',body:{name}});toast('Empresa criada','Agora ela pode receber vários contatos.');await renderContacts();}catch(error){toast('Não foi possível criar',error.message,'error');}});return;
  }
  document.querySelector('#view-contacts').innerHTML = `<div class="section-head contact-section-head"><div><h2>Contatos</h2><p><span class="stage-badge contact-total-count">${contactResponse.total} contatos</span>Uma visão única de cada pessoa, sua origem e o funil atual.</p></div><div class="section-actions contact-transfer-actions"><button type="button" class="ghost-button" id="import-contacts">${contactTransferIcon('import')} Importar contatos</button><button type="button" class="ghost-button" id="export-contacts">${contactTransferIcon('export')} Exportar contatos</button><button type="button" class="primary-button" id="new-manual-conversation" data-permission="conversations.create">${icon('plus')} Nova conversa</button></div></div><div class="table-panel"><div class="table-toolbar contact-toolbar"><div class="contact-search-group">${contactViewSelectorHtml()}<div class="inbox-search">${icon('search')}<input id="contact-search" placeholder="Pesquisar nome ou empresa" aria-label="Pesquisar contatos" /></div></div><div class="bulk-actions contact-selection-actions" role="group" aria-label="Ações nos contatos selecionados"><span id="contact-toolbar-selection" role="status">Selecione contatos para agir</span><button type="button" class="ghost-button" id="contacts-to-campaign" disabled>${icon('send')} Disparo</button><button type="button" class="ghost-button danger-outline" id="delete-contacts" disabled>${icon('trash')} Excluir</button></div></div><div class="contact-table-scroll" tabindex="0" role="region" aria-label="Lista de contatos"><table class="data-table contact-table"><thead><tr><th><input type="checkbox" id="select-all-contacts" aria-label="Selecionar contatos desta página"></th><th>Contato</th><th>Empresa</th><th>Funil</th><th>Etapa</th><th>Canal de aquisição</th><th>Valor</th><th>Fit</th></tr></thead><tbody id="contact-body"></tbody></table></div></div>`;
  document.querySelector('#view-contacts .table-toolbar').insertAdjacentHTML('afterend',`<details class="contact-filters contact-filter-disclosure" aria-label="Filtros de contatos"><summary class="contact-filters-heading"><span>${icon('sliders')}<strong>Filtros</strong><small id="contact-filter-count"></small></span>${icon('chevron')}</summary><div class="contact-filter-body"><div class="contact-filter-grid"><label><span>Pesquisar por</span><span class="contact-filter-control"><select id="contact-search-scope" aria-label="Pesquisar por"><option value="all">Nome ou empresa</option><option value="name">Somente contato</option><option value="company">Somente empresa</option></select></span></label><label><span>Empresa</span><span class="contact-filter-control"><select id="contact-company-filter"><option value="">Todas</option>${state.organizations.map(org=>`<option value="${org.id}">${escapeHtml(org.name)}</option>`).join('')}</select></span></label><label><span>Funil</span><span class="contact-filter-control"><select id="contact-pipeline-filter"><option value="">Todos</option>${contactResponse.options.pipelines.map(({id,name})=>`<option value="${id}">${escapeHtml(name)}</option>`).join('')}</select></span></label><label><span>Etapa comercial</span><span class="contact-filter-control"><select id="contact-stage-filter"><option value="">Todas</option>${contactResponse.options.stages.map(value=>`<option>${escapeHtml(value)}</option>`).join('')}</select></span></label><label><span>Canal de aquisição</span><span class="contact-filter-control"><select id="contact-acquisition-filter"><option value="">Todos</option>${contactResponse.options.acquisition.map(value=>`<option>${escapeHtml(value)}</option>`).join('')}</select></span></label><label><span>Qualificação</span><span class="contact-filter-control"><select id="contact-qualification-filter"><option value="">Todas</option><option value="lead">Lead</option><option value="mql">MQL</option><option value="sql">SQL</option><option value="customer">Cliente</option></select></span></label><label><span>Ciclo</span><span class="contact-filter-control"><select id="contact-lifecycle-filter"><option value="">Todos</option><option value="lead">Em prospecção</option><option value="customer">Cliente</option><option value="inactive">Inativo/retomada</option></select></span></label></div><footer class="contact-filter-footer"><button type="button" class="ghost-button" id="clear-contact-filters">Limpar filtros</button><button type="button" class="primary-button" id="apply-contact-filters">Salvar e aplicar</button></footer></div></details>`);
  bindViewLinks();
  bindContactRows();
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
  const saveBrowserPrefs=()=>{try{localStorage.setItem(contactScope,JSON.stringify({...browserPrefs,view:state.contactViewChoice?state.contactView:'',q:document.querySelector('#contact-search').value,scope:document.querySelector('#contact-search-scope').value,page:contactPageNumber}));}catch{}};
  const paintContactPage=()=>{
    const page=contactResponse;contactPageNumber=page.page;
    contactBody.innerHTML=contactRows(page.items)||'<tr><td colspan="8" class="empty-table">Nenhum contato encontrado.</td></tr>';
    const start=page.matched?(page.page-1)*page.page_size+1:0,end=start?start+page.items.length-1:0;
    document.querySelector('#contact-page-status').textContent=`Página ${page.page} de ${page.pages} · ${start}–${end} de ${page.matched} contatos`;
    document.querySelector('#contact-page-prev').disabled=page.page<=1;
    document.querySelector('#contact-page-next').disabled=page.page>=page.pages;
    contactBody.removeAttribute('aria-busy');
    bindContactRows();updateContactSelectionState();
  };
  const requestContactPage=async(page=1)=>{
    const version=++requestVersion,q=document.querySelector('#contact-search').value.trim(),scope=document.querySelector('#contact-search-scope').value;
    contactBody.setAttribute('aria-busy','true');
    document.querySelector('#contact-page-prev').disabled=true;document.querySelector('#contact-page-next').disabled=true;
    document.querySelector('#contact-page-status').textContent='Atualizando contatos…';
    try{
      const params=new URLSearchParams({...activeFilters,q,scope,page:String(page)});
      const response=await api(`/api/contacts/page?${params}`);
      if(version!==requestVersion||contactScope!==scopedPreference('contact-browser')||state.view!=='contacts'||!contactBody.isConnected)return;
      if(q!==document.querySelector('#contact-search').value.trim())return;
      contactResponse=response;rememberContacts(response.items);paintContactPage();saveBrowserPrefs();
    }catch(error){
      if(version!==requestVersion||contactScope!==scopedPreference('contact-browser')||!contactBody.isConnected)return;
      paintContactPage();document.querySelector('#contact-page-status').textContent='Não foi possível atualizar. Lista anterior mantida.';
      toast('Contatos não atualizados',error.message,'error');
    }
  };
  const applyContactFilters=()=>{clearTimeout(searchTimer);requestVersion++;contactPageNumber=1;saveBrowserPrefs();searchTimer=setTimeout(()=>requestContactPage(1),180);};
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
  return items.map(c => {const hasBusiness=Number(c.deal_id)>0;return `<tr class="contact-row-clickable" data-contact="${c.id}"><td><input type="checkbox" data-select-contact="${c.id}" ${state.selectedContacts.has(c.id) ? 'checked' : ''} aria-label="Selecionar ${escapeHtml(c.name)}"></td><td><div class="contact-cell">${contactAvatar(c,'avatar')}<span><strong>${escapeHtml(c.name)}</strong><span>${escapeHtml(String(c.phone||'').startsWith('instagram:')?'Instagram Direct':c.phone)}</span></span></div></td><td>${escapeHtml(c.company || '—')}</td><td><span class="funnel-badge">${escapeHtml(hasBusiness?c.pipeline_name||'—':'—')}</span></td><td><span class="stage-badge">${escapeHtml(hasBusiness?c.stage_name||'—':'—')}</span></td><td><span class="acquisition-badge">${escapeHtml(c.acquisition_channel || 'Cadastro manual')}</span></td><td><strong>${hasBusiness?money(c.value_cents):'—'}</strong></td><td><span class="score-pill">${hasBusiness?`${c.score||0}%`:'—'}</span></td></tr>`;}).join('');
}

function bindContactRows() {
  document.querySelectorAll('[data-select-contact]').forEach(box => box.addEventListener('click', event => event.stopPropagation()));
  document.querySelectorAll('[data-select-contact]').forEach(box => box.addEventListener('change', () => { const id=Number(box.dataset.selectContact); box.checked ? state.selectedContacts.add(id) : state.selectedContacts.delete(id); updateBulkActions();updateContactSelectionState(); }));
  document.querySelectorAll('[data-contact]').forEach(row => row.addEventListener('click', () => openContactDetail(Number(row.dataset.contact))));
  updateBulkActions();
}

function updateBulkActions() { const count=state.selectedContacts.size; ['contacts-to-campaign','delete-contacts'].forEach(id=>{const el=document.querySelector(`#${id}`);if(el)el.disabled=!count;});const status=document.querySelector('#contact-toolbar-selection');if(status)status.textContent=count?`${count} selecionado${count===1?'':'s'}`:'Selecione contatos para agir'; }

function openContactDetail(id) {
  const c=state.contacts.find(item=>item.id===id); if(!c)return;
  const fields=parseJson(c.custom_fields),hasBusiness=Number(c.deal_id)>0;const temperature=hasBusiness?({cold:'Baixa',warm:'Média',hot:'Alta'})[c.lead_temperature]||'Não classificado':'—';
  document.querySelector('#detail-modal-content').innerHTML=`<div class="contact-popup-head">${contactAvatar(c,'avatar')}<div><p class="overline">Contato desde ${new Date(c.created_at).toLocaleDateString('pt-BR')}</p><h2>${escapeHtml(c.name)}</h2><p>${escapeHtml(c.company||'Sem empresa')} · ${escapeHtml(String(c.phone||'').startsWith('instagram:')?'Instagram Direct':c.phone)}</p></div><button class="ghost-button" id="edit-contact">Editar</button></div><div class="detail-summary-grid"><span><small>Funil</small><strong>${escapeHtml(hasBusiness?c.pipeline_name||'—':'—')}</strong></span><span><small>Etapa</small><strong>${escapeHtml(hasBusiness?c.stage_name||'—':'—')}</strong></span><span><small>Intenção</small><strong>${escapeHtml(temperature)}</strong></span><span><small>Canal de aquisição</small><strong>${escapeHtml(c.acquisition_channel||'Cadastro manual')}</strong></span><span><small>E-mail do contato</small><strong>${escapeHtml(c.email||'—')}</strong></span><span><small>Rede social</small><strong>${escapeHtml(fields.social||'—')}</strong></span><span><small>Telefone da empresa</small><strong>${escapeHtml(c.company_phone||'—')}</strong></span><span><small>E-mail da empresa</small><strong>${escapeHtml(c.company_email||'—')}</strong></span><span><small>Redes da empresa</small><strong>${escapeHtml(c.company_socials||'—')}</strong></span><span><small>Segmento</small><strong>${escapeHtml(c.company_segment||c.segment||'—')}</strong></span><span><small>Site</small><strong>${escapeHtml(c.company_website||'—')}</strong></span><span><small>Valor</small><strong>${hasBusiness?money(c.value_cents):'—'}</strong></span></div><h3 class="timeline-title">Linha do tempo</h3><div class="contact-timeline"><span><i></i><div><strong>Contato criado</strong><small>${new Date(c.created_at).toLocaleString('pt-BR')}</small></div></span><span><i></i><div><strong>Última atualização</strong><small>${new Date(c.updated_at||c.created_at).toLocaleString('pt-BR')}</small></div></span><span><i></i><div><strong>${escapeHtml(hasBusiness?c.pipeline_name||'—':'—')} · ${escapeHtml(hasBusiness?c.stage_name||'—':'—')}</strong><small>Canal: ${escapeHtml(c.acquisition_channel||'Cadastro manual')}</small></div></span></div>`; openModal('detail-modal');
  document.querySelector('#edit-contact').addEventListener('click',()=>{const host=document.querySelector('#detail-modal-content');host.innerHTML=`<p class="overline">Editar pessoa</p><h2>${escapeHtml(c.name)}</h2><form id="contact-edit-form"><label>Nome<input name="name" value="${escapeHtml(c.name)}" required></label><label>Foto do contato (URL HTTPS)<input name="profile_picture_url" type="url" value="${escapeHtml(c.profile_picture_url||'')}" placeholder="https://..."></label><label>Telefone<input name="phone" value="${escapeHtml(String(c.phone||'').startsWith('instagram:')?'Instagram Direct':c.phone)}" required></label><label>E-mail<input name="email" type="email" value="${escapeHtml(c.email||'')}"></label><label>Empresa<select name="organization_id"><option value="">Sem empresa</option>${state.organizations.map(org=>`<option value="${org.id}" ${Number(org.id)===Number(c.organization_id)?'selected':''}>${escapeHtml(org.name)}</option>`).join('')}</select></label><label>Segmento<input name="segment" value="${escapeHtml(c.segment||'')}"></label><label>Observações<textarea name="notes" rows="3">${escapeHtml(c.notes||'')}</textarea></label><div class="modal-actions"><button type="button" class="ghost-button" data-close-modal>Cancelar</button><button class="primary-button">Salvar</button></div></form>`;host.querySelector('[data-close-modal]').addEventListener('click',closeModals);if(String(c.phone||'').startsWith('instagram:'))host.querySelector('#contact-edit-form input[name=phone]').disabled=true;host.querySelector('#contact-edit-form').addEventListener('submit',async event=>{event.preventDefault();const body=Object.fromEntries(new FormData(event.currentTarget));body.organization_id=body.organization_id?Number(body.organization_id):null;try{await api(`/api/contacts/${c.id}`,{method:'PATCH',body});closeModals();toast('Contato atualizado','A pessoa continua vinculada ao histórico e às oportunidades.');await renderContacts();}catch(error){toast('Não foi possível salvar',error.message,'error');}});});
}

function contactTransferIcon(direction){return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 16v4h16v-4"/><path d="${direction==='import'?'M12 3v12m-5-5 5 5 5-5':'M12 15V3m-5 5 5-5 5 5'}"/></svg>`;}
function contactTransferContext(){const scope=scopedPreference('contact-transfer'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};return {isCurrent:()=>scope===scopedPreference('contact-transfer')&&state.view==='contacts',api:(path,options={})=>{if(scope!==scopedPreference('contact-transfer'))throw new Error('A empresa ativa mudou. Reabra Contatos para continuar.');return api(path,{...options,headers:{...headers,...options.headers}});}};}
async function importContacts(){const context=contactTransferContext();try{const {openContactImport}=await import('./assets/contact-transfer.js');if(!context.isCurrent())return;await openContactImport({api:context.api,state,escapeHtml,showToast:toast,isCurrent:context.isCurrent,onComplete:()=>context.isCurrent()?renderContacts():Promise.resolve()});}catch(error){toast('Não foi possível importar',error.message,'error');}}
async function exportSelectedContacts({contacts=state.contacts,filters={}}={}){const context=contactTransferContext();try{const {openContactExport}=await import('./assets/contact-transfer.js');if(!context.isCurrent())return;await openContactExport({api:context.api,state,escapeHtml,showToast:toast,isCurrent:context.isCurrent,contacts,selectedIds:[...state.selectedContacts],filters});}catch(error){toast('Não foi possível exportar',error.message,'error');}}

function openChartPreview(title, panel) {
  const chart = panel?.querySelector('.block-presentation-host:not([hidden]) .block-presentation')||panel?.querySelector('.bar-chart,.pie-chart-wrap');
  if (!chart) return;
  const host = document.querySelector('#detail-modal-content');
  host.innerHTML = `<div class="modal-icon">${icon('chart')}</div><p class="overline">Visualização ampliada</p><h2>${escapeHtml(title)}</h2><div class="chart-preview-large"></div>`;
  host.querySelector('.chart-preview-large').append(chart.cloneNode(true));
  bindPieTooltips(host);
  openModal('detail-modal');
}

async function deleteSelectedContacts() { if(!confirm(`Excluir ${state.selectedContacts.size} contato(s)?`))return; await api('/api/contacts/bulk',{method:'DELETE',body:{ids:[...state.selectedContacts]}});state.selectedContacts.clear();toast('Contatos excluídos','A seleção foi removida.');await renderContacts(); }

let taskCatalog={scope:'',items:defaultTaskTypes,at:0,pending:null};
let taskFilters={scope:'',...normalizeTaskFilters()};let taskCalendarView='week';let taskListQuery='',taskListSort='due',taskListLimit=50,taskListBatchKey='';
function saveTaskFilters(){try{localStorage.setItem(taskFilters.scope,JSON.stringify({status:taskFilters.status,period:taskFilters.period,type:taskFilters.type,custom:taskFilters.custom}));}catch{}}
function resetTaskPeriod(){taskFilters.period='all';saveTaskFilters();}
async function manageCompanyTaskTypes(){const scope=scopedPreference('task-types'),token=navigationToken,headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};const editor=await loadTaskTypesEditor().catch(()=>{if(scope===scopedPreference('task-types')&&token===navigationToken)toast('Não foi possível abrir os tipos de tarefa','Confira a conexão e tente novamente.','error');return null;});if(!editor||scope!==scopedPreference('task-types')||token!==navigationToken)return;await editor.openTaskTypes({permissions:Object.fromEntries(['create','edit','delete','reorder'].map(action=>[action,canUse(state.user,`task_types.${action}`)])),api:(path,options={})=>api(path,{...options,headers}),isCurrent:()=>scope===scopedPreference('task-types'),onChange:async items=>{taskCatalog.at=0;await ensureTaskTypes();if(!items.some(type=>type.id===taskFilters.type))taskFilters.type='all';if(state.view==='tasks')paintTasks();}});}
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
async function refreshTaskSurfaces(){if(state.view==='pipeline')await renderPipeline();else if(state.view==='inbox')await renderInbox(state.selectedConversation?.id);else if(state.view==='overview')await renderOverview();else await renderTasks();}
async function openContextTasks({deal=null,conversation=null}={}){
 const scope=scopedPreference('related-tasks'),host=document.querySelector('#detail-modal-content'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};
 closeModals();host.innerHTML='<h2>Tarefas</h2><p>Carregando atividades…</p>';openModal('detail-modal');
 await openRelatedTaskPanel({host,title:deal?.title||contactDisplayName(conversation),query:deal?{deal_id:deal.id}:{conversation_id:conversation.id},api:(path,options={})=>api(path,{...options,headers}),types:taskCatalog.items,loadTypes:ensureTaskTypes,isCurrent:()=>scope===scopedPreference('related-tasks')&&csrfToken===headers['X-CSRF-Token']&&!document.querySelector('#detail-modal').hidden,onNew:()=>{closeModals();void openTaskModal(conversation,null,deal);},onEdit:task=>{closeModals();void openTaskModal(null,task);},onMutation:refreshTaskSurfaces});
}
async function openTaskModal(conversation = null, task = null, deal = null, slot = null) {
  if(task?.source==='google')return openCalendarEventEditor(task);
  const [,users]=await Promise.all([ensureTaskTypes(),api('/api/users?scope=team')]);
  state.users=users.filter(user=>user.is_active);
  const form = document.querySelector('#task-form'); form.reset();form.elements.type.innerHTML=taskTypeOptions(task?.type||'followup',Boolean(task));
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
  else if(deal){form.elements.title.value=`Follow-up · ${deal.title}`;form.elements.description.value=`Tarefa vinculada ao negócio “${deal.title}”.`;}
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
 const views=mutationAffectedViews(path);
 if(views){
  if(!views.length)return;
  requestPool.clearCache(key=>{try{return /^\/api\/(?:inbox|conversations|dashboard|notifications)(?:\/|\?|$)/.test(JSON.parse(key)[0]);}catch{return true;}});
  for(const view of views)recentViews.delete(view);
  if(views.includes('inbox'))conversationReads.clear();
  return;
 }
 requestPool.clearCache();conversationReads.clear();viewLoads.clear();taskWindows.clear();taskLoads.clear();recentViews.clear();taskLoadVersion++;taskRenderVersion++;if(taskPaintFrame!==null)cancelAnimationFrame(taskPaintFrame);taskPaintFrame=null;
}
function calendarCompanyKey(){return `${state.user?.companyId||state.user?.company_id||''}:${state.user?.id||''}:${JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions])}:${state.taskOwnerFilter||''}:${state.taskView==='list'?'tasks':'calendar'}`;}
function scopedPreference(key){return `atenva:${key}:${state.user?.companyId||state.user?.company_id||state.activeCompany?.id||''}:${state.user?.id||''}`;}
function setPageHeading(view,label=titles[view]){
 if(state.user?.companySlug==='padock-camiseteria'&&view==='pipeline')label='CRM';
 if(state.user?.companySlug==='padock-camiseteria'&&view==='inbox')label='WhatsApp';
  const symbols={'content-approval':'file',forms:'file',overview:'home',inbox:'whatsapp',email:'send',pipeline:'flag',qualification:'trend',contacts:'users',automations:'sparkles',tasks:'calendar',agent:'sparkles',knowledge:'file','meta-ads':'chart',meta:'link',administration:'settings'};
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
  const filterScope=scopedPreference('task-workspace');if(taskFilters.scope!==filterScope){let saved={};try{saved=JSON.parse(localStorage.getItem(filterScope)||'{}');}catch{}taskFilters={scope:filterScope,...normalizeTaskFilters(saved)};taskListQuery='';taskListSort='due';}
  void ensureTaskTypes().catch(error=>toast('Não foi possível carregar os tipos',error.message,'error'));
  const teamScope=scopedPreference('task-team')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]);if(state.taskTeamScope!==teamScope){state.taskTeamScope=teamScope;state.users=[];state.taskTeamLoading=true;state.taskTeamError='';}state.taskLoadError='';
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

  const filteredTasks=(state.taskView==='list'?state.tasks.filter(task=>task.source!=='google'):state.tasks).filter(task=>(taskFilters.type==='all'||(task.source==='google'?'meeting':task.type)===taskFilters.type)&&taskMatchesPeriod(task,taskFilters.period,taskFilters.custom)).map(task=>({...task,task_type_definition:taskDefinition(task,taskCatalog.items)})).filter(task=>state.taskView!=='list'||!taskListQuery.trim()||[task.title,task.description,task.contact_name,task.deal_title,task.assigned_name].some(value=>String(value||'').toLocaleLowerCase('pt-BR').includes(taskListQuery.trim().toLocaleLowerCase('pt-BR'))));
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

async function renderCampaigns(selectedId = state.selectedCampaignId) {
  setLoading('#view-campaigns');
  const [campaigns, templates, meta, health, contacts] = await Promise.all([api('/api/campaigns'), api('/api/message-templates'), api('/api/meta/status'), api('/api/health'),api('/api/contacts')]); state.contacts=contacts;
  const usableTemplates = meta.connected ? templates.filter(template => template.source === 'meta') : templates;
  const selectedExisting=state.contacts.filter(contact=>state.selectedContacts.has(contact.id));
  state.selectedCampaignId = selectedId || campaigns[0]?.id || null;
  const detail = state.selectedCampaignId ? await api(`/api/campaigns/${state.selectedCampaignId}`) : null;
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
  document.querySelectorAll('[data-campaign-id]').forEach(button => button.addEventListener('click', () => renderCampaigns(Number(button.dataset.campaignId))));
  document.querySelector('#refresh-campaign')?.addEventListener('click', () => renderCampaigns(state.selectedCampaignId));
  bindViewLinks();
  async function start(simulate) {
    if (!document.querySelector('#campaign-compliance')?.checked) return toast('Confirmação necessária', 'Marque a confirmação de consentimento antes de continuar.', 'error');
    const button = document.querySelector(simulate ? '#simulate-campaign' : '#start-campaign'); button.disabled = true;
    try { await api(`/api/campaigns/${state.selectedCampaignId}/start`, { method: 'POST', body: { confirm_compliance: true, simulate } }); toast(simulate ? 'Simulação iniciada' : 'Disparo iniciado', 'Acompanhe o progresso nesta tela.'); await renderCampaigns(state.selectedCampaignId); }
    catch (error) { toast('Não foi possível iniciar', error.message, 'error'); button.disabled = false; }
  }
  document.querySelector('#start-campaign')?.addEventListener('click', () => start(false));
  document.querySelector('#simulate-campaign')?.addEventListener('click', () => start(true));
  document.querySelector('#cancel-campaign')?.addEventListener('click', async () => { await api(`/api/campaigns/${state.selectedCampaignId}/cancel`, { method: 'POST', body: {} }); toast('Campanha cancelada', 'Os contatos restantes não serão enviados.'); await renderCampaigns(state.selectedCampaignId); });
}

let channelProvider='meta',channelScope='',channelPaintVersion=0,googleChannelPaintVersion=0;
async function renderChannels(){
 const paint=++channelPaintVersion,navigation=navigationToken,scope=scopedPreference('channels')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]);if(channelScope!==scope){channelScope=scope;channelProvider='meta';}
 const root=document.querySelector('#view-meta-ads');
 root.innerHTML=`<div class="section-head channels-heading"><p>Acompanhe investimento, campanhas e resultados dos seus canais de aquisição.</p><button type="button" class="ghost-button" data-view-link="meta">${icon('settings')} Integrações</button></div><div class="channel-tabs" role="tablist" aria-label="Canais de aquisição">${[['meta','Meta Ads','meta.svg'],['google','Google Ads','google-ads.svg']].map(([key,label,logo])=>`<button type="button" role="tab" id="channel-tab-${key}" data-channel-provider="${key}" aria-controls="channel-panel-${key}" aria-selected="${channelProvider===key}" tabindex="${channelProvider===key?'0':'-1'}"><img src="/assets/integrations/${logo}" alt="" width="24" height="24">${label}</button>`).join('')}</div><section role="tabpanel" id="channel-panel-meta" aria-labelledby="channel-tab-meta" ${channelProvider==='meta'?'':'hidden'}><div id="channels-meta-content"></div></section><section role="tabpanel" id="channel-panel-google" aria-labelledby="channel-tab-google" ${channelProvider==='google'?'':'hidden'}><div id="channels-google-content"></div></section>`;
 bindViewLinks();
 const loaded=new Set();
 const choose=async(provider,focus=false)=>{
  if(navigation!==navigationToken||paint!==channelPaintVersion||state.view!=='meta-ads'||scope!==scopedPreference('channels')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions])||!root.isConnected)return;
  channelProvider=provider;root.querySelectorAll('[data-channel-provider]').forEach(button=>{const selected=button.dataset.channelProvider===provider;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;if(selected&&focus)button.focus();});
  root.querySelector('#channel-panel-meta').hidden=provider!=='meta';root.querySelector('#channel-panel-google').hidden=provider!=='google';
  if(loaded.has(provider)){if(provider==='meta')animateChannelMetrics(root.querySelector('#channels-meta-content'));return;}loaded.add(provider);await(provider==='meta'?renderMetaAds():renderGoogleChannel());
 };
 root.querySelectorAll('[data-channel-provider]').forEach(button=>{button.onclick=()=>choose(button.dataset.channelProvider);button.onkeydown=event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();choose(event.key==='Home'?'meta':event.key==='End'?'google':button.dataset.channelProvider==='meta'?'google':'meta',true);};});
 await choose(channelProvider);
}
async function renderGoogleChannel(){
 const host=document.querySelector('#channels-google-content');if(!host)return;
 const paint=++googleChannelPaintVersion,navigation=navigationToken,scope=scopedPreference('channels')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]),current=()=>navigation===navigationToken&&paint===googleChannelPaintVersion&&scope===scopedPreference('channels')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions])&&host.isConnected&&state.view==='meta-ads';
 host.innerHTML='<div class="empty-inline" role="status">Carregando dados do Google Ads…</div>';
 let status;try{status=await api('/api/integrations/google-ads/status');}catch(error){if(current()){host.innerHTML=`<div class="empty-state"><h3>Não foi possível carregar o Google Ads</h3><p>${escapeHtml(error.message)}</p><button class="ghost-button" data-view-link="meta">Revisar integração</button></div>`;bindViewLinks();}return;}
 if(!current())return;
 const report=status.report,account=(status.accounts||[]).find(a=>a.id===status.selected_account_id),accounts=(status.accounts||[]).filter(a=>!a.manager);
 const integer=value=>Number(value||0).toLocaleString('pt-BR'),money=value=>Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:report?.currency||account?.currency||'BRL'});
 const {start,end}=reportPresetRange('last30');
 const cards=report?[['Investimento',money(report.totals.cost)],['Impressões',integer(report.totals.impressions)],['Cliques',integer(report.totals.clicks)],['Conversões',Number(report.totals.conversions||0).toLocaleString('pt-BR')],['CTR',Number(report.totals.ctr||0).toLocaleString('pt-BR',{maximumFractionDigits:2})+'%'],['Custo por conversão',money(report.totals.cost_per_conversion)]]:[];
 host.innerHTML=`<div class="section-head"><div><h2>Google Ads</h2><p>${report?`Resultados de ${escapeHtml(report.start)} a ${escapeHtml(report.end)} · ${escapeHtml(account?.name||'Conta selecionada')}`:'Campanhas, investimento e conversões da conta deste cliente.'}</p></div></div>${status.sync_error?`<p class="integration-notice" role="status">${escapeHtml(status.sync_error)}</p>`:''}${status.connected?`<form class="channel-google-filters"><label>Conta de anúncios<select id="channel-google-account"><option value="">Selecione uma conta</option>${accounts.map(a=>`<option value="${escapeHtml(a.id)}" ${a.id===status.selected_account_id?'selected':''}>${escapeHtml(a.name)} · ${escapeHtml(a.currency||'')}</option>`).join('')}</select></label><label>Período<select name="period">${reportPeriodOptions({start:report?.start||start,end:report?.end||end})}</select></label><label>De<input name="start" type="date" value="${report?.start||start}" required></label><label>Até<input name="end" type="date" value="${report?.end||end}" required></label><button class="primary-button" ${status.selected_account_id?'':'disabled'}>Atualizar dados</button></form>`:''}${report?`<p class="channel-sync-caption">Última sincronização: ${escapeHtml(relativeTime(status.last_synced_at))}. Conversões seguem a configuração da conta Google.</p><div class="meta-ad-grid">${cards.map(([label,value])=>`<article class="meta-ad-card"><span class="channel-metric-title">${channelMetricHeading(label,undefined,icon)}</span><strong>${escapeHtml(value)}</strong></article>`).join('')}</div><section class="panel"><div class="panel-header"><h3 class="channel-metric-title">${channelMetricHeading('Campanhas','campaigns',icon)}</h3></div><div class="admin-table-wrap"><table class="data-table"><thead><tr><th>Campanha</th><th>Impressões</th><th>Cliques</th><th>Investimento</th><th>Conversões</th></tr></thead><tbody>${report.campaigns.map(c=>`<tr><td>${escapeHtml(c.name)}</td><td>${integer(c.impressions)}</td><td>${integer(c.clicks)}</td><td>${money(c.cost)}</td><td>${Number(c.conversions||0).toLocaleString('pt-BR')}</td></tr>`).join('')||'<tr><td colspan="5">Sem resultados neste período.</td></tr>'}</tbody></table></div></section>`:`<div class="empty-state"><h3>${status.connected?'Selecione e sincronize sua conta':'Conecte o Google Ads'}</h3><p>${status.connected?'Escolha uma conta autorizada acima. Os dados aparecerão após a sincronização.':'Autorize uma conta do Google Ads em Integrações para acompanhar seus resultados aqui.'}</p><button class="ghost-button" data-view-link="meta">Abrir Integrações</button></div>`}`;
 bindViewLinks();
 const select=host.querySelector('#channel-google-account');if(select)select.onchange=async()=>{if(!select.value)return;select.disabled=true;try{await api('/api/integrations/google-ads/select',{method:'POST',body:{account_id:select.value},timeoutMs:60000});if(current())await renderGoogleChannel();}catch(error){toast('Google Ads',error.message,'error');select.disabled=false;}};
 const form=host.querySelector('form');if(form)form.onsubmit=async event=>{event.preventDefault();const body=Object.fromEntries(new FormData(form));delete body.period;if(!validReportRange(body.start,body.end))return toast('Período inválido','Revise as datas antes de atualizar.','error');const button=form.querySelector('button');button.disabled=true;try{await api('/api/integrations/google-ads/sync',{method:'POST',body,timeoutMs:60000});if(current())await renderGoogleChannel();}catch(error){toast('Google Ads',error.message,'error');button.disabled=false;}};
 bindReportPeriodFields(form);
}

let metaAdsPaintVersion=0,metaReportCleanup=()=>{};
const metaReportRead=createReportReads();
async function renderMetaAds() {
  const host=document.querySelector('#channels-meta-content');if(!host)return;
  const paint=++metaAdsPaintVersion,navigation=navigationToken,scope=scopedPreference('meta-ads-report')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]),current=()=>navigation===navigationToken&&paint===metaAdsPaintVersion&&scope===scopedPreference('meta-ads-report')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions])&&host.isConnected&&state.view==='meta-ads';
  const read=path=>metaReportRead(scope,path,()=>api(path));
  const existing=host.querySelector('#meta-ads-filters');
  if(!existing)host.innerHTML='<div class="meta-report-skeleton" role="status"><p>Carregando suas campanhas…</p><div></div><div></div><div></div></div>';
  host.setAttribute('aria-busy','true');
  let status=host.querySelector('.meta-report-status');if(status)status.textContent='Atualizando campanha… Os indicadores anteriores continuam visíveis até a conclusão.'; 
  let accounts=[];try{accounts=await read('/api/meta/ads/accounts');}catch(error){if(!current())return;host.removeAttribute('aria-busy');host.innerHTML=`<div class="empty-state"><h3>Conecte a Meta para ver anúncios</h3><p>${escapeHtml(error.message)}</p><button class="primary-button" data-view-link="meta">Abrir Integrações</button></div>`;bindViewLinks();return;}
  if(!current())return;
  if(!accounts.length){host.removeAttribute('aria-busy');host.innerHTML=`<div class="section-head"><div><h2>Meta Ads</h2><p>Métricas de mídia paga e funil em uma visão única.</p></div></div><div class="empty-state"><h3>Nenhuma conta de anúncio conectada</h3><p>Conecte uma conta Meta com permissão de leitura de anúncios.</p><button class="primary-button" data-view-link="meta">Conectar Meta</button></div>`;bindViewLinks();return;}
  const selected=accounts.some(a=>a.id===localStorage.getItem(scopedPreference('meta-ad-account')))?localStorage.getItem(scopedPreference('meta-ad-account')):accounts[0].id;
  const defaultRange=reportPresetRange('last30');
  const start=localStorage.getItem(scopedPreference('meta-start'))||defaultRange.start;const end=localStorage.getItem(scopedPreference('meta-end'))||defaultRange.end;
  const savedCampaign=localStorage.getItem(scopedPreference('meta-campaign'))||'';
  const reportFor=campaign=>read(`/api/meta/ads/insights?account_id=${encodeURIComponent(selected)}&start=${start}&end=${end}${campaign?`&campaign_id=${encodeURIComponent(campaign)}`:''}`);
  const [campaigns,initialReport]=await Promise.all([read(`/api/meta/ads/campaigns?account_id=${encodeURIComponent(selected)}`).catch(()=>[]),reportFor(savedCampaign).then(value=>({value}),error=>({error}))]);
  const selectedCampaign=campaigns.some(item=>String(item.id)===savedCampaign)?savedCampaign:'';
  let report;try{if(selectedCampaign!==savedCampaign)report=await reportFor(selectedCampaign);else{if(initialReport.error)throw initialReport.error;report=initialReport.value;}}catch(error){if(!current())return;host.removeAttribute('aria-busy');if(existing){const status=host.querySelector('.meta-report-status');if(status)status.textContent='Não foi possível atualizar. Os indicadores exibidos pertencem ao filtro anterior. Tente aplicar os filtros novamente.';toast('Campanha não atualizada',error.message,'error');return;}host.innerHTML=`<div class="section-head"><div><h2>Meta Ads</h2><p>Métricas de mídia paga e funil em uma visão única.</p></div></div><div class="empty-state"><h3>Permissão de anúncios necessária</h3><p>${escapeHtml(error.message)}</p><button class="ghost-button" data-view-link="meta">Revisar integração</button></div>`;bindViewLinks();return;}
  if(!current())return;
  const [{metaReportMarkup},{bindReportSelects,animateMetrics,bindMetricOrder}]=await Promise.all([import('./assets/meta-report-view.js'),import('./assets/meta-report-controls.js')]);
  if(!current())return;
  const {html,definitions,visible,preferenceKey}=metaReportMarkup({report,campaigns,accounts,selected,selectedCampaign,start,end,getPreference:key=>localStorage.getItem(scopedPreference(key)),escapeHtml,icon});
  const previousFocus=host.querySelector('.meta-select-trigger:focus')?.getAttribute('aria-label');
  metaReportCleanup();host.innerHTML=html;host.removeAttribute('aria-busy');
  const cleanSelects=bindReportSelects(host),cleanAnimation=animateMetrics(host),cleanOrder=bindMetricOrder(host,{save:order=>localStorage.setItem(scopedPreference(preferenceKey),JSON.stringify(order)),announce:text=>{host.querySelector('.meta-report-status').textContent=text;}});
  metaReportCleanup=()=>{cleanSelects();cleanAnimation?.();cleanOrder();};
  if(previousFocus)[...host.querySelectorAll('.meta-select-trigger')].find(button=>button.getAttribute('aria-label')===previousFocus)?.focus();
  document.querySelector('#meta-ad-account').addEventListener('change',e=>{localStorage.setItem(scopedPreference('meta-ad-account'),e.target.value);localStorage.removeItem(scopedPreference('meta-campaign'));renderMetaAds();});
  document.querySelector('#meta-campaign').addEventListener('change',e=>{localStorage.setItem(scopedPreference('meta-campaign'),e.target.value);renderMetaAds();});
  document.querySelector('#meta-ads-filters').addEventListener('submit',event=>{event.preventDefault();const from=document.querySelector('#meta-start').value;const to=document.querySelector('#meta-end').value;if(!validReportRange(from,to))return toast('Período inválido','A data inicial deve ser anterior à final.','error');localStorage.setItem(scopedPreference('meta-start'),from);localStorage.setItem(scopedPreference('meta-end'),to);renderMetaAds();});
  bindReportPeriodFields(document.querySelector('#meta-ads-filters'));
  document.querySelectorAll('[data-contact-id]').forEach(button=>button.addEventListener('click',()=>{state.view='contacts';navigate('contacts');}));
  document.querySelector('#customize-meta-metrics').addEventListener('click',()=>{const host=document.querySelector('#detail-modal-content');host.innerHTML=`<div class="modal-icon">${icon('settings')}</div><p class="overline">Meta Ads</p><h2>Escolha suas métricas</h2><div class="meta-metric-picker">${[...visible,...definitions.map(([key])=>key).filter(key=>!visible.includes(key))].map(key=>{const [,label]=definitions.find(item=>item[0]===key);return `<label><input type="checkbox" value="${key}" ${visible.includes(key)?'checked':''}><span>${escapeHtml(label)}</span></label>`;}).join('')}</div><button class="primary-button" id="save-meta-metrics">Salvar visualização</button>`;openModal('detail-modal');host.querySelector('#save-meta-metrics').onclick=()=>{const next=[...host.querySelectorAll('input:checked')].map(input=>input.value);if(!next.length)return toast('Selecione um indicador','Escolha ao menos uma métrica para continuar.','error');localStorage.setItem(scopedPreference(preferenceKey),JSON.stringify(next));closeModals();renderMetaAds();};});
}

function googleAdsCard(status) {
  if(!status)return `<section class="panel google-ads-card"><h3>Google Ads</h3><p>Não foi possível carregar a conexão. Atualize a página.</p></section>`;
  const report=status.report;
  const money=value=>Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:report?.currency||'BRL'});
  return `<details class="panel google-ads-card"><summary class="panel-header"><div class="integration-brand-heading"><span class="integration-brand-logo"><img src="/assets/integrations/google-ads.svg" alt="Google Ads" width="40" height="40"></span><div><h3>Google Ads</h3><span>Campanhas, investimento e conversões</span></div></div><span class="stage-badge">${status.connected?'Conta autorizada':'Não conectado'}</span>${icon('chevron')}</summary><div class="google-ads-body"><p>Conecte sua conta Google, escolha a conta de anúncios e acompanhe investimento, impressões, cliques e conversões.</p><p>Se os anúncios levam ao WhatsApp, conecte o número em WhatsApp oficial. As mensagens entram em Conversas e os novos leads no funil, mesmo com a SDR desligada.</p>${status.sync_error?`<div class="integration-notice"><strong>A conexão precisa de atenção</strong><p>Atualize as contas para verificar o acesso ao Google Ads.</p><details class="integration-tech-details"><summary>Detalhes do aviso</summary><p>${escapeHtml(status.sync_error)}</p></details></div>`:''}<div class="section-actions"><button type="button" class="primary-button" id="connect-google-ads" ${!status.configured?'disabled':''}>${status.connected?'Reconectar Google Ads':'Conectar Google Ads'}</button>${status.connected?'<button type="button" class="ghost-button" id="discover-google-ads">Atualizar contas</button><button type="button" class="ghost-button" id="disconnect-google-ads">Desconectar métricas</button>':''}</div>${status.accounts.length?`<form id="google-ads-account-form" class="google-ads-controls"><label>Conta de anúncios<select name="account_id" required><option value="">Selecione uma conta</option>${status.accounts.filter(a=>!a.manager).map(a=>`<option value="${escapeHtml(a.id)}" ${a.id===status.selected_account_id?'selected':''}>${escapeHtml(a.name)} · ${escapeHtml(a.id)} · ${escapeHtml(a.currency)}</option>`).join('')}</select></label><button class="primary-button">Usar conta e sincronizar</button></form>`:''}${status.selected_account_id?`<form id="google-ads-report-form" class="google-ads-controls"><label>Período<select name="period">${reportPeriodOptions(report||reportPresetRange('last30'))}</select></label><label>De<input name="start" type="date" value="${report?.start||reportPresetRange('last30').start}" required></label><label>Até<input name="end" type="date" value="${report?.end||reportPresetRange('last30').end}" required></label><button class="ghost-button">Sincronizar métricas</button></form>`:''}${report?`<small>Última sincronização: ${escapeHtml(relativeTime(status.last_synced_at))}. Atualização automática diária.</small><div class="meta-ad-grid">${[['Investimento',money(report.totals.cost)],['Impressões',report.totals.impressions],['Cliques',report.totals.clicks],['Conversões Google',Number(report.totals.conversions).toLocaleString('pt-BR')],['CTR',Number(report.totals.ctr).toFixed(2)+'%'],['Custo por conversão',money(report.totals.cost_per_conversion)]].map(([label,value])=>`<article class="meta-ad-card"><span class="channel-metric-title">${channelMetricHeading(label,undefined,icon)}</span><strong>${escapeHtml(value)}</strong></article>`).join('')}</div><div class="admin-table-wrap"><table class="data-table"><thead><tr><th>Campanha</th><th>Impressões</th><th>Cliques</th><th>Investimento</th><th>Conversões</th></tr></thead><tbody>${report.campaigns.map(c=>`<tr><td>${escapeHtml(c.name)}</td><td>${c.impressions}</td><td>${c.clicks}</td><td>${money(c.cost)}</td><td>${c.conversions}</td></tr>`).join('')||'<tr><td colspan="5">Sem resultados no período.</td></tr>'}</tbody></table></div><p>Conversões são as ações configuradas no Google. Os leads identificados chegam separadamente pelo formulário.</p>`:''}<details class="google-ads-lead-setup"><summary>Opcional: formulários nativos do Google Ads</summary><p>Cadastre a URL e a chave abaixo na opção de entrega por webhook de cada formulário nativo do Google Ads. Leads novos entram no funil e recebem uma tarefa de acompanhamento. Formulários do seu site precisam de integração própria.</p><button type="button" class="ghost-button" id="google-ads-webhook">${status.webhook_configured?'Mostrar configuração do formulário':'Gerar configuração do formulário'}</button><div id="google-ads-webhook-result"></div>${status.last_lead_at?`<small>Último lead recebido ${escapeHtml(relativeTime(status.last_lead_at))}</small>`:''}</details></div></details>`;
}
function bindGoogleAdsCard(){
  const host=document.querySelector('.google-ads-card');if(!host)return;
  const action=(selector,handler)=>host.querySelector(selector)?.addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{await handler();}catch(error){toast('Google Ads',error.message,'error');}finally{button.disabled=false;}});
  action('#connect-google-ads',async()=>{const result=await api('/api/integrations/google-ads/start');location.assign(result.url);});
  action('#discover-google-ads',async()=>{await api('/api/integrations/google-ads/accounts',{method:'POST',body:{},timeoutMs:60000});await renderMeta();});
  action('#disconnect-google-ads',async()=>{await api('/api/integrations/google-ads/disconnect',{method:'POST',body:{}});await renderMeta();});
  action('#google-ads-webhook',async()=>{const result=await api('/api/integrations/google-ads/webhook',{method:'POST',body:{}});host.querySelector('#google-ads-webhook-result').innerHTML=`<label>URL do webhook<input type="text" readonly value="${escapeHtml(result.url)}"></label><label>Chave Google<input type="password" readonly value="${escapeHtml(result.key)}" id="google-ads-webhook-key"></label><button class="ghost-button" type="button" id="copy-google-ads-key">Copiar chave</button><small>Use “Enviar dados de teste” no Google Ads para verificar. Testes não criam contatos reais.</small>`;host.querySelector('#copy-google-ads-key').addEventListener('click',async()=>{await navigator.clipboard.writeText(result.key);toast('Chave copiada','Cole na configuração do formulário do Google Ads.');});});
  for(const [selector,endpoint] of [['#google-ads-account-form','select'],['#google-ads-report-form','sync']])host.querySelector(selector)?.addEventListener('submit',async event=>{event.preventDefault();const body=Object.fromEntries(new FormData(event.currentTarget));delete body.period;if(endpoint==='sync'&&!validReportRange(body.start,body.end))return toast('Período inválido','Escolha datas válidas com intervalo de até 366 dias.','error');const button=event.currentTarget.querySelector('button');button.disabled=true;try{await api(`/api/integrations/google-ads/${endpoint}`,{method:'POST',body,timeoutMs:60000});await renderMeta();}catch(error){toast('Google Ads',error.message,'error');button.disabled=false;}});
  bindReportPeriodFields(host.querySelector('#google-ads-report-form'));
}

function instagramIntegrationCard(status={}){
  const ig=status.instagram||{};
  return `<details class="instagram-integration-card"><summary><span class="instagram-logo"><img src="/assets/integrations/instagram.svg" alt="Instagram" width="38" height="38"></span><span><strong>Instagram Direct</strong><small>${ig.connected?'@'+escapeHtml(ig.account.username):'Mensagens e novos leads do Instagram'}</small></span><span class="stage-badge">${ig.connected?'Conectado':'Não conectado'}</span>${icon('chevron')}</summary><div class="instagram-integration-body"><p>Autorize sua conta profissional pelo login do Instagram ou Facebook e escolha a conta compartilhada. As mensagens criam contatos e oportunidades no cliente atual; as respostas saem pelo próprio Direct.</p><p>Atendimento humano por texto, dentro de 24 horas da última mensagem recebida. A SDR e os disparos de WhatsApp continuam com as configurações próprias deles.</p>${!ig.webhook_configured?`<div class="integration-notice"><strong>Configuração global do webhook pendente</strong><p>${state.user?.isMaster?'Ative o recebimento no aplicativo da Meta usando o botão abaixo.':'O recebimento será configurado automaticamente ao conectar uma conta profissional autorizada.'}</p></div>`:ig.connected?`<p>${ig.account.last_webhook_received_at?'Último webhook recebido '+escapeHtml(relativeTime(ig.account.last_webhook_received_at))+'.':'Aguardando o primeiro webhook.'}</p><p>${ig.waiting_for_first_message?'Aguardando a primeira mensagem no Direct.':'Última mensagem importada '+escapeHtml(relativeTime(ig.account.last_message_imported_at))+'.'}</p>`:''}<div class="section-actions"><button type="button" class="primary-button" id="authorize-instagram" ${ig.configured?'':'disabled'}>Autorizar Instagram</button><button type="button" class="ghost-button" id="instagram-load-accounts" ${ig.authorized||status.oauth_connected?'':'disabled'}>Escolher conta</button>${ig.connected?'<button type="button" class="ghost-button" id="instagram-disconnect">Desconectar Instagram</button>':''}${state.user?.isMaster||status.own_app?.configured&&state.user?.role==='admin'?'<button type="button" class="ghost-button" id="instagram-configure-webhook">Configurar recebimento na Meta</button>':''}</div><div id="instagram-account-picker"></div><small>A Meta exige as permissões de mensagens e aprovação para atender contas externas. Ative também “Permitir acesso às mensagens” nas ferramentas conectadas do Instagram.</small></div></details>`;
}
function bindInstagramIntegration(){
  const host=document.querySelector('.instagram-integration-card');if(!host)return;
  const action=(id,handler)=>host.querySelector(id)?.addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{await handler();}catch(error){toast('Instagram',error.message,'error');}finally{if(button.isConnected)button.disabled=false;}});
  action('#authorize-instagram',async()=>{const result=await api('/api/integrations/instagram/start',{method:'POST',body:{}});location.assign(result.url);});
  action('#instagram-configure-webhook',async()=>{await api('/api/integrations/instagram/webhook',{method:'POST',body:{},timeoutMs:30000});toast('Webhook configurado','A Meta confirmou a URL de recebimento.');await renderMeta();});
  action('#instagram-disconnect',async()=>{await api('/api/integrations/instagram/disconnect',{method:'POST',body:{}});await renderMeta();});
  action('#instagram-load-accounts',async()=>{const accounts=await api('/api/integrations/instagram/accounts');const picker=host.querySelector('#instagram-account-picker');picker.innerHTML=accounts.length?`<form class="google-ads-controls" id="instagram-connect-form"><label>Conta profissional<select name="page_id" required>${accounts.map(account=>`<option value="${escapeHtml(account.page_id)}">${escapeHtml(account.username||account.name)} · ${escapeHtml(account.page_name)}</option>`).join('')}</select></label><button class="primary-button">Conectar esta conta</button></form>`:'<p>Nenhuma conta profissional foi liberada. Autorize o Instagram e confira o vínculo com a Página do Facebook.</p>';picker.querySelector('form')?.addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('button');button.disabled=true;try{await api('/api/integrations/instagram/connect',{method:'POST',body:Object.fromEntries(new FormData(event.currentTarget)),timeoutMs:30000});toast('Instagram conectado','Envie uma mensagem de teste para confirmar a chegada no Direct.');await renderMeta();}catch(error){toast('Não foi possível conectar',error.message,'error');button.disabled=false;}});});
}

function organizeIntegrationProviders({status,google,adsStatus,known={meta:true,google:true,google_ads:true}}) {
  const root=document.querySelector('#view-meta');
  const metaCard=root.querySelector('.meta-login-card');
  const metaGroup=document.createElement('section');metaGroup.className='panel integration-meta-group';
  metaCard.before(metaGroup);metaGroup.append(metaCard);
  const ownApp=root.querySelector('.own-meta-app');if(ownApp)metaGroup.append(ownApp);
  const instagram=root.querySelector('.instagram-integration-card');if(instagram)metaGroup.append(instagram);
  const readiness=root.querySelector('.integration-readiness');
  if(readiness){const details=document.createElement('details');details.className='integration-permissions';details.innerHTML='<summary>Status de aprovação e permissões da Meta</summary>';details.append(readiness);metaGroup.append(details);}
  const assets=root.querySelector('.meta-assets');if(assets)metaGroup.append(assets);
  const providers=[['agenda','Agenda','google-calendar.png','.google-integration-card'],['google-ads','Google Ads','google-ads.svg','.google-ads-card'],['meta','Meta','meta.svg','.integration-meta-group'],['whatsapp','WhatsApp','whatsapp.svg','.official-meta-details']];
  const list=document.createElement('div');list.className='integration-provider-list';
  const nav=document.createElement('nav');nav.className='integration-provider-nav';nav.setAttribute('aria-label','Integrações disponíveis');
  for(const [key,label,logo,selector] of providers){let card=root.querySelector(selector);if(!card)continue;
    if(card.tagName!=='DETAILS'){
      const content=card,details=document.createElement('details');details.className='panel integration-provider-disclosure';
      const subtitle=key==='agenda'?'Reuniões e compromissos':key==='meta'?'Facebook, Instagram e formulários':'Campanhas, investimento e conversões';
      details.innerHTML=`<summary class="integration-collapsed-heading"><span class="integration-brand-logo"><img src="/assets/integrations/${logo}" alt="" width="40" height="40"></span><span><strong>${label==='Agenda'?'Google Agenda':label}</strong><small>${escapeHtml(subtitle)}</small></span>${icon('chevron')}</summary><div class="integration-disclosure-body"></div>`;
      details.querySelector('.integration-disclosure-body').append(content);card=details;
    }
    const unknown=key==='agenda'?!known.google:key==='google-ads'?!known.google_ads:!known.meta;
    const connected=key==='agenda'?Boolean(google.connected&&!google.needs_reconnect):key==='meta'?Boolean(status.oauth_connected):key==='google-ads'?Boolean(adsStatus?.connected&&!adsStatus?.needs_reconnect):Boolean(status.connected);
    const summary=card.querySelector(':scope > summary');if(summary){summary.querySelectorAll(':scope > .stage-badge').forEach(badge=>badge.remove());const badge=document.createElement('span');badge.className=`integration-status-badge ${unknown?'':connected?'is-connected':'is-disconnected'}`;badge.textContent=unknown?'Não verificado':connected?'Conectado':'Não conectado';summary.insertBefore(badge,summary.lastElementChild?.tagName.toLowerCase()==='svg'?summary.lastElementChild:null);}
    card.open=false;card.id=`integration-provider-${key}`;card.dataset.integrationProvider=key;list.append(card);nav.insertAdjacentHTML('beforeend',`<button type="button" data-provider-target="${key}"><img src="/assets/integrations/${logo}" alt="" width="24" height="24"><span>${label}</span></button>`);
    if(unknown){const body=card.querySelector(':scope > .integration-disclosure-body,:scope > .google-ads-body,:scope > .meta-layout');if(body){body.innerHTML='<p class="integration-notice" role="status">Não foi possível confirmar esta conexão.</p><button type="button" class="ghost-button" data-retry-provider>Tentar novamente</button>';body.querySelector('button').onclick=()=>renderMeta({expanded:key});}}
  }
  root.querySelector('.section-head').after(nav);root.append(list);
  nav.querySelectorAll('[data-provider-target]').forEach(button=>button.addEventListener('click',()=>{const card=root.querySelector(`#integration-provider-${button.dataset.providerTarget}`);if(card.tagName==='DETAILS')card.open=true;card.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});}));
}

function integrationScopeKey(){return scopedPreference('integration-details')+JSON.stringify([state.user?.role,state.user?.companyRole,Boolean(state.user?.isMaster),Boolean(state.user?.isGeneralAdmin),state.user?.permissions]);}
const integrationDetailReads=createReadCache({ttl:60000,maxEntries:30});let integrationPaintToken=0;
async function renderMeta(options={}) {
  const {expanded=null,forceDetails=false}=options||{},root=document.querySelector('#view-meta'),paintScope=integrationScopeKey(),navigation=navigationToken,paintToken=++integrationPaintToken;
  root.innerHTML='<div class="section-head"><p>Gerencie suas integrações.</p></div><div class="integration-provider-list">'+[['agenda','Google Agenda','google-calendar.png'],['google-ads','Google Ads','google-ads.svg'],['meta','Meta','meta.svg'],['whatsapp','WhatsApp','whatsapp.svg']].map(([key,name,logo])=>'<details class="panel integration-provider-disclosure" id="integration-provider-'+key+'"><summary class="integration-collapsed-heading"><span class="integration-brand-logo"><img src="/assets/integrations/'+logo+'" alt="" width="40" height="40"></span><span><strong>'+name+'</strong><small>Verificando conexão…</small></span><span class="integration-status-badge" role="status">Carregando</span>'+icon('chevron')+'</summary><div class="integration-disclosure-body"><p role="status">Carregando os dados desta conexão…</p></div></details>').join('')+'</div>';
  const summary=await readIntegrationSummary(api,{isCurrent:()=>navigation===navigationToken&&paintToken===integrationPaintToken&&paintScope===integrationScopeKey()&&state.view==='meta'});
  const currentIntegration=()=>navigation===navigationToken&&paintToken===integrationPaintToken&&paintScope===integrationScopeKey()&&state.view==='meta';
  if(!currentIntegration())return;
  const status=summary.meta||{connected:false,oauth_connected:false,oauth:{configured:false,lead_retrieval_enabled:false},ad_accounts_connected:0,pages_connected:0,lead_pages_subscribed:0};
  const google=summary.google||{connected:false,configured:false},adsStatus=summary.google_ads||null;
  const integrationErrors=summary.errors||[];let googleCalendarError='';
  document.querySelector('#view-meta').innerHTML = `<div class="section-head"><div><h2>Integrações</h2><p>Gerencie a Agenda, o Google Ads, a Meta e o WhatsApp deste cliente.</p></div></div>
  ${integrationErrors.length?`<div class="integration-load-warning">${icon('info')}<div><strong>Alguns dados não responderam agora</strong><span>${escapeHtml(integrationErrors.join(' · '))}. As demais conexões continuam disponíveis.</span></div><button class="ghost-button" id="retry-integrations">Tentar novamente</button></div>`:''}
  <section class="panel google-integration-card ${google.connected?'is-connected':''}"><div class="google-integration-icon integration-brand-logo"><img src="/assets/integrations/google-calendar.png" alt="Google Agenda" width="40" height="40"></div><div><p class="overline">Agenda</p><h3>${google.connected?'Google Agenda conectado':google.needs_reconnect?'Reconectar Google Agenda':'Conectar Google Agenda'}</h3><p>${google.connected?`Conta ${escapeHtml(google.email||'Google')} conectada. ${google.last_synced_at?`Última atualização ${relativeTime(google.last_synced_at)} · ${google.imported_events} evento(s).`:'A primeira sincronização será concluída automaticamente.'}`:google.needs_reconnect?'A autorização anterior expirou. Entre novamente para retomar a sincronização automática.':'Entre com seu e-mail Google uma vez; reuniões e compromissos aparecerão automaticamente no calendário.'}</p><div id="google-calendar-details"></div>${googleCalendarError||google.sync_error?`<small class="integration-error">${escapeHtml(googleCalendarError||google.sync_error)}</small>`:''}</div><div>${google.connected?`${google.needs_reconnect||googleCalendarError?'<button class="primary-button" id="connect-google">Reconectar Google</button>':'<button class="ghost-button" id="sync-google">Sincronizar agora</button><button class="ghost-button" id="connect-google">Revisar autorização</button>'}<button class="ghost-button" id="disconnect-google">Desconectar</button>`:`<button class="primary-button" id="connect-google" ${google.configured?'':'disabled'}>${google.needs_reconnect?'Reconectar Google':'Entrar com Google'}</button>${google.configured?'':'<small>Configuração do Google pendente no servidor.</small>'}`}</div></section>
  <section class="panel meta-login-card ${status.oauth_connected?'is-connected':''}"><div class="meta-login-icon integration-brand-logo"><img src="/assets/integrations/meta.svg" alt="Meta" width="44" height="30"></div><div><p class="overline">Meta · Facebook e Instagram</p><h3>${status.oauth_connected?'Conta Meta conectada':'Conectar Meta com um login'}</h3><p>${status.oauth_connected?`${status.business_scoped?'Acesso restrito à BM vinculada. Contas e páginas disponíveis nos detalhes abaixo.':`${status.ad_accounts_connected} conta(s) de anúncio e ${status.pages_connected} página(s) sincronizadas.`} Captação de leads: ${status.lead_pages_subscribed?'ativa em '+status.lead_pages_subscribed+' página(s)':status.oauth?.lead_retrieval_enabled?'pronta para ativar':status.own_app?.configured?'permissão ausente no token':'aguardando aprovação da Meta'}.`:'Entre com Facebook e escolha as contas de anúncio e páginas que deseja acompanhar.'}</p>${status.marketing_sync_error?`<small class="integration-error">Última tentativa: ${escapeHtml(status.marketing_sync_error)}</small>`:''}</div><div><button class="primary-button" id="connect-meta-oauth" ${status.oauth?.configured?'':'disabled'}>${status.oauth_connected?'Reconectar Facebook':'Entrar com Facebook'}</button>${status.oauth_connected&&status.oauth?.lead_retrieval_enabled&&!status.lead_pages_subscribed?'<button class="ghost-button" id="activate-meta-leads">Ativar leads dos formulários</button>':''}${!status.oauth?.configured?'<small>OAuth da Meta pendente no servidor.</small>':!status.oauth?.lead_retrieval_enabled?'<small>A conexão básica segue funcionando. Para captar formulários, falta liberar leads_retrieval no aplicativo da Meta.</small>':status.lead_pages_subscribed?'<small>Novos formulários entram automaticamente em Contatos, Funis e Tarefas.</small>':'<small>Reconecte e ative as páginas após a aprovação.</small>'}</div></section>
  ${status.oauth_connected?'<section class="panel meta-assets"><p class="empty-inline">Os ativos serão carregados ao expandir esta integração.</p></section>':''}
  <details class="official-meta-details"><summary class="whatsapp-provider-heading"><span class="integration-brand-logo"><img src="/assets/integrations/whatsapp.svg" alt="WhatsApp" width="40" height="40"></span><span><strong>WhatsApp</strong><small>Mensagens e atendimento em tempo real</small></span><span class="stage-badge">${status.connected?'Conectado':'Não conectado'}</span>${icon('chevron')}</summary><div class="meta-layout"><section class="panel connection-setup"><div class="panel-header"><div><h3>Conexão do WhatsApp</h3><span>Credenciais isoladas por cliente e criptografadas</span></div>${icon('link')}</div>${status.connected ? `<div class="connected-account"><span class="conversation-avatar">${icon('check')}</span><div><strong>${escapeHtml(status.verified_name || 'WhatsApp Business')}</strong><p>${escapeHtml(status.display_phone_number || status.phone_number_id || '')} · Webhook ${status.webhooks_subscribed?'ativo':'pendente'} · Qualidade ${escapeHtml(status.quality_rating || 'não informada')}</p></div></div>` : ''}<p class="empty-inline">Fotos dos contatos: serão exibidas quando houver uma imagem cadastrada ou fornecida pela integração. A Cloud API da Meta não oferece consulta às fotos pessoais dos contatos.</p><form class="meta-config-form" id="meta-config-form"><label>Token permanente <input type="password" name="access_token" autocomplete="off" placeholder="${status.oauth_connected ? '•••••••• (manter atual)' : 'EAAG…'}"></label><div class="field-pair"><label>Phone Number ID<input name="phone_number_id" inputmode="numeric" placeholder="${escapeHtml(status.phone_number_id || 'ID do telefone')}"></label><label>Business Account ID<input name="business_account_id" inputmode="numeric" placeholder="${escapeHtml(status.business_account_id || 'ID da conta WABA')}"></label></div><label>App Secret<input type="password" name="app_secret" autocomplete="off" placeholder="${status.oauth_connected ? '•••••••• (configurado pela Atenva)' : 'Segredo do app'}"></label><div class="field-pair"><label>Token de verificação<input name="verify_token" autocomplete="off" placeholder="${status.verify_token_configured?'Configurado pela Atenva':'Frase secreta'}"></label><label>Versão da API<input name="api_version" value="${escapeHtml(status.api_version || 'v23.0')}"></label></div><div class="connection-form-actions"><button type="submit" class="primary-button">Salvar credenciais</button><button type="button" class="ghost-button" id="test-meta">Validar e ativar webhook</button></div></form></section><section><div class="connection-guide-options"><button id="open-meta-tutorial"><b>▶ Tutorial explicado</b><span>Veja as etapas completas.</span></button><button id="open-meta-guided"><b>→ Conexão assistida</b><span>Siga com links e progresso salvo.</span></button></div></section></div></details>`;
  document.querySelector('.google-integration-card')?.insertAdjacentHTML('afterend',`<section class="panel integration-readiness"><div><p class="overline">Meta · liberação de produção</p><h3>${status.oauth?.tech_provider_approved?'Aprovação informada no ambiente':'Aprovação não confirmada'}</h3><p>${status.oauth?.tech_provider_approved?'O ambiente foi marcado como aprovado. Confirme as permissões e o status real no painel da Meta antes de conectar clientes.':'Não há aprovação de Tech Provider registrada no Atenva. Verifique a situação da empresa e do aplicativo no painel da Meta; a ausência dessa configuração não comprova reprovação.'}</p></div><div class="readiness-items"><span class="${status.oauth?.tech_provider_approved?'ready':'pending'}">${icon(status.oauth?.tech_provider_approved?'check':'clock')} Tech Provider · configuração</span><span class="${status.oauth?.lead_retrieval_enabled?'ready':'pending'}">${icon(status.oauth?.lead_retrieval_enabled?'check':'clock')} Lead Retrieval · configuração</span><span class="pending">${icon('clock')} Direct · instagram_manage_messages</span></div></section>`);
  document.querySelector('.google-integration-card')?.insertAdjacentHTML('afterend',googleAdsCard(adsStatus));
  document.querySelector('.meta-login-card').insertAdjacentHTML('afterend',instagramIntegrationCard(status));
  organizeIntegrationProviders({status,google,adsStatus,known:{meta:Boolean(summary.meta),google:Boolean(summary.google),google_ads:Boolean(summary.google_ads)}});
  const hydrated=new Set();
  const hydrate=async(key,force=false)=>{
    if(hydrated.has(key)&&!force)return;
    const current=()=>navigation===navigationToken&&paintToken===integrationPaintToken&&paintScope===integrationScopeKey()&&state.view==='meta';
    const target=key==='agenda'?root.querySelector('#google-calendar-details'):root.querySelector('.meta-assets');
    if(!target||key==='agenda'&&!google.connected||key==='meta'&&!status.oauth_connected)return;
    target.innerHTML='<p class="empty-inline" role="status">Atualizando detalhes da conexão…</p>';
    try{
      const result=await integrationDetailReads.load(`${paintScope}:${key}`,async()=>{
        if(key==='agenda')return {calendars:await api('/api/integrations/google/calendars',{timeoutMs:12000,suppressSessionExpiry:true})};
        const result=await Promise.allSettled([api('/api/meta/pages',{timeoutMs:12000,suppressSessionExpiry:true}),api('/api/meta/businesses',{timeoutMs:12000,suppressSessionExpiry:true})]);
        return {pages:result[0].status==='fulfilled'?result[0].value:[],businesses:result[1].status==='fulfilled'?result[1].value:[],errors:result.filter(r=>r.status==='rejected').map(r=>r.reason.message)};
      },{force});
      if(!current())return;
      if(key==='agenda')target.innerHTML=`<div class="google-calendar-list">${result.calendars.map(calendar=>`<span><i style="background:${/^#[0-9a-f]{3,8}$/i.test(calendar.color)?calendar.color:'#4285f4'}"></i>${escapeHtml(calendar.name)}${calendar.primary?' · principal':''}</span>`).join('')}</div>`;
      else{target.outerHTML=metaAssetsMarkup(result.pages,result.businesses);bindMetaAssetActions();if(result.errors?.length)throw new Error(result.errors.join(' · '));}
      hydrated.add(key);
    }catch(error){if(!current())return;const host=key==='agenda'?root.querySelector('#google-calendar-details'):root.querySelector('.meta-assets');const notice=document.createElement('div');notice.className='integration-notice';notice.innerHTML=`<p>${escapeHtml(error.message)}</p><button type="button" class="ghost-button">Tentar novamente</button>`;if(key==='agenda')host.replaceChildren(notice);else host.append(notice);notice.querySelector('button').onclick=()=>hydrate(key,true);}
  };
  for(const key of ['agenda','meta']){const card=root.querySelector(`#integration-provider-${key}`);card?.addEventListener('toggle',()=>{if(card.open)void hydrate(key,forceDetails);});}
  if(expanded){const card=root.querySelector(`#integration-provider-${expanded}`);if(card)card.open=true;}

  if(summary.meta&&(state.user?.role==='admin'||state.user?.isMaster))void import('./meta-own-app.js?v=20261111.1').then(({ownMetaAppCard,bindOwnMetaApp})=>{if(!currentIntegration())return;if(state.user?.role==='admin'||state.user?.isMaster){root.querySelector('.meta-login-card')?.insertAdjacentHTML('afterend',ownMetaAppCard(status));const group=root.querySelector('.integration-meta-group');const ownCard=root.querySelector('.own-meta-app');if(group&&ownCard)group.append(ownCard);bindOwnMetaApp({root,status,api,reload:async()=>{integrationDetailReads.clear();await renderMeta({expanded:'meta'});const own=root.querySelector('.own-meta-app');if(own)own.open=true;},isCurrent:()=>navigation===navigationToken&&paintToken===integrationPaintToken&&paintScope===integrationScopeKey()&&state.view==='meta'});}}).catch(error=>{if(currentIntegration())toast('Configuração adicional indisponível',error.message,'error');});
  if(status.own_app?.configured){const oauth=root.querySelector('#connect-meta-oauth');if(oauth)oauth.hidden=true;const readiness=root.querySelector('.integration-readiness');if(readiness)readiness.innerHTML='<div><h3>Aplicativo próprio deste cliente</h3><p>As credenciais pertencem à empresa. Confira as permissões e teste cada canal; a validação do token não confirma aprovação de produção.</p></div>';const authorize=root.querySelector('#authorize-instagram');if(authorize)authorize.hidden=true;}
  bindInstagramIntegration();
  bindGoogleAdsCard();
  const setup=root.querySelector('.connection-setup');if(setup){const manual=root.querySelector('#meta-config-form');if(manual)manual.hidden=true;const loading=document.createElement('p');loading.setAttribute('role','status');loading.textContent='Carregando opções de conexão…';setup.prepend(loading);void import('./whatsapp-onboarding.js?v=20261107.2').then(onboarding=>{if(!currentIntegration())return;loading.remove();if(manual)manual.hidden=false;whatsAppOnboardingView=onboarding.whatsAppOnboardingView;installOfficialWhatsAppConnect(status);}).catch(error=>{if(!currentIntegration())return;loading.textContent='Não foi possível carregar as opções de conexão: '+error.message;const retry=document.createElement('button');retry.className='ghost-button';retry.textContent='Tentar novamente';retry.onclick=()=>renderMeta({expanded:'whatsapp'});setup.prepend(retry);});}
  document.querySelector('#retry-integrations')?.addEventListener('click',()=>renderMeta());
  document.querySelector('#connect-google')?.addEventListener('click',async event=>{event.currentTarget.disabled=true;try{const result=await api('/api/integrations/google/start');location.href=result.url;}catch(error){toast('Não foi possível conectar',error.message,'error');event.currentTarget.disabled=false;}});
  document.querySelector('#sync-google')?.addEventListener('click',async event=>{event.currentTarget.disabled=true;try{const result=await api('/api/integrations/google/sync',{method:'POST',body:{},timeoutMs:45_000,suppressSessionExpiry:true});toast('Agendas sincronizadas',`${result.events} evento(s) de ${result.calendars} agenda(s) atualizados.`);await renderMeta();}catch(error){toast('Não foi possível sincronizar',error.message,'error');event.currentTarget.disabled=false;}});
  document.querySelector('#disconnect-google')?.addEventListener('click',async()=>{await api('/api/integrations/google/disconnect',{method:'POST',body:{}});state.googleIntegrationRevision=(state.googleIntegrationRevision||0)+1;integrationDetailReads.clear();toast('Agenda desconectada','Os eventos do Google deixaram de ser sincronizados.');renderMeta();});
  document.querySelector('#connect-meta-oauth')?.addEventListener('click',async event=>{event.currentTarget.disabled=true;try{const result=await api('/api/meta/oauth/start');location.href=result.url;}catch(error){toast('Não foi possível conectar',error.message,'error');event.currentTarget.disabled=false;}});
  document.querySelector('#activate-meta-leads')?.addEventListener('click',async event=>{event.currentTarget.disabled=true;try{const result=await api('/api/meta/leads/activate',{method:'POST',body:{}});toast('Captação de leads ativada',`${result.pages.filter(page=>page.leadWebhookSubscribed).length} página(s) conectada(s).`);await renderMeta();}catch(error){toast('Não foi possível ativar os leads',error.message,'error');event.currentTarget.disabled=false;}});
  bindMetaAssetActions();
  document.querySelector('#meta-config-form')?.addEventListener('submit', async event => { event.preventDefault(); const button = event.currentTarget.querySelector('[type=submit]'); button.disabled = true; try { await api('/api/meta/config', { method: 'PUT', body: Object.fromEntries(new FormData(event.currentTarget)) }); toast('Credenciais protegidas', 'Agora teste a conexão com a Meta.'); await renderMeta(); } catch (error) { toast('Não foi possível salvar', error.message, 'error'); } finally { button.disabled = false; } });
  document.querySelector('#test-meta')?.addEventListener('click', async event => { event.currentTarget.disabled = true; try { const result = await api('/api/meta/test', { method: 'POST' }); toast('Meta conectada', `${result.verified_name || 'Conta'} validada com sucesso.`); await renderMeta(); } catch (error) { toast('Falha na conexão', error.message, 'error'); } finally { event.currentTarget.disabled = false; } });

  document.querySelector('#open-meta-tutorial')?.addEventListener('click', openMetaTutorial);
  document.querySelector('#open-meta-guided')?.addEventListener('click', openGuidedSetup);
}

function metaAssetsMarkup(metaPages=[],metaBusinesses=[]){return `<section class="panel meta-assets"><div class="panel-header"><div><h3>Portfólios empresariais e ativos</h3><span>Veja a BM vinculada e somente os ativos permitidos para esta empresa.</span></div><button class="ghost-button" id="refresh-meta-assets">${icon('refresh')} Atualizar ativos</button></div><div class="meta-business-list">${metaBusinesses.map(business=>`<button type="button" data-meta-business="${business.id}" ${business.active?'disabled':''} class="${business.active?'active':''}"><span><strong>${escapeHtml(business.name)}</strong><small>${escapeHtml(business.verification_status||'Status não informado')}</small></span><b>${business.active?'Ativa':'Usar esta BM'}</b></button>`).join('')||'<p class="empty-inline">Nenhuma BM foi liberada para este login.</p>'}</div><div class="meta-page-list">${metaPages.map(page=>`<article><div><strong>${escapeHtml(page.name)}</strong><span>${escapeHtml(page.category||'Página')} ${page.instagram?`· @${escapeHtml(page.instagram.username||page.instagram.name||'Instagram')}`:''}</span></div><button class="ghost-button" data-meta-page="${page.id}">Ver formulários</button></article>`).join('')||'<p class="empty-inline">Nenhuma página foi liberada para este login.</p>'}</div><div id="meta-form-list"></div></section>`;}
function bindMetaAssetActions(){
  document.querySelector('#refresh-meta-assets')?.addEventListener('click',async event=>{event.currentTarget.disabled=true;try{await api('/api/meta/marketing/sync',{method:'POST',body:{},timeoutMs:45_000});toast('Ativos atualizados','Contas, páginas e métricas foram sincronizadas.');await renderMeta({expanded:'meta',forceDetails:true});}catch(error){toast('Falha ao atualizar',error.message,'error');event.currentTarget.disabled=false;}});
  document.querySelectorAll('[data-meta-business]').forEach(button=>button.addEventListener('click',async()=>{try{await api('/api/meta/businesses/active',{method:'PUT',body:{business_id:button.dataset.metaBusiness}});toast('BM atualizada','O portfólio empresarial foi definido como ativo.');await renderMeta({expanded:'meta',forceDetails:true});}catch(error){toast('Não foi possível alterar a BM',error.message,'error');}}));
  document.querySelectorAll('[data-meta-page]').forEach(button=>button.addEventListener('click',async()=>{
    const host=document.querySelector('#meta-form-list');host.innerHTML='<p>Carregando formulários…</p>';
    try{
      const pageId=button.dataset.metaPage;const forms=await api(`/api/meta/lead-forms?page_id=${encodeURIComponent(pageId)}`);
      host.innerHTML=`<div class="meta-form-grid">${forms.map(form=>`<article><strong>${escapeHtml(form.name)}</strong><span>${escapeHtml(form.status||'ativo')} · ${Number(form.leads_count||0)} leads</span><button type="button" class="ghost-button" data-meta-form-sync="${escapeHtml(String(form.id))}">Sincronizar leads</button><small role="status" data-meta-form-result></small></article>`).join('')||'<p class="empty-inline">Nenhum formulário nesta página.</p>'}</div>`;
      host.querySelectorAll('[data-meta-form-sync]').forEach(sync=>sync.addEventListener('click',async()=>{
        sync.disabled=true;const resultHost=sync.closest('article').querySelector('[data-meta-form-result]');
        resultHost.textContent='Importando leads deste formulário…';
        try{
          const result=await api('/api/meta/lead-forms/sync',{method:'POST',body:{page_id:pageId,form_id:sync.dataset.metaFormSync,after:sync.dataset.nextCursor||''},timeoutMs:120_000});
          sync.dataset.nextCursor=result.next_cursor||'';sync.textContent=result.next_cursor?'Importar próximo lote':'Sincronizar leads';
          resultHost.textContent=`${result.processed} lead(s) importado(s) · ${result.duplicates} já existente(s).${result.next_cursor?' Há mais leads para importar.':''}`;
          toast('Leads sincronizados','Confira os contatos, oportunidades e tarefas nesta empresa.');
        }catch(error){resultHost.textContent=error.message;toast('Não foi possível importar',error.message,'error');}finally{sync.disabled=false;}
      }));
    }catch(error){host.innerHTML=`<p class="integration-error">${escapeHtml(error.message)}</p>`;}
  }));

}

let facebookSdkPromise = null;
function loadFacebookSdk(appId, apiVersion = 'v26.0') {
  if (window.FB) return Promise.resolve(window.FB);
  if (facebookSdkPromise) return facebookSdkPromise;
  facebookSdkPromise = new Promise((resolve, reject) => {
    window.fbAsyncInit = () => { window.FB.init({ appId, cookie:true, xfbml:false, version:apiVersion }); resolve(window.FB); };
    const timeout=setTimeout(()=>reject(new Error('O login da Meta não carregou. Permita os scripts do Facebook neste site e tente novamente.')),12_000);
    const initialized=window.fbAsyncInit;
    window.fbAsyncInit=()=>{clearTimeout(timeout);initialized();};
    const script=document.createElement('script');script.id='facebook-jssdk';script.async=true;script.defer=true;script.crossOrigin='anonymous';script.src='https://connect.facebook.net/pt_BR/sdk.js';script.onerror=()=>{clearTimeout(timeout);reject(new Error('Não foi possível carregar o login seguro da Meta.'));};
    document.head.append(script);
  }).catch(error=>{facebookSdkPromise=null;document.querySelector('#facebook-jssdk')?.remove();throw error;});
  return facebookSdkPromise;
}

function chooseWhatsAppOnboardingMode(FB, configId) {
  return new Promise((resolve,reject)=>{
    if(!document.querySelector('link[data-whatsapp-onboarding-style]')){
      const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href='/whatsapp-onboarding.css';stylesheet.dataset.whatsappOnboardingStyle='true';document.head.append(stylesheet);
    }
    const overlay=document.createElement('div');overlay.className='whatsapp-onboarding-overlay';
    overlay.innerHTML=`<section class="whatsapp-onboarding-dialog" role="dialog" aria-modal="true" aria-labelledby="whatsapp-onboarding-title">
      <button type="button" class="modal-close" aria-label="Fechar">×</button>
      <header><span class="whatsapp-brand-mark">${icon('whatsapp')}</span><div><span>WhatsApp Business</span><small>Conexão oficial da Meta</small></div></header>
      <ol class="onboarding-steps"><li class="active"><b>1</b>Selecionar conexão</li><li><b>2</b>Conectar Facebook</li><li><b>3</b>Finalizar configuração</li></ol>
      <div class="onboarding-choice"><h2 id="whatsapp-onboarding-title">Qual WhatsApp você usa?</h2><p>Escolha como deseja conectar o número ao Atenva.</p>
        <button type="button" data-onboarding-mode="coexistence"><span>${icon('whatsapp')}</span><div><strong>Aplicativo WhatsApp Business</strong><small>Continue usando o app no celular e sincronize as conversas com o Atenva.</small></div><em>Recomendado</em></button>
        <button type="button" data-onboarding-mode="cloud_api"><span>${icon('link')}</span><div><strong>Número exclusivo para API</strong><small>Use um número novo ou migrado exclusivamente pela Cloud API.</small></div></button>
      </div>
    </section>`;
    const close=()=>{overlay.remove();resolve(null);};overlay.querySelector('.modal-close').addEventListener('click',close);overlay.addEventListener('click',event=>{if(event.target===overlay)close();});
    overlay.querySelectorAll('[data-onboarding-mode]').forEach(button=>button.addEventListener('click',()=>{const mode=button.dataset.onboardingMode;overlay.remove();embeddedSignupResult(FB,configId,mode).then(resolve,reject);}));
    document.body.append(overlay);
  });
}

function embeddedSignupResult(FB, configId, onboardingType='cloud_api') {
  return new Promise((resolve, reject) => {
    let authorizationCode='';let signupData=null;let settled=false;
    const finish=()=>{if(!settled&&authorizationCode&&signupData){settled=true;cleanup();resolve({code:authorizationCode,...signupData});}};
    const cleanup=()=>{window.removeEventListener('message',listener);clearTimeout(timeout);};
    const listener=event=>{
      try{const origin=new URL(event.origin);const host=origin.hostname;if(origin.protocol!=='https:'||!(host==='facebook.com'||host.endsWith('.facebook.com')))return;}catch{return;}
      let payload=event.data;try{if(typeof payload==='string')payload=JSON.parse(payload);}catch{return;}
      if(payload?.type!=='WA_EMBEDDED_SIGNUP')return;
      if(['FINISH','FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'].includes(payload.event)){signupData={waba_id:String(payload.data?.waba_id||''),phone_number_id:String(payload.data?.phone_number_id||''),onboarding_type:payload.event==='FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'?'coexistence':onboardingType};finish();}
      else if(['CANCEL','ERROR'].includes(payload.event)){settled=true;cleanup();reject(new Error(payload.event==='CANCEL'?'Conexão cancelada antes da conclusão.':payload.data?.error_message||'A Meta não concluiu a configuração do WhatsApp.'));}
    };
    window.addEventListener('message',listener);
    const timeout=setTimeout(()=>{if(!settled){settled=true;cleanup();reject(new Error('A conexão não foi concluída em 10 minutos. Abra novamente para continuar.'));}},600_000);
    try{FB.login(response=>{
      authorizationCode=String(response?.authResponse?.code||'');
      if(!authorizationCode&&!settled){settled=true;cleanup();reject(new Error('O login foi fechado ou não autorizou o WhatsApp.'));return;}
      finish();
    },{config_id:configId,response_type:'code',override_default_response_type:true,extras:{setup:{},...(onboardingType==='coexistence'?{featureType:'whatsapp_business_app_onboarding'}:{}),sessionInfoVersion:'3'}});}catch(error){settled=true;cleanup();reject(error);}
  });
}

function installOfficialWhatsAppConnect(status) {
  if(!document.querySelector('link[data-whatsapp-onboarding-style]')){const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href='/whatsapp-onboarding.css?v=20261107.2';stylesheet.dataset.whatsappOnboardingStyle='true';document.head.append(stylesheet);}
  const setup=document.querySelector('.connection-setup');const form=document.querySelector('#meta-config-form');if(!setup)return;
  const isMaster=Boolean(state.user?.isMaster);const automaticReady=Boolean(status.oauth?.embedded_signup_configured);const productionReady=Boolean(status.oauth?.embedded_signup_production_ready);const onboarding=whatsAppOnboardingView(status,{isMaster});const canLaunchSignup=onboarding.canLaunchSignup;const box=document.createElement('div');box.className=`embedded-signup-box ${canLaunchSignup||status.connected?'':'is-pending'}`;box.innerHTML=onboarding.html;
  if(form)form.before(box);else setup.append(box);
  if(form&&isMaster){const advanced=document.createElement('details');advanced.className='manual-meta-config';advanced.open=!automaticReady&&!status.connected;advanced.innerHTML='<summary>Configuração manual · suporte Atenva</summary>';form.before(advanced);advanced.append(form);}else form?.remove();
  if(isMaster||state.user?.role==='admin'||['owner','admin'].includes(state.user?.companyRole)){
    const direct=document.createElement('details');direct.className='whatsapp-direct-option manual-meta-config';
    direct.innerHTML=`<summary>Configuração avançada · conta Cloud API existente</summary><p>Use somente se sua empresa já possui uma Cloud API configurada. Para cadastrar um WhatsApp novo, utilize o cadastro com Facebook acima.</p><button type="button" class="ghost-button" id="connect-whatsapp-direct">${icon('link')} Conectar conta oficial existente</button>`;
    setup.append(direct);direct.querySelector('button').addEventListener('click',openWhatsAppDirectConnect);
  }
  box.querySelector('#connect-whatsapp-official')?.addEventListener('click',async event=>{
    if(!canLaunchSignup)return;
    const button=event.currentTarget;button.disabled=true;button.textContent='Abrindo Meta…';
    try{
      const FB=await loadFacebookSdk(status.oauth.app_id,status.oauth.api_version);
      const result=await chooseWhatsAppOnboardingMode(FB,status.oauth.business_login_config_id);if(!result){button.disabled=false;button.textContent=status.connected?'Adicionar outro número':productionReady?'Conectar com Facebook':'Testar com administrador do app';return;}
      button.textContent='Ativando webhook…';
      const connected=await api('/api/meta/whatsapp/embedded-signup',{method:'POST',body:result,timeoutMs:45_000});
      toast('WhatsApp oficial conectado',`${connected.verified_name||'Número'} está em tempo real e ${connected.initial_sync?.synced?'as métricas já foram atualizadas':'a atualização automática continuará em segundo plano'}.`);
      await loadHealth();await renderMeta();
    }catch(error){toast('Não foi possível conectar',error.message,'error');button.disabled=false;button.textContent=status.connected?'Reconectar número':'Entrar com Facebook';}
  });
  box.querySelectorAll('[data-whatsapp-number]').forEach(button=>button.addEventListener('click',async()=>{if(button.classList.contains('active'))return;try{await api('/api/meta/whatsapp/numbers/active',{method:'PUT',body:{phone_number_id:button.dataset.whatsappNumber}});toast('Número de envio alterado','As próximas mensagens sairão pelo número selecionado.');await renderMeta();}catch(error){toast('Não foi possível alterar o número',error.message,'error');}}));
}

function openWhatsAppDirectConnect() {
  const host=document.querySelector('#detail-modal-content');
  host.innerHTML=`<div class="modal-icon">${icon('whatsapp')}</div><p class="overline">WhatsApp oficial · sua conta</p><h2>Conectar o número da empresa</h2><p>Use as credenciais do aplicativo Meta que já administra esse número na Cloud API. O número precisa estar cadastrado e verificado na Meta.</p><form id="whatsapp-direct-form" class="direct-whatsapp-form">
    <label>App ID<input name="app_id" inputmode="numeric" pattern="[0-9]+" required autocomplete="off" placeholder="ID do aplicativo da sua empresa" /></label>
    <div class="form-grid-two"><label>ID do número<input name="phone_number_id" inputmode="numeric" pattern="[0-9]+" required autocomplete="off" placeholder="Phone Number ID" /></label><label>ID da conta WhatsApp<input name="business_account_id" inputmode="numeric" pattern="[0-9]+" required autocomplete="off" placeholder="WhatsApp Business Account ID" /></label></div>
    <label>Token de acesso<input type="password" name="access_token" required autocomplete="new-password" placeholder="Token com as permissões do WhatsApp" /></label>
    <label>Chave secreta do aplicativo<input type="password" name="app_secret" required autocomplete="new-password" placeholder="App Secret do mesmo aplicativo" /></label>
    <details><summary>Onde encontro esses dados?</summary><p>No <a href="https://developers.facebook.com/apps/" target="_blank" rel="noopener noreferrer">painel de aplicativos da Meta</a>, abra seu aplicativo → WhatsApp → Configuração da API para consultar os IDs. O token deve permitir whatsapp_business_management e whatsapp_business_messaging. A chave secreta fica em Configurações → Básico. Prefira um token permanente de usuário do sistema.</p></details>
    <div class="admin-scope-note">${icon('info')} Ao conectar, o Atenva passará a receber os eventos dessa conta WhatsApp. A IA fica pausada até você ativá-la. Credenciais são armazenadas criptografadas apenas no ambiente desta empresa.</div>
    <p class="login-error" id="whatsapp-direct-error" role="alert" hidden></p>
    <div class="modal-actions"><button type="button" class="ghost-button" id="cancel-whatsapp-direct">Cancelar</button><button class="primary-button" type="submit">Validar e conectar</button></div></form>`;
  openModal('detail-modal');
  host.querySelector('#cancel-whatsapp-direct').onclick=closeModals;
  host.querySelector('#whatsapp-direct-form').onsubmit=async event=>{
    event.preventDefault();const form=event.currentTarget;const button=form.querySelector('[type=submit]');const errorBox=host.querySelector('#whatsapp-direct-error');button.disabled=true;button.textContent='Validando conta e webhook…';errorBox.hidden=true;
    try{
      const result=await api('/api/meta/whatsapp/direct-connect',{method:'POST',body:Object.fromEntries(new FormData(form)),timeoutMs:90_000});
      form.reset();closeModals();toast('Conta oficial conectada',result.next_step);await loadHealth();await renderMeta();
    }catch(error){errorBox.textContent=error.message;errorBox.hidden=false;button.disabled=false;button.textContent='Validar e conectar';}
  };
}

function qualificationPlaybook({config, stages}) {
  const fieldLabels = { phone: 'Telefone', email: 'E-mail', company: 'Empresa', segment: 'Segmento', location: 'Localização', need: 'Necessidade', budget: 'Orçamento informado', timeframe: 'Prazo', decision_role: 'Participação na decisão' };
  return `<details class="panel qualification-accordion qualification-playbook"><summary><span><strong>Playbook de qualificação</strong><small>Critérios de MQL e SQL, pontuações e dados obrigatórios</small></span>${icon('chevron')}</summary><form class="qualification-form" id="qualification-form"><div class="rule-block mql"><header><span>MQL</span><p>Lead qualificado por marketing</p></header><label>Pontuação mínima<input type="number" name="mql_min_score" min="0" max="100" value="${config.mql_min_score}" required></label><label>Ou chegou à etapa<select name="mql_stage_id"><option value="">Não usar etapa</option>${stages.map(stage => `<option value="${stage.id}" ${stage.id === config.mql_stage_id ? 'selected' : ''}>${escapeHtml(stage.name)}</option>`).join('')}</select></label></div><div class="rule-block sql"><header><span>SQL</span><p>Lead qualificado para vendas</p></header><label>Pontuação mínima<input type="number" name="sql_min_score" min="0" max="100" value="${config.sql_min_score}" required></label><label>Ou chegou à etapa<select name="sql_stage_id"><option value="">Não usar etapa</option>${stages.map(stage => `<option value="${stage.id}" ${stage.id === config.sql_stage_id ? 'selected' : ''}>${escapeHtml(stage.name)}</option>`).join('')}</select></label></div><fieldset><legend>Dados obrigatórios para qualificar</legend><div class="check-grid">${Object.entries(fieldLabels).map(([field,label]) => `<label><input type="checkbox" name="required_fields" value="${field}" ${config.required_fields.includes(field) ? 'checked' : ''}>${label}</label>`).join('')}</div></fieldset><fieldset><legend>Dados adicionais obrigatórios para SQL</legend><div class="check-grid">${Object.entries(fieldLabels).map(([field,label]) => `<label><input type="checkbox" name="sql_required_fields" value="${field}" ${(config.sql_required_fields||[]).includes(field) ? 'checked' : ''}>${label}</label>`).join('')}</div></fieldset><div class="form-footer"><button class="ghost-button" type="button" id="recalculate-qualification">Recalcular contatos</button><button class="primary-button" type="submit">Salvar critérios</button></div></form></details>`;
}

let qualificationRequestVersion=0;
let qualificationLayoutController=null;
let qualificationRevenueController=null;
async function renderQualification() {
  const requestVersion=++qualificationRequestVersion,filterScope=scopedPreference('insights-report-filters');
  qualificationLayoutController?.destroy();qualificationLayoutController=null;
  qualificationRevenueController?.destroy();qualificationRevenueController=null;
  setLoading('#view-qualification');
  let reportFilters={};try{reportFilters=JSON.parse(localStorage.getItem(scopedPreference('insights-report-filters'))||'{}')||{};}catch{}
  reportFilters=normalizeReportFilter(reportFilters);
  const reportQuery=new URLSearchParams(Object.entries(reportFilters).filter(([key,value])=>['start','end','owner','pipeline'].includes(key)&&value));
  const [{insightsReports,bindInsightsReportFilters},{bindInsightsLayout},{revenueInsightCards,bindRevenueInsightBlocks},report]=await Promise.all([import('./assets/insights-dashboard.js?v=20261111.2'),import('./assets/insights-layout.js?v=20261111.4'),import('./assets/insights-revenue.js'),api(`/api/insights/dashboard?${reportQuery}`).catch(error=>({error:error.message,range:reportFilters}))]);
  if(requestVersion!==qualificationRequestVersion||filterScope!==scopedPreference('insights-report-filters')||state.view!=='qualification')return;
  state.insights=report.overview||{stages:[],loss_reasons:[],recovery:[],win_rate:{won:0,total:0,percentage:0}};
  const totals=report.overview?.totals||{lead:0,mql:0,sql:0,customer:0};
  const funnelOrientationKey=scopedPreference('reports-funnel-orientation'),funnelOrientation=insightFunnelOrientation(localStorage,funnelOrientationKey);
  const winRate=state.insights.win_rate||{won:0,total:0,percentage:0};
  const businessWinRate=report.overview?.stage_basis==='current_business_stage';
  const funnel=state.insights.stages.length?state.insights.stages.map(stage=>({...stage,value:businessWinRate?stage.value:stage.current_value||0})):[{label:'Novos Leads',value:0,color:'#176b50'}];
  document.querySelector('#view-qualification').innerHTML = `<div class="section-head"><div><h2>Relatórios</h2><p>Indicadores do seu negócio, organizados do seu jeito.</p></div><div class="funnel-head-actions"><div class="segmented funnel-orientation-controls" role="group" aria-label="Orientação do funil"><button type="button" title="Funil vertical" aria-label="Funil vertical" data-funnel-orientation="vertical" aria-pressed="${funnelOrientation==='vertical'}" class="${funnelOrientation==='vertical'?'active':''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 4h16M6 10h12M9 16h6M12 19v3"/></svg></button><button type="button" title="Funil horizontal" aria-label="Funil horizontal" data-funnel-orientation="horizontal" aria-pressed="${funnelOrientation==='horizontal'}" class="${funnelOrientation==='horizontal'?'active':''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 4v16M10 6v12M16 9v6M19 12h3"/></svg></button></div></div></div><section class="funnel-win-rate" aria-label="Taxa de ganho"><span class="funnel-win-icon">${icon('trend')}</span><div><span>Taxa de ganho</span><strong>${Number(winRate.percentage).toLocaleString('pt-BR',{maximumFractionDigits:1})}%</strong></div><p>${Number(winRate.won).toLocaleString('pt-BR')} de ${Number(winRate.total).toLocaleString('pt-BR')} ${businessWinRate?'negócios do período marcados como ganhos':'contatos do período convertidos em clientes'}<small>${winRate.total?(businessWinRate?'Ganhos ÷ negócios do funil no período':'Ganhos ÷ contatos que entraram no período'):(businessWinRate?'Sem negócios para calcular a taxa':'Sem contatos para calcular a taxa')}</small></p></section>${reportFunnelMarkup(funnel,funnelOrientation,report.overview?.stage_basis==='current_business_stage',icon,escapeHtml)}<div class="qualification-summary"><article class="lead"><span>Lead</span><strong>${totals.lead}</strong><p>Contato capturado, ainda em descoberta.</p></article><article class="mql"><span>MQL</span><strong>${totals.mql}</strong><p>Atende aos critérios mínimos de marketing.</p></article><article class="sql"><span>SQL</span><strong>${totals.sql}</strong><p>Pronto para abordagem comercial.</p></article><article class="customer"><span>Cliente</span><strong>${totals.customer}</strong><p>Oportunidade marcada como ganha.</p></article></div>`;
  document.querySelectorAll('#view-qualification .dynamic-funnel article').forEach((element,index)=>{const shape=funnelStageShape(index,funnel.length);element.style.setProperty('--funnel-bar-height',`${funnelBarPercent(funnel[index].value,funnel.map(stage=>stage.value))*1.6}px`);element.style.setProperty('--funnel-bar-percent',`${funnelBarPercent(funnel[index].value,funnel.map(stage=>stage.value))}%`);element.style.setProperty('--funnel-shape-width',`${shape.width}%`);element.style.setProperty('--funnel-mobile-width',`${shape.mobileWidth}%`);element.style.setProperty('--funnel-green',shape.color);element.style.setProperty('--funnel-text',shape.text);});
  const insightHost=document.querySelector('#view-qualification');
  insightHost.insertAdjacentHTML('beforeend',`<div class="insights-grid"><section class="panel loss-reasons-panel"><div class="panel-header"><div><h3>Motivos de perda</h3><span>Perdas encerradas no período e responsável selecionados</span></div>${canManageLossReasons()?'<button type="button" class="ghost-button" data-manage-loss-reasons>Gerenciar motivos</button>':''}</div>${lossReasonReport(state.insights.loss_reasons,{escapeHtml,money})}</section><section class="panel"><div class="panel-header"><div><h3>Retomada x remarketing</h3><span>Tratamento dado aos não clientes</span></div></div><div class="recovery-stats">${state.insights.recovery.map(item=>`<article><strong>${item.value}</strong><span>${escapeHtml(({retomada:'Retomada comercial',remarketing:'Remarketing',arquivar:'Arquivados'})[item.label]||item.label)}</span></article>`).join('')||'<p class="empty-inline">Nenhum histórico ainda.</p>'}</div></section></div>`);
  insightHost.insertAdjacentHTML('beforeend',insightsReports(report,escapeHtml,{period:reportFilters.period}));
  let revenueBlocks=null;
  if(canUse(state.user,'revenue.view')){insightHost.insertAdjacentHTML('beforeend',revenueInsightCards());const scope=scopedPreference('revenue'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken},scopedApi=(path,options={})=>{if(scope!==scopedPreference('revenue'))throw new Error('A empresa ativa mudou. Reabra o relatório.');return api(path,{...options,headers:{...headers,...options.headers}});};revenueBlocks=qualificationRevenueController=bindRevenueInsightBlocks({root:insightHost,api:scopedApi,permissions:Object.fromEntries(['view','record','correct','manage','privacy'].map(action=>[action,canUse(state.user,`revenue.${action}`)])),isCurrent:()=>requestVersion===qualificationRequestVersion&&scope===scopedPreference('revenue')&&state.view==='qualification',initialRange:{start:report.range?.start||'',end:report.range?.end||'',...(report.range?.pipeline?{pipeline:report.range.pipeline}:{})}});}
  const trackingControl=insightHost.querySelector('[data-manage-lead-tracking]');
  if(trackingControl){trackingControl.hidden=!canUse(state.user,'tracking.manage');trackingControl.onclick=()=>void manageLeadTracking();}
  insightHost.querySelectorAll('[data-insights-open-deal]').forEach(button=>button.onclick=async()=>{
    button.disabled=true;
    try{
      const record=await api(`/api/deals/${button.dataset.insightsOpenDeal}`);
      if(requestVersion!==qualificationRequestVersion||filterScope!==scopedPreference('insights-report-filters')||state.view!=='qualification')return;
      state.selectedPipelineId=record.pipeline_id;await openDealDetail(record.id,record);
    }catch(error){toast('Não foi possível abrir o negócio',error.message,'error');}finally{button.disabled=false;}
  });
  bindInsightsReportFilters({root:insightHost,onApply:filters=>{try{localStorage.setItem(scopedPreference('insights-report-filters'),JSON.stringify(filters));}catch{}renderQualification();}});
  const insightLayout=qualificationLayoutController=bindInsightsLayout({root:insightHost,key:scopedPreference('insights-layout'),models:insightPresentationModels(report),isCurrent:()=>requestVersion===qualificationRequestVersion&&filterScope===scopedPreference('insights-report-filters')&&state.view==='qualification',onVisibilityChange:()=>revenueBlocks?.onVisibilityChange()});
  decorateInsights(insightHost,icon);
  bindLossReasonControls(insightHost);
  document.querySelectorAll('[data-funnel-orientation]').forEach(button=>button.addEventListener('click',()=>{const orientation=button.dataset.funnelOrientation;localStorage.setItem(funnelOrientationKey,orientation);insightLayout.showFunnel();morphFunnel(document.querySelector('#view-qualification .dynamic-funnel'),orientation);document.querySelectorAll('[data-funnel-orientation]').forEach(control=>{control.classList.toggle('active',control===button);control.setAttribute('aria-pressed',String(control===button));});}));
}

async function renderPipelineAutomations() {
  const host=document.querySelector('#view-pipeline-automations');
  const scope=scopedPreference('pipeline-automations');
  setLoading('#view-pipeline-automations');
  const pipelines=await api('/api/pipelines');if(scope!==scopedPreference('pipeline-automations')||state.view!=='automations'||state.automationTab!=='pipelines')return;
  host.classList.remove('is-loading');
  host.innerHTML=`<section class="panel workflow-automation-entry"><div><span class="workflow-entry-icon">${icon('pipeline')}</span><h3>Avanço Automático</h3><p>Escolha um funil e defina quando os negócios devem avançar. Comece com regras prontas e ajuste apenas o necessário.</p></div><div class="workflow-automation-picker"><label>Funil<select id="workflow-automation-pipeline">${pipelines.map(pipeline=>`<option value="${pipeline.id}">${escapeHtml(pipeline.name)}</option>`).join('')}</select></label><button type="button" class="primary-button" id="configure-workflow-stages" ${!pipelines.length||!canUse(state.user,'pipelines.edit')?'disabled':''}>Configurar etapas</button></div>${!canUse(state.user,'pipelines.edit')?'<p class="workflow-muted">Solicite ao administrador acesso para configurar as regras deste funil.</p>':''}</section><details class="panel workflow-legacy-options"><summary>Outras automações de funil</summary><div id="legacy-pipeline-automations"><p class="workflow-muted">Carregue as regras de qualificação e as ações já cadastradas.</p></div></details>`;
  host.querySelector('#configure-workflow-stages').onclick=()=>void openPipelineWorkflow(Number(host.querySelector('#workflow-automation-pipeline').value));
  let legacyLoaded=false;host.querySelector('.workflow-legacy-options').addEventListener('toggle',async event=>{if(!event.currentTarget.open||legacyLoaded)return;legacyLoaded=true;try{await renderLegacyPipelineAutomations(scope);}catch(error){legacyLoaded=false;const legacy=host.querySelector('#legacy-pipeline-automations');if(legacy)legacy.textContent=error.message;}});
}
async function renderLegacyPipelineAutomations(scope=scopedPreference('pipeline-automations')) {
  const host=document.querySelector('#legacy-pipeline-automations');if(!host)return;
  const [qualification,automations,stages]=await Promise.all([api('/api/qualification/config'),api('/api/pipeline-automations'),api('/api/pipeline-stages')]);
  if(scope!==scopedPreference('pipeline-automations')||!host.isConnected)return;
  state.pipelineAutomations=automations;state.allPipelineStages=stages;
  host.innerHTML=`<section class="panel automation-panel"><div class="panel-header"><div><h3>Movimentação por qualificação</h3><span>Os critérios de MQL e SQL ficam no playbook em Conhecimento.</span></div></div><form id="qualification-automation-form" class="qualification-form"><label class="automation-toggle"><input type="checkbox" name="auto_move" ${qualification.config.auto_move?'checked':''}><span><strong>Mover cards automaticamente</strong><small>Avança etapas quando os dados exigidos estão preenchidos. A classificação é recalculada mesmo com a movimentação desligada.</small></span></label><div class="form-footer"><button class="primary-button">Salvar automação</button></div></form></section><section class="panel automation-panel"><div class="panel-header"><div><h3>Automações entre etapas e funis</h3><span>Mova negócios, crie tarefas ou aplique tags quando uma etapa for alcançada.</span></div></div><form id="pipeline-automation-form" class="automation-form"><input name="name" required placeholder="Nome da automação"><select name="trigger_stage_id" required><option value="">Quando entrar em…</option>${state.allPipelineStages.map(s=>`<option value="${s.id}">${escapeHtml(s.pipeline_name)} · ${escapeHtml(s.name)}</option>`).join('')}</select><select name="action_type"><option value="move_deal">Mover para etapa/funil</option><option value="create_task">Criar tarefa</option><option value="add_tag">Adicionar tag</option></select><select name="target_stage_id"><option value="">Etapa de destino</option>${state.allPipelineStages.map(s=>`<option value="${s.id}" data-pipeline="${s.pipeline_id}">${escapeHtml(s.pipeline_name)} · ${escapeHtml(s.name)}</option>`).join('')}</select><input name="action_value" placeholder="Título da tarefa ou tag"><button class="primary-button">Criar automação</button></form><div class="automation-list">${state.pipelineAutomations.map(item=>`<span><strong>${escapeHtml(item.name)}</strong><button data-delete-automation="${item.id}">${icon('trash')}</button></span>`).join('')||'<p class="empty-inline">Nenhuma automação personalizada.</p>'}</div></section>`;
  host.querySelector('#qualification-automation-form').addEventListener('submit',async event=>{
    event.preventDefault();
    try {await api('/api/qualification/config',{method:'PUT',body:{auto_move:new FormData(event.currentTarget).has('auto_move')}});toast('Automação atualizada','A preferência de movimentação foi salva.');}
    catch(error){toast('Não foi possível salvar',error.message,'error');}
  });
  document.querySelector('#pipeline-automation-form').addEventListener('submit',async event=>{event.preventDefault();const body=Object.fromEntries(new FormData(event.currentTarget));body.trigger_stage_id=Number(body.trigger_stage_id);body.target_stage_id=body.target_stage_id?Number(body.target_stage_id):null;body.target_pipeline_id=state.allPipelineStages.find(item=>item.id===body.target_stage_id)?.pipeline_id||null;try{await api('/api/pipeline-automations',{method:'POST',body});toast('Automação criada','Ela será executada nas próximas movimentações, inclusive entre funis.');await renderPipelineAutomations();}catch(error){toast('Não foi possível criar',error.message,'error');}});
  document.querySelectorAll('[data-delete-automation]').forEach(button=>button.addEventListener('click',async()=>{await api(`/api/pipeline-automations/${button.dataset.deleteAutomation}`,{method:'DELETE'});await renderPipelineAutomations();}));
}


let agentRenderVersion=0;
async function renderAgent() {
  const version=++agentRenderVersion,scope=scopedPreference('agent-load');
  setLoading('#view-agent');
  const query = new URLSearchParams();
  if (state.agentCommandSessionId) query.set('session_id', state.agentCommandSessionId);
  const workspace = await api(`/api/agent/workspace?${query}`);
  if(version!==agentRenderVersion||scope!==scopedPreference('agent-load')||state.view!=='agent')return;
  state.agentConfig = workspace.config;
  state.agentCommandSessions = workspace.sessions;
  state.agentLearning = workspace.learning;
  const config = state.agentConfig;
  const modelStatus=config.model_status||{configured:false,provider:'Motor local',model:null};
  if(state.agentCommandSessionId&&!state.agentCommandSessions.some(item=>Number(item.id)===Number(state.agentCommandSessionId)))state.agentCommandSessionId=null;
  state.agentCommandSessionId=state.agentCommandSessionId||state.agentCommandSessions[0]?.id||null;
  const session = workspace.session;
  updateAgentNavigation(config); if (state.view === 'agent') setPageHeading('agent',`Agente ${config.name}`);
  const actionsByMessage=new Map();for(const action of session?.actions||[]){const list=actionsByMessage.get(Number(action.message_id))||[];list.push(action);actionsByMessage.set(Number(action.message_id),list);}
  const latestModel=[...(session?.messages||[])].reverse().map(message=>message.metadata?.model).find(Boolean)||null;
  const modelMessage=latestModel?.error?'Modelo indisponível · contingência local ativa':latestModel?.live?`Modelo real ativo · ${latestModel.provider} · ${latestModel.model}`:modelStatus.configured?`Modelo pronto · ${modelStatus.provider} · ${modelStatus.model}`:'Motor local de contingência';
  const modelHealthy=!latestModel?.error;
  const messages=(session?.messages||[]).map(message=>{const model=message.metadata?.model;const questions=Array.isArray(message.metadata?.questions)?message.metadata.questions:[];return `<article class="agent-command-message ${message.role}"><span class="agent-command-avatar">${message.role==='assistant'?icon('spark'):initials(state.user?.name)}</span><div><header><strong>${message.role==='assistant'?escapeHtml(config.name):escapeHtml(state.user?.name||'Você')}</strong><time>${relativeTime(message.created_at)}</time></header><p>${escapeHtml(({ '[unsupported]':'Mensagem em formato ainda não disponível', '[image]':'Imagem recebida', '[sticker]':'Figurinha recebida' })[message.content] || message.content)}</p>${message.role==='assistant'&&model?`<small class="agent-message-model ${model.error?'error':''}">${model.error?`${icon('info')} Resposta local: o modelo real não respondeu.`:`${icon('spark')} ${escapeHtml(model.provider)} · ${escapeHtml(model.model||'modelo real')}`}</small>`:''}${questions.length?`<div class="agent-followup-questions">${questions.map(question=>`<button type="button" data-agent-suggestion="${escapeHtml(question)}">${escapeHtml(question)}</button>`).join('')}</div>`:''}${(actionsByMessage.get(Number(message.id))||[]).map(agentCommandActionCard).join('')}</div></article>`;}).join('');
  document.querySelector('#view-agent').innerHTML=`<div class="agent-command-shell">
    <aside class="agent-session-sidebar"><section class="agent-power-control" aria-label="Atendimento por IA"><strong>Agente de IA ${config.enabled===0?'desligado':'ligado'}</strong><p>${config.enabled===0?'A IA não responde às conversas. O atendimento manual continua disponível.':'A IA atende conforme o nível de autonomia e o modo de cada conversa.'}</p><button type="button" class="${config.enabled===0?'primary-button':'ghost-button'}" id="toggle-agent-power" aria-label="Habilitar agente de IA nas conversas" role="switch" aria-checked="${config.enabled!==0}" ${['admin','manager'].includes(state.user.role)?'':'disabled'}>${config.enabled===0?'Ligar agente de IA':'Desligar agente de IA'}</button></section><button class="primary-button" id="new-agent-session">${icon('plus')} Nova sessão</button><div class="agent-session-label"><span>Sessões</span><small>${state.agentCommandSessions.length}</small></div><nav>${state.agentCommandSessions.map(item=>`<button data-agent-session="${item.id}" class="${Number(item.id)===Number(state.agentCommandSessionId)?'active':''}"><span><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.last_message||'Sessão pronta para começar')}</small></span>${item.pending_actions?`<b>${item.pending_actions}</b>`:''}</button>`).join('')||'<p class="agent-session-empty">Crie uma sessão para começar o laboratório.</p>'}</nav><details class="agent-control-panel"><summary>${icon('settings')} Configuração do WhatsApp</summary><form id="agent-form"><label>Nome<input name="name" value="${escapeHtml(config.name)}"></label><label>Tom de voz<textarea name="tone" rows="2">${escapeHtml(config.tone)}</textarea></label><label>Objetivo<textarea name="objective" rows="3">${escapeHtml(config.objective)}</textarea></label><label>Autonomia<select name="autonomy_level">${[0,1,2,3].map(level=>`<option value="${level}" ${Number(config.autonomy_level)===level?'selected':''}>${autonomyLabel(level)}</option>`).join('')}</select></label><label>Confiança mínima<input name="confidence_threshold" type="number" min="0" max="1" step="0.01" value="${config.confidence_threshold}"></label><label><input type="checkbox" name="followup_enabled" ${config.followup_rules?.enabled?'checked':''}> Acompanhamento automático</label><label>Modelo aprovado para retomada<select name="followup_template_id"><option value="">Criar apenas tarefa para a equipe</option>${(config.followup_templates||[]).map(item=>`<option value="${item.id}" ${item.id===config.followup_rules?.template_id?'selected':''}>${escapeHtml(item.display_name)}</option>`).join('')}</select></label><label>Retomar após quantas horas<input name="followup_delays" value="${escapeHtml((config.followup_rules?.delays_hours||[24,72]).join(', '))}" placeholder="24, 72"></label><label>Máximo de tentativas<input name="followup_max_attempts" type="number" min="0" max="5" value="${config.followup_rules?.max_attempts??2}"></label><label>Início do atendimento<input name="business_start" type="time" value="${escapeHtml(config.business_hours?.start||'09:00')}"></label><label>Fim do atendimento<input name="business_end" type="time" value="${escapeHtml(config.business_hours?.end||'18:00')}"></label><button class="primary-button">Salvar configuração</button></form></details></aside>
    <section class="agent-command-chat"><header><div><span class="agent-command-orb">${icon('spark')}</span><div><strong>${escapeHtml(session?.title||'Laboratório do agente')}</strong><small>${escapeHtml(modelMessage)}</small></div></div><span class="agent-live ${modelHealthy?'':'warning'}"><i></i>${modelHealthy?'Agente disponível':'Usando contingência'}</span></header><div class="agent-command-messages" id="agent-command-messages">${messages||`<div class="agent-command-welcome"><span>${icon('spark')}</span><h2>Olá, ${escapeHtml((state.user?.name||'').split(' ')[0]||'Daniel')}</h2><p>Use este chat para testar o atendimento, ensinar regras e comandar alterações no agente do WhatsApp.</p><div><button data-agent-suggestion="Sempre termine respostas comerciais com uma pergunta que avance a conversa.">Ensinar uma regra</button><button data-agent-suggestion="Quero mudar o tom de voz para consultivo, humano e objetivo.">Ajustar o tom</button><button data-agent-suggestion="Adicione ao conhecimento as informações que vou enviar a seguir.">Adicionar conhecimento</button><button data-agent-suggestion="Crie uma tarefa para revisar o playbook amanhã às 10h.">Criar tarefa</button></div></div>`}</div><form class="agent-command-composer" id="agent-command-form"><textarea name="content" rows="1" placeholder="Dê um comando, teste uma resposta ou peça uma alteração…" required></textarea><div><span>${icon('info')} Alterações sensíveis pedem sua confirmação</span><button class="agent-command-send" aria-label="Enviar">${icon('arrow')}</button></div></form></section>
    <aside class="agent-command-context"><div><p class="overline">Agente do WhatsApp</p><h3>${escapeHtml(config.name)}</h3><span class="agent-command-status"><i></i>${autonomyLabel(config.autonomy_level)}</span></div><dl><dt>Objetivo</dt><dd>${escapeHtml(config.objective)}</dd><dt>Tom</dt><dd>${escapeHtml(config.tone)}</dd><dt>WhatsApp</dt><dd>${config.whatsapp_status?.simulated?'Simulação de desenvolvimento':config.whatsapp_status?.configured?'Número configurado':'Conecte um número para enviar'}</dd><dt>Acompanhamentos</dt><dd>${config.automation_status?.healthy?'Executor ativo':'Executor sem confirmação recente'}</dd><dt>Última execução</dt><dd>${config.automation_status?.last_run_at?new Date(config.automation_status.last_run_at).toLocaleString('pt-BR'):'Ainda não executado'}</dd><dt>Playbook vivo</dt><dd>${state.agentLearning.filter(item=>item.status==='approved').length} comandos ativos</dd></dl><button class="ghost-button" data-view-link="knowledge">Abrir conhecimento →</button><p class="agent-command-note">As propostas aplicadas aqui passam a orientar o mesmo agente que responde aos contatos no WhatsApp.</p></aside>
  </div>`;
  bindViewLinks();bindAgentCommand();
}

function agentCommandActionCard(action){const labels={update_agent_config:'Comportamento',add_learning_rule:'Playbook vivo',add_knowledge:'Conhecimento',create_task:'Tarefa'};const details=Object.entries(action.arguments||{}).map(([key,value])=>`${key.replaceAll('_',' ')}: ${value}`).join(' · ');return `<section class="agent-action-card ${action.status}"><header><span>${icon(action.action_type==='create_task'?'calendar':action.action_type==='add_knowledge'?'book':'sliders')} ${labels[action.action_type]||'Ação proposta'}</span><em>${action.status==='pending'?'Aguardando confirmação':action.status==='applied'?'Aplicada':'Recusada'}</em></header><strong>${escapeHtml(action.label)}</strong><p>${escapeHtml(details)}</p>${action.status==='pending'?`<footer><button class="ghost-button" data-agent-action-reject="${action.id}">Descartar</button><button class="primary-button" data-agent-action-apply="${action.id}">Aplicar alteração</button></footer>`:''}</section>`;}

function bindAgentCommand(){
  document.querySelector('#toggle-agent-power')?.addEventListener('click',async event=>{
    const button=event.currentTarget;button.disabled=true;
    const enabled=state.agentConfig.enabled===0;
    try{
      await api('/api/agent/config',{method:'PUT',body:{enabled}});
      toast(enabled?'Agente ligado':'Agente desligado',enabled?'A IA seguirá as regras de atendimento configuradas.':'As respostas da IA e os acompanhamentos automáticos estão desativados.');
      await renderAgent();
    }catch(error){button.disabled=false;toast('Não foi possível alterar o agente',error.message,'error');}
  });
  const failures=state.agentConfig.automation_status?.failures||[];
  if(failures.length)document.querySelector('.agent-command-context').insertAdjacentHTML('beforeend',`<section aria-label="Falhas na automação"><h4>Precisam de revisão</h4>${failures.map(item=>`<details><summary>${escapeHtml(item.name)} · falha</summary><p>${escapeHtml(item.error||'Confira o histórico antes de tentar novamente.')}</p>${['admin','manager'].includes(state.user.role)?`<button class="ghost-button" data-retry-automation="${item.kind}/${item.id}">Revisar e tentar novamente</button>`:''}</details>`).join('')}</section>`);
  document.querySelectorAll('[data-retry-automation]').forEach(button=>button.onclick=async()=>{
    if(!confirm('Confira no WhatsApp se a mensagem já foi enviada. Se já houve envio, cancele esta ação. Você verificou e deseja autorizar uma nova tentativa?'))return;
    try{await api(`/api/automations/${button.dataset.retryAutomation}/retry`,{method:'POST',body:{reviewed_delivery:true}});toast('Nova tentativa autorizada','O executor processará a mensagem.');await renderAgent();}
    catch(error){toast('Não foi possível tentar novamente',error.message,'error');}
  });
  document.querySelector('#new-agent-session')?.addEventListener('click',async()=>{const session=await api('/api/agent/command/sessions',{method:'POST',body:{}});state.agentCommandSessionId=session.id;await renderAgent();});
  document.querySelectorAll('[data-agent-session]').forEach(button=>button.addEventListener('click',()=>{state.agentCommandSessionId=Number(button.dataset.agentSession);renderAgent();}));
  document.querySelectorAll('[data-agent-suggestion]').forEach(button=>button.addEventListener('click',()=>{const textarea=document.querySelector('#agent-command-form textarea');textarea.value=button.dataset.agentSuggestion;textarea.focus();}));
  document.querySelector('#agent-command-form')?.addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;const button=form.querySelector('button');const content=form.elements.content.value.trim();if(!content)return;button.disabled=true;try{if(!state.agentCommandSessionId){const session=await api('/api/agent/command/sessions',{method:'POST',body:{}});state.agentCommandSessionId=session.id;}await api(`/api/agent/command/sessions/${state.agentCommandSessionId}/messages`,{method:'POST',body:{content},timeoutMs:45_000});await renderAgent();requestAnimationFrame(()=>{const host=document.querySelector('#agent-command-messages');if(host)host.scrollTop=host.scrollHeight;});}catch(error){toast('Não foi possível enviar',error.message,'error');button.disabled=false;}});
  document.querySelectorAll('[data-agent-action-apply]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{await api(`/api/agent/command/actions/${button.dataset.agentActionApply}/apply`,{method:'POST',body:{}});toast('Alteração aplicada','O agente do WhatsApp já recebeu esta atualização.');await renderAgent();}catch(error){toast('Não foi possível aplicar',error.message,'error');button.disabled=false;}}));
  document.querySelectorAll('[data-agent-action-reject]').forEach(button=>button.addEventListener('click',async()=>{await api(`/api/agent/command/actions/${button.dataset.agentActionReject}/reject`,{method:'POST',body:{}});await renderAgent();}));
  document.querySelector('#agent-form')?.addEventListener('submit',async event=>{
    event.preventDefault();
    const form=event.currentTarget;const data=Object.fromEntries(new FormData(form));
    data.autonomy_level=Number(data.autonomy_level);data.confidence_threshold=Number(data.confidence_threshold);
    data.followup_rules={enabled:form.elements.followup_enabled.checked,delays_hours:data.followup_delays.split(',').map(value=>Number(value.trim())),max_attempts:Number(data.followup_max_attempts),template_id:Number(data.followup_template_id)||null};
    data.business_hours={...state.agentConfig.business_hours,start:data.business_start,end:data.business_end};
    try{await api('/api/agent/config',{method:'PUT',body:data});toast('Configuração salva','O agente do WhatsApp usará esta configuração.');await renderAgent();}
    catch(error){toast('Não foi possível salvar',error.message,'error');}
  });
}

function autonomyLabel(level) { return ['Desativado', 'Copiloto', 'Autonomia segura', 'Autonomia elevada'][Number(level)] || 'Autonomia segura'; }
function runItem(run) { return `<article class="run-item"><div class="run-top"><span class="run-status ${run.status}"></span><strong>${escapeHtml(run.contact_name)}</strong><span class="status-badge">${escapeHtml(run.intent || 'análise')}</span><time>${relativeTime(run.created_at)}</time></div><p>${escapeHtml(run.reasoning_summary || 'Processamento concluído.')}</p><div class="run-tools">${run.tools || 0} ferramentas · ${escapeHtml(run.tool_names || 'nenhuma ação')}</div></article>`; }
function learningRuleItem(rule){return `<article class="learning-rule ${rule.status}"><div><span>${escapeHtml(rule.applies_to)}</span><em>${rule.status==='approved'?'Ativa':rule.status==='proposed'?'Aguardando aprovação':'Rejeitada'}</em></div><strong>${escapeHtml(rule.instruction)}</strong>${rule.corrected_response?`<p>Exemplo: ${escapeHtml(rule.corrected_response)}</p>`:''}<footer><small>${escapeHtml(({conversation:'Correção em conversa',preview:'Teste no laboratório',manual:'Instrução manual'})[rule.source_type]||rule.source_type)} · ${relativeTime(rule.updated_at)}</small><button type="button" data-delete-learning="${rule.id}" title="Remover instrução">${icon('trash')}</button></footer></article>`;}

function bindAgentForm() {
  const form = document.querySelector('#agent-form'); const range = form.elements.autonomy_level;
  const fields=document.querySelector('#agent-fields'); const edit=document.querySelector('#edit-agent-config'); const save=document.querySelector('.agent-save'); edit.addEventListener('click',()=>{const editing=fields.disabled;fields.disabled=!editing;save.hidden=!editing;edit.textContent=editing?'Cancelar':'Editar';});
  range.addEventListener('input', () => { document.querySelector('#autonomy-label').textContent = autonomyLabel(range.value); document.querySelectorAll('.autonomy-step').forEach((step, i) => step.classList.toggle('active', i <= Number(range.value))); });
  form.addEventListener('submit', async event => { event.preventDefault(); const data = Object.fromEntries(new FormData(form)); data.autonomy_level = Number(data.autonomy_level); await api('/api/agent/config', { method: 'PUT', body: data }); document.querySelector('#agent-nav-name').textContent=`Agente ${data.name}`; setPageHeading('agent',`Agente ${data.name}`); fields.disabled=true;save.hidden=true;edit.textContent='Editar';toast('Configuração guardada', `${data.name} usará estas regras nas próximas conversas.`); });
}

function bindAgentLearning(){
  let lastPreview=null;const previewForm=document.querySelector('#agent-preview-form');const feedbackForm=document.querySelector('#preview-learning-form');const result=document.querySelector('#agent-preview-result');
  document.querySelector('#generate-test-question').addEventListener('click',()=>{const samples=['O valor ficou acima do que eu esperava. Por que vale a pena?','Preciso pensar e falar com meu sócio antes de decidir.','Já uso outra solução. O que vocês fazem de diferente?','Quero entender como funciona o acompanhamento depois da contratação.'];previewForm.elements.question.value=samples[Math.floor(Math.random()*samples.length)];previewForm.elements.question.focus();});
  previewForm.addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('[type=submit]');button.disabled=true;try{lastPreview=await api('/api/agent/preview',{method:'POST',body:{question:event.currentTarget.elements.question.value},timeoutMs:45_000});document.querySelector('#agent-preview-response').textContent=lastPreview.response;const generation=lastPreview.generation||{};const modelLabel=generation.live?`${generation.provider} · ${generation.model}`:'Motor local de contingência';const ruleLabel=lastPreview.applied_rules.length?`Regras realmente aplicadas: ${lastPreview.applied_rules.map(rule=>rule.instruction).join(' · ')}`:'Nenhuma regra evolutiva foi aplicada nesta resposta';document.querySelector('#agent-preview-sources').textContent=`${modelLabel} · Intenção: ${lastPreview.intent.replaceAll('_',' ')} · ${ruleLabel}`;result.hidden=false;feedbackForm.hidden=true;}catch(error){toast('Não foi possível testar',error.message,'error');}finally{button.disabled=false;}});
  document.querySelector('#improve-preview').addEventListener('click',()=>{feedbackForm.hidden=false;feedbackForm.elements.instruction.focus();});
  feedbackForm.addEventListener('submit',async event=>{event.preventDefault();if(!lastPreview)return;const button=event.currentTarget.querySelector('[type=submit]');button.disabled=true;try{const data=Object.fromEntries(new FormData(event.currentTarget));await api('/api/agent/learning',{method:'POST',body:{...data,source_type:'preview',example_question:previewForm.elements.question.value,original_response:lastPreview.response,approve:true}});toast('Agente atualizado','A instrução já vale para os próximos testes e conversas.');await renderAgent();}catch(error){toast('Não foi possível aplicar',error.message,'error');button.disabled=false;}});
  document.querySelector('#manual-learning-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('button');button.disabled=true;try{await api('/api/agent/learning',{method:'POST',body:{...Object.fromEntries(new FormData(event.currentTarget)),source_type:'manual',approve:true}});toast('Instrução adicionada','O playbook vivo foi atualizado.');await renderAgent();}catch(error){toast('Não foi possível adicionar',error.message,'error');button.disabled=false;}});
  document.querySelectorAll('[data-delete-learning]').forEach(button=>button.addEventListener('click',async()=>{if(!confirm('Remover esta instrução do agente?'))return;await api(`/api/agent/learning/${button.dataset.deleteLearning}`,{method:'DELETE'});toast('Instrução removida','O agente deixou de aplicar esta orientação.');await renderAgent();}));
}

let knowledgeRenderVersion=0;
async function renderKnowledge({openPlaybook=false}={}) {
  const host=document.querySelector('#view-knowledge'),version=++knowledgeRenderVersion,scope=scopedPreference('knowledge-load'),current=()=>version===knowledgeRenderVersion&&scope===scopedPreference('knowledge-load')&&state.view==='knowledge'&&host.isConnected;setLoading('#view-knowledge');
  const settle=request=>request.then(value=>({value}),error=>({error})),playbookRequest=settle(api('/api/qualification/config'));
  try{const documents=await api('/api/knowledge');if(!current())return;state.knowledge=documents;}catch(error){if(!current())return;host.classList.remove('is-loading');host.innerHTML=`<div class="section-head"><div><h2>Conhecimento</h2><p>Playbooks e informações usadas pelo agente.</p></div></div><div class="knowledge-load-error">${icon('info')}<div><h3>Não foi possível carregar o conhecimento</h3><p>${escapeHtml(error.message)}</p><button class="primary-button" id="retry-knowledge">Tentar novamente</button></div></div>`;host.querySelector('#retry-knowledge').addEventListener('click',renderKnowledge);return;}
  host.classList.remove('is-loading');
  const agentName=state.agentConfig?.name||'Atenva';
  const activeDocuments=state.knowledge.filter(doc=>doc.status==='active');
  host.innerHTML = `<div class="section-head"><div><h2>Conhecimento do ${escapeHtml(agentName)}</h2><p>O agente prioriza fontes oficiais e sinaliza conteúdos conflitantes antes de responder.</p></div><button class="primary-button" data-add-knowledge>${icon('plus')} Adicionar fonte</button></div><div data-knowledge-playbook><p role="status">Carregando regras de qualificação…</p></div>${activeDocuments.length?`<div class="knowledge-grid">${activeDocuments.map(doc => `<article class="knowledge-card ${doc.conflict_count?'has-conflict':''}"><header><span class="doc-icon">${icon('book')}</span><span class="knowledge-actions"><button data-edit-doc="${doc.id}" title="Editar">${icon('settings')}</button><button data-archive-doc="${doc.id}" title="Arquivar">${icon('trash')}</button></span></header><div><span class="status-badge">${escapeHtml(doc.category)}</span>${doc.is_authoritative?'<span class="source-badge official">Fonte oficial</span>':''}${doc.conflict_count?`<span class="source-badge conflict">${doc.conflict_count} conflito(s)</span>`:''}</div><h3>${escapeHtml(doc.title)}</h3><p>${escapeHtml(doc.content)}</p><div class="knowledge-footer"><span>Prioridade ${doc.priority} · versão ${doc.version}</span><span>Atualizado ${relativeTime(doc.updated_at)}</span></div></article>`).join('')}</div>`:`<div class="knowledge-empty">${icon('book')}<h3>Comece pelo playbook da empresa</h3><p>Adicione orientações comerciais, serviços, objeções, preços e regras. O ${escapeHtml(agentName)} usará esse conteúdo nas conversas e qualificações.</p><button class="primary-button" data-add-knowledge>${icon('plus')} Adicionar primeiro conhecimento</button></div>`}`;

  host.querySelectorAll('[data-add-knowledge]').forEach(button=>button.addEventListener('click', () => { const form=document.querySelector('#knowledge-form');form.reset();form.elements.id.value='';document.querySelector('#knowledge-modal-title').textContent='Novo conhecimento';openModal('knowledge-modal'); }));
  document.querySelectorAll('[data-edit-doc]').forEach(button=>button.addEventListener('click',()=>{const doc=state.knowledge.find(item=>item.id===Number(button.dataset.editDoc));const form=document.querySelector('#knowledge-form');form.elements.id.value=doc.id;form.elements.title.value=doc.title;form.elements.category.value=doc.category;form.elements.content.value=doc.content;form.elements.priority.value=doc.priority||50;form.elements.is_authoritative.checked=Boolean(doc.is_authoritative);document.querySelector('#knowledge-modal-title').textContent='Editar conhecimento';openModal('knowledge-modal');}));
  document.querySelectorAll('[data-archive-doc]').forEach(button => button.addEventListener('click', async () => { await api(`/api/knowledge/${button.dataset.archiveDoc}`, { method: 'DELETE' }); toast('Fonte arquivada', `${agentLabel()} deixou de usar este conteúdo.`); await renderKnowledge(); }));
  async function loadPlaybook(request=settle(api('/api/qualification/config',{fresh:true}))){
   const result=await request;if(!current())return;const slot=host.querySelector('[data-knowledge-playbook]');
   if(result.error){slot.innerHTML=`<p role="alert">Não foi possível carregar as regras de qualificação.</p><button type="button" class="ghost-button" data-retry-playbook>Tentar novamente</button>`;slot.querySelector('[data-retry-playbook]').onclick=()=>{slot.innerHTML='<p role="status">Carregando regras de qualificação…</p>';void loadPlaybook();};return;}
   slot.innerHTML=qualificationPlaybook(result.value);if(openPlaybook)slot.querySelector('.qualification-playbook').open=true;
  slot.querySelector('#qualification-form').addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const values = new FormData(form); const body = Object.fromEntries(values); body.required_fields = values.getAll('required_fields'); body.sql_required_fields = values.getAll('sql_required_fields'); body.mql_stage_id = body.mql_stage_id ? Number(body.mql_stage_id) : null; body.sql_stage_id = body.sql_stage_id ? Number(body.sql_stage_id) : null; body.mql_min_score = Number(body.mql_min_score); body.sql_min_score = Number(body.sql_min_score); try { await api('/api/qualification/config', { method: 'PUT', body }); toast('Regras atualizadas', 'Todos os contatos foram reclassificados.'); if(current())await renderKnowledge({openPlaybook:true}); } catch (error) { toast('Não foi possível salvar', error.message, 'error'); } });
  slot.querySelector('#recalculate-qualification').addEventListener('click', async () => { await api('/api/qualification/recalculate', { method: 'POST' }); toast('Qualificação atualizada', 'Lead, MQL e SQL foram recalculados.'); if(current())await renderKnowledge({openPlaybook:true}); });
  }
  void loadPlaybook(playbookRequest);
}
async function openClientOnboarding() {
  await navigate('administration');
  const section = document.querySelector('#admin-clients');
  if (!section || state.view !== 'administration') return;
  section.open = true;
  section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  section.querySelector('input[name=name]')?.focus({ preventScroll: true });
}

function bindClientOnboarding(form) {
  let step = 0;
  const sections = [...form.querySelectorAll('[data-client-step]')];
  const next = form.querySelector('[data-client-next]');
  const back = form.querySelector('[data-client-back]');
  const submit = form.querySelector('[data-client-submit]');
  const field = name => form.elements.namedItem(name);
  form.noValidate = true;
  function showStep(index) {
    step = index;
    sections.forEach((section, current) => { section.hidden = current !== step; });
    form.querySelectorAll('.client-steps li').forEach((item, current) => {
      if (current === step) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
      item.classList.toggle('complete', current < step);
    });
    back.hidden = step === 0;
    next.hidden = step === 2;
    submit.hidden = step !== 2;
    if (step === 2) {
      const rows = [['Empresa', field('name').value], ['Plano', field('plan').selectedOptions[0].textContent], ['Usuários', field('max_users').value], ['Administrador', field('admin_name').value], ['E-mail', field('admin_email').value], ['Acesso', field('access_mode').selectedOptions[0].textContent]];
      form.querySelector('[data-client-review]').innerHTML = `<dl>${rows.map(([label, value]) => `<div><dt>${label}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>`;
    }
    (sections[step].querySelector('input,select') || submit).focus({ preventScroll: true });
  }
  function invalidField(section) {
    return [...section.querySelectorAll('input,select')].find(input => !input.disabled && !input.checkValidity());
  }
  next.addEventListener('click', () => {
    const invalid = invalidField(sections[step]);
    if (invalid) { invalid.reportValidity(); return; }
    showStep(Math.min(2, step + 1));
  });
  back.addEventListener('click', () => showStep(Math.max(0, step - 1)));
  field('access_mode').addEventListener('change', () => {
    const password = field('admin_password');
    password.disabled = field('access_mode').value !== 'password';
    password.required = !password.disabled;
    form.querySelector('[data-client-password]').hidden = password.disabled;
    if (password.disabled) password.value = '';
  });
  field('name').addEventListener('input', () => {
    const slug = field('name').value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    form.querySelector('[data-client-url]').textContent = `${location.origin}/${slug || 'nome-do-cliente'}`;
  });
  field('plan').addEventListener('change', () => { field('max_users').value = { starter: 3, business: 10, scale: 30 }[field('plan').value]; });
  form.addEventListener('submit', event => {
    if (step < 2) { event.preventDefault(); event.stopImmediatePropagation(); next.click(); return; }
    for (let index = 0; index < sections.length; index++) {
      const invalid = invalidField(sections[index]);
      if (!invalid) continue;
      event.preventDefault(); event.stopImmediatePropagation(); showStep(index); invalid.reportValidity(); return;
    }
  }, true);
}

let administrationRenderVersion=0;
async function renderAdministration() {
  const version=++administrationRenderVersion,scope=scopedPreference('administration-load'),current=()=>version===administrationRenderVersion&&scope===scopedPreference('administration-load')&&state.view==='administration';
  const expandedSection=document.querySelector('#view-administration .admin-section[open]')?.id;
  const canManage = state.user?.isMaster || state.user?.role === 'admin' || ['owner', 'admin'].includes(state.user?.companyRole);
  if (!canManage) throw new Error('Somente administradores podem acessar esta área.');
  let emailStatus;
  const required=await Promise.all([api(state.user.isMaster?'/api/platform/users':'/api/users'),api('/api/companies'),api('/api/company/profile'),api('/api/invitation-email/status')]);if(!current())return;[state.users,state.companies,state.companyProfile,emailStatus]=required;state.invitations=[];state.deletedCompanyProfiles=[];
  const isMaster = Boolean(state.user?.isMaster);
  const isGeneralAdmin = Boolean(state.user?.isGeneralAdmin);
  const deletedProfiles=state.deletedCompanyProfiles||[];
  const roleLabels = { general_admin: 'Administrador Geral', master: 'Onboarding Manager', owner: 'Administrador da empresa', admin: 'Administrador da empresa', manager: 'Gestor', agent: 'Atendente' };
  const statusLabel = invitation => invitation.revoked_at ? 'Revogado' : invitation.accepted_at ? 'Aceito' : new Date(invitation.expires_at) < new Date() ? 'Expirado' : 'Pendente';
  const companyOptions = state.companies.map(company => `<option value="${company.id}" ${Number(company.id) === Number(state.user?.companyId) ? 'selected' : ''}>${escapeHtml(company.name)}</option>`).join('');
  const directAccessPanel = isMaster ? `<details name="administration-section" class="admin-section" id="admin-direct-access"><summary><span class="admin-section-icon">${icon('users')}</span><span><strong>Criar acesso direto</strong><small>Cadastre uma pessoa e defina o nível de acesso</small></span>${icon('chevron')}</summary><div class="admin-section-body">
    <form class="config-form" id="admin-direct-form">
      <label>Nome<input name="name" required maxlength="120" autocomplete="off" /></label>
      <label>E-mail ou usuário de teste<input name="email" type="text" required autocomplete="off" /></label>
      <label>Senha provisória<input name="password" type="password" required minlength="10" autocomplete="new-password" /></label>
      <label>Nível de permissão<select name="role">${isGeneralAdmin?'<option value="master">Onboarding Manager</option>':''}<option value="admin" selected>Administrador da empresa</option><option value="manager">Gestor</option><option value="agent">Atendente</option></select></label>
      <label>Organização<select name="company_id">${companyOptions}</select></label>
      <label>Segundo nome (opcional)<input name="name_2" maxlength="120" autocomplete="off" /></label>
      <label>Segundo e-mail (opcional)<input name="email_2" type="email" autocomplete="off" /></label>
      <label>Segunda senha provisória<input name="password_2" type="password" minlength="10" autocomplete="new-password" /></label>
      <label class="full"><input name="replace_existing" type="checkbox" /> Redefinir acessos existentes informados acima</label>
      <div class="full admin-form-actions"><button class="primary-button" type="submit">${icon('plus')} Criar e ativar acesso</button></div>
    </form>
  </div></details>` : '';
  const planLabels = { starter:'Inicial', business:'Profissional', scale:'Escala' };
  const customizationPanel=`<details name="administration-section" class="admin-section" id="admin-customization"><summary><span class="admin-section-icon">${icon('settings')}</span><span><strong>Personalização da conta</strong><small>Nome, logotipo e tema desta empresa</small></span>${icon('chevron')}</summary><div class="admin-section-body"><form class="config-form" id="company-customization-form"><label class="full">Nome da conta<input name="name" maxlength="120" value="${escapeHtml(state.companyProfile.name)}" required /></label><label class="full">Logotipo<input name="logo_file" type="file" accept="image/png,image/jpeg,image/webp" /><input name="logo_url" type="hidden" value="${escapeHtml(state.companyProfile.logo_url||'')}" /><small>PNG, JPG ou WebP. A imagem é reduzida antes de salvar.</small></label><label>Tema padrão<select name="theme_mode"><option value="light" ${state.companyProfile.theme_mode==='light'?'selected':''}>Claro</option><option value="dark" ${state.companyProfile.theme_mode==='dark'?'selected':''}>Escuro</option><option value="system" ${state.companyProfile.theme_mode==='system'?'selected':''}>Do dispositivo</option></select></label><div class="full admin-form-actions"><button class="primary-button">Salvar personalização</button></div></form><div class="admin-reading-setting"><span class="admin-section-icon">${icon('text')}</span><div><strong>Tamanho do texto</strong><small>Ajuste a leitura neste dispositivo</small></div><button type="button" class="ghost-button" id="admin-text-size">Ajustar texto</button></div></div></details>`;
  const tenantPanel = isMaster ? `<details name="administration-section" class="admin-section client-provision-panel" id="admin-clients"><summary><span class="admin-section-icon">${icon('building')}</span><span><strong>Organização e ambientes</strong><small>Crie uma empresa, um perfil e o primeiro acesso administrativo</small></span><span class="stage-badge">${state.companies.length} ambientes</span>${icon('chevron')}</summary><div class="admin-section-body"><div class="admin-section-heading"><h3>Novo cliente</h3><p>Crie o ambiente isolado e o primeiro acesso administrativo em uma única etapa.</p></div><button type="button" class="ghost-button" id="create-profile-only">${icon('plus')} Criar perfil com meu acesso atual</button>
    <form class="config-form client-provision-form" id="client-provision-form">
      <ol class="client-steps full" aria-label="Etapas do cadastro"><li aria-current="step"><b>1</b> Empresa</li><li><b>2</b> Primeiro acesso</li><li><b>3</b> Revisar</li></ol>
      <fieldset class="client-step full" data-client-step="0"><legend>Ambiente do cliente</legend>
        <label>Nome da empresa<input name="name" required maxlength="120" placeholder="Ex.: Clínica Horizonte" /></label>
        <p class="client-url-preview">Endereço exclusivo: <strong data-client-url>${escapeHtml(location.origin)}/nome-do-cliente</strong></p>
        <div class="form-grid-two"><label>Plano<select name="plan"><option value="starter">Inicial · 3 usuários</option><option value="business" selected>Profissional · 10 usuários</option><option value="scale">Escala · 30 usuários</option></select></label><label>Limite de usuários<input name="max_users" type="number" min="1" max="500" value="10" required /></label></div>
        <label>Início<select name="status"><option value="trial" selected>Teste por 14 dias</option><option value="active">Ativar agora</option></select></label>
      </fieldset>
      <fieldset class="client-step full" data-client-step="1" hidden><legend>Quem vai administrar a empresa?</legend>
        <label>Nome do administrador<input name="admin_name" required maxlength="120" placeholder="Nome da pessoa responsável" autocomplete="name" /></label>
        <label>E-mail de acesso<input name="admin_email" type="email" required autocomplete="off" placeholder="admin@cliente.com" /></label>
        <label>Como criar o acesso<select name="access_mode"><option value="invitation">Convite · o cliente escolhe a senha</option><option value="password">Definir uma senha provisória</option></select></label>
        <label data-client-password hidden>Senha provisória<input name="admin_password" type="password" minlength="10" maxlength="128" autocomplete="new-password" disabled /><small>Use pelo menos 10 caracteres. Compartilhe a senha por um canal seguro.</small></label>
        <div class="admin-scope-note">${icon('users')} Esse administrador gerencia apenas a empresa dele e pode convidar sua equipe.</div>
      </fieldset>
      <fieldset class="client-step full" data-client-step="2" hidden><legend>Confira antes de criar</legend><div class="client-review" data-client-review></div><div class="admin-scope-note">${icon('spark')} Funis e configurações são criados automaticamente. As contas de WhatsApp, Meta e Google são conectadas pelo cliente no próprio ambiente.</div></fieldset>
      <div class="full client-step-error" role="alert" hidden></div>
      <div class="full admin-form-actions"><button class="ghost-button" type="button" data-client-back hidden>Voltar</button><button class="primary-button" type="button" data-client-next>Continuar ${icon('arrow')}</button><button class="primary-button" type="submit" data-client-submit hidden>${icon('plus')} Criar cliente e acesso</button></div>
    </form>
    <div class="invite-result client-provision-result" id="client-provision-result" role="status" tabindex="-1" hidden><strong>Cliente pronto para entrar</strong><span id="client-provision-summary"></span><label>Link do ambiente<div><input id="client-access-link" readonly /><button type="button" class="ghost-button" data-copy-client="access">Copiar</button></div></label><label data-client-invite-result>Convite do administrador<div><input id="client-invite-link" readonly /><button type="button" class="ghost-button" data-copy-client="invite">Copiar</button></div></label><small id="client-access-instructions"></small><button class="primary-button" type="button" id="open-created-client">Abrir ambiente do cliente ${icon('arrow')}</button></div>
    <div class="admin-table-wrap client-table"><table class="data-table"><thead><tr><th>Cliente</th><th>Plano</th><th>Usuários</th><th>Status</th><th>Acesso</th><th>Perfil</th></tr></thead><tbody>${state.companies.map(company=>`<tr><td><strong>${escapeHtml(company.name)}</strong><small class="table-subtitle">${escapeHtml(company.slug)}</small></td><td><select data-client-plan="${company.id}"><option value="starter" ${company.plan==='starter'?'selected':''}>Inicial</option><option value="business" ${company.plan==='business'||!company.plan?'selected':''}>Profissional</option><option value="scale" ${company.plan==='scale'?'selected':''}>Escala</option></select></td><td>${Number(company.member_count||0)} / ${Number(company.max_users||10)}</td><td><select data-client-status="${company.id}"><option value="trial" ${company.status==='trial'?'selected':''}>Teste</option><option value="active" ${company.status==='active'?'selected':''}>Ativo</option><option value="suspended" ${company.status==='suspended'?'selected':''}>Suspenso</option><option value="cancelled" ${company.status==='cancelled'?'selected':''}>Cancelado</option></select></td><td><button class="table-action" data-copy-url="${escapeHtml(company.access_url||`${location.origin}/${company.slug}`)}">Copiar link</button></td><td>${Number(company.id)===1?'<small>Perfil principal</small>':`<button type="button" class="table-action danger" data-delete-profile="${company.id}" ${Number(company.id)===Number(state.user.companyId)?'disabled title="Troque de perfil antes de excluir este ambiente"':''}>Excluir perfil</button>`}</td></tr>`).join('')}</tbody></table></div><details class="deleted-profiles"><summary>Perfis excluídos</summary><div data-deleted-profiles-body><p>Abra esta lista para carregar os perfis excluídos.</p></div></details></div></details>` : '';
  const accessLevel=isGeneralAdmin?'Administrador Geral':isMaster?'Onboarding Manager':'Administrador da empresa';
  const accessScope=isGeneralAdmin?'Gestão principal da Atenva':isMaster?'Gestão operacional das empresas':state.user.companyName||'Sua empresa';
  document.querySelector('#view-administration').innerHTML = `<div class="admin-workspace"><div class="admin-menu-heading"><div><h2>Conta e equipe</h2><p>${isMaster ? 'Configure a conta, organize ambientes e gerencie acessos.' : 'Configure a conta e gerencie a equipe da sua empresa.'}</p></div><div class="admin-access-context"><span>Seu nível de acesso</span><strong>${accessLevel}</strong><small>${escapeHtml(accessScope)}</small></div></div>
    <div class="admin-menu" aria-label="Áreas de administração">
    ${customizationPanel}<details name="administration-section" class="admin-section" id="admin-company-preferences"><summary><span class="admin-section-icon">${icon('sliders')}</span><span><strong>Preferências da empresa</strong><small>Cadastros, ícones, cores e atribuições da equipe</small></span>${icon('chevron')}</summary><div class="admin-section-body"><div class="company-preferences-list" role="list"><div role="listitem"><button type="button" class="company-preference-row" id="company-loss-reasons"><span class="admin-section-icon">${icon('pipeline')}</span><span><strong>Motivos de perda</strong><small>Nomes, ícones, cores e ordem dos motivos.</small></span>${icon('chevron')}</button></div><div role="listitem"><button type="button" class="company-preference-row" id="company-task-types"><span class="admin-section-icon">${icon('calendar')}</span><span><strong>Tipos de tarefa</strong><small>Tipos, símbolos, cores e ordem de exibição.</small></span>${icon('chevron')}</button></div><div role="listitem"><button type="button" class="company-preference-row" id="company-lead-sources"><span class="admin-section-icon">${icon('flag')}</span><span><strong>Origens</strong><small>Configure nomes, cores, símbolos e ordem dos canais dos negócios.</small></span>${icon('chevron')}</button></div>${isGeneralAdmin?`<div role="listitem"><button type="button" class="company-preference-row" id="company-role-permissions"><span class="admin-section-icon">${icon('users')}</span><span><strong>Permissões por nível</strong><small>Defina o que gestores e atendentes podem fazer nesta empresa.</small></span><span class="stage-badge">Administrador Geral</span>${icon('chevron')}</button></div>`:''}</div></div></details>${tenantPanel}
      <details name="administration-section" class="admin-section" id="admin-users"><summary><span class="admin-section-icon">${icon('users')}</span><span><strong>Acessos ativos</strong><small>${isMaster ? 'Pessoas, organizações e níveis de permissão' : 'Acessos vinculados à sua empresa'}</small></span><span class="stage-badge">${state.users.filter(user=>user.is_active).length} ativos</span>${icon('chevron')}</summary><div class="admin-section-body"><div class="admin-table-wrap"><table class="data-table admin-users-table"><thead><tr><th>Nome</th><th>E-mail de acesso</th><th>Organização</th><th>Nível de permissão</th><th>Status</th><th>Ações</th></tr></thead><tbody>${state.users.map(user => {
        const own=Number(user.id)===Number(state.user.id),role=user.company_role||user.role;
        const canManage=isMaster?user.can_manage_access:!own&&!user.is_master;
        const canEdit=isMaster?user.can_edit_identity:canManage&&user.identity_editable;
        const level=user.is_general_admin?roleLabels.general_admin:user.is_master?roleLabels.master:roleLabels[role]||role;
        return `<tr><td><strong>${escapeHtml(user.name)}</strong>${user.is_general_admin?'<small class="admin-cell-note">Gestão principal da Atenva</small>':''}</td><td>${escapeHtml(user.email || '—')}</td><td><strong>${escapeHtml(user.company_name || user.companyName || (user.is_master?'Atenva · plataforma':'—'))}</strong>${!user.is_master&&user.memberships?.length?`<small class="admin-cell-note">Perfis: ${user.memberships.map(m=>escapeHtml(m.name)+(m.is_active?'':' (inativo)')).join(' · ')}</small>`:''}${isMaster&&user.is_master?`<label class="admin-team-label">Equipe visível<select data-platform-team="${user.id}" aria-label="Equipe visível de ${escapeHtml(user.name)}" ${user.can_edit_team?'':'disabled'}><option value="">Oculto nas equipes dos clientes</option>${state.companies.map(company=>`<option value="${company.id}" ${Number(user.team_company_id)===Number(company.id)?'selected':''}>${escapeHtml(company.name)}</option>`).join('')}</select></label>`:''}</td><td>${user.is_master?`<span class="stage-badge ${user.is_general_admin?'admin-general-badge':''}">${level}</span><small class="admin-cell-note">${user.is_general_admin?'Gestão da plataforma':'Operação das empresas'}</small>`:`<select class="admin-role-select" data-user-role="${user.id}" data-company-id="${user.company_id||state.user.companyId}" aria-label="Nível de permissão de ${escapeHtml(user.name)}" ${canManage?'':'disabled'}><option value="admin" ${role==='admin'||role==='owner'?'selected':''}>Administrador da empresa</option><option value="manager" ${role==='manager'?'selected':''}>Gestor</option><option value="agent" ${role==='agent'?'selected':''}>Atendente</option></select><small class="admin-cell-note">Somente nesta organização</small>`}</td><td><button class="user-status ${user.is_active?'active':'inactive'}" data-user-status="${user.id}" data-company-id="${user.company_id||state.user.companyId}" data-active="${user.is_active?1:0}" aria-label="${user.is_active?'Desativar':'Ativar'} acesso de ${escapeHtml(user.name)}" ${canManage?'':'disabled'}>${user.is_active?'Ativo':'Inativo'}</button></td><td><div class="admin-row-actions">${canEdit?`<button class="table-action" data-platform-edit="${user.id}">Editar acesso</button>`:''}${isMaster&&!user.is_master?`<button type="button" class="table-action" data-add-profile="${user.id}">Convidar para outro perfil</button>`:''}${canManage?`<button class="table-action danger" data-delete-user="${user.id}">Excluir</button>`:user.is_general_admin?'<small class="admin-cell-note">Acesso protegido</small>':''}</div></td></tr>`;
      }).join('')}</tbody></table></div></div></details>
      <details name="administration-section" class="admin-section" id="admin-invites"><summary><span class="admin-section-icon">${icon('send')}</span><span><strong>Convidar novo usuário</strong><small>Envie o convite por e-mail; a pessoa cria a própria senha</small></span>${icon('chevron')}</summary><div class="admin-section-body">
        <p class="integration-notice" role="status">${emailStatus.configured?'O Atenva enviará o convite por e-mail. A pessoa define a senha ao aceitar.':'O envio de e-mail aguarda ativação pela administração do Atenva. Nenhum convite será indicado como enviado enquanto o serviço não confirmar.'}${!emailStatus.configured&&isGeneralAdmin?' <a href="https://vercel.com/integrations/resend" target="_blank" rel="noopener">Ativar serviço de e-mail ↗</a>':''}</p><form class="config-form" id="admin-invite-form">
          <label class="full">E-mail da pessoa<input name="email" type="email" autocomplete="off" placeholder="nome@empresa.com" required /></label>
          <label>Nível de permissão<select name="role">${isGeneralAdmin ? '<option value="master">Onboarding Manager</option>' : ''}<option value="admin" selected>Administrador da empresa</option><option value="manager">Gestor</option><option value="agent">Atendente</option></select></label>
          ${isMaster ? `<label>Organização<select name="company_id">${companyOptions}</select></label>` : ''}
          <div class="admin-scope-note full">${isMaster ? `${icon('spark')} Administradores de empresas gerenciam apenas sua organização. ${isGeneralAdmin?'O Onboarding Manager atua nas empresas; somente o Administrador Geral gerencia acessos globais.':'A criação de acessos globais é exclusiva do Administrador Geral.'}` : `${icon('users')} O convite ficará limitado a <strong>${escapeHtml(state.user.companyName || 'sua empresa')}</strong>.`}</div>
          <div class="full admin-form-actions"><button class="primary-button" type="submit" ${emailStatus.configured?'':'disabled'}>${icon('send')} ${emailStatus.configured?'Enviar convite por e-mail':'Ative o e-mail para enviar convites'}</button></div>
        </form>
        <div class="invite-result" id="invite-result" hidden><strong data-invite-result-title>Convite pronto</strong><span data-invite-result-message></span><div><input id="invite-link" readonly /><button type="button" class="ghost-button" id="copy-invite">Copiar link</button></div></div>
      </div></details>
      ${directAccessPanel}
    <details name="administration-section" class="admin-section admin-invitations-panel" id="admin-invitation-history"><summary><span class="admin-section-icon">${icon('clock')}</span><span><strong>Histórico de convites</strong><small>Acompanhe ou revogue convites ainda não utilizados</small></span><span class="stage-badge"><span data-invitation-count>Carregar histórico</span></span>${icon('chevron')}</summary><div class="admin-section-body" data-invitation-history-body><p>Abra esta lista para carregar o histórico de convites.</p></div></details></div></div>`;
  document.querySelector('#company-lead-sources').onclick=()=>void manageLeadSources();
  if(canUse(state.user,'revenue.manage')){const list=document.querySelector('.company-preferences-list');list.insertAdjacentHTML('beforeend','<div role="listitem"><button type="button" class="company-preference-row" id="company-revenue-preferences"><span class="admin-section-icon">'+icon('trend')+'</span><span><strong>Inteligência de receita</strong><small>Atribuição, etapas, consentimento e conversões para Meta e Google.</small></span>'+icon('chevron')+'</button></div>');document.querySelector('#company-revenue-preferences').onclick=async()=>{const scope=scopedPreference('revenue'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken},{revenueSettings}=await import('./assets/revenue-workspace.js');if(scope!==scopedPreference('revenue'))return;await revenueSettings({api:(path,options={})=>{if(scope!==scopedPreference('revenue'))throw Error('A empresa ativa mudou.');return api(path,{...options,headers:{...headers,...options.headers}});},isCurrent:()=>scope===scopedPreference('revenue')});};}
  document.querySelector('#company-role-permissions')?.addEventListener('click',async()=>{const scope=scopedPreference('role-permissions'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};try{const {openRolePermissions}=await import('./assets/role-permissions-ui.js');await openRolePermissions({api:(path,options={})=>api(path,{...options,headers}),companyName:state.user.companyName,isCurrent:()=>scope===scopedPreference('role-permissions')});}catch(error){toast('Não foi possível abrir as permissões',error.message,'error');}});
  document.querySelector('#company-loss-reasons').onclick=()=>void manageLossReasons();
  document.querySelector('#company-task-types').onclick=()=>void manageCompanyTaskTypes();
  if(canUse(state.user,'deals.create')){
    document.querySelector('#view-administration .admin-menu').insertAdjacentHTML('beforeend',`<div class="admin-section"><button type="button" class="company-preference-row" id="admin-business-import" style="padding:22px"><span class="admin-section-icon">${icon('pipeline')}</span><span><strong>Importar negócios</strong><small>Importe uma planilha, escolha o funil e valide os dados antes de salvar.</small></span>${icon('chevron')}</button></div>`);
    document.querySelector('#admin-business-import').onclick=async event=>{const button=event.currentTarget,scope=scopedPreference('business-import'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken},isCurrent=()=>scope===scopedPreference('business-import')&&state.view==='administration';button.disabled=true;try{const {openBusinessImport}=await import('./assets/business-import.js');if(!isCurrent())return;await openBusinessImport({isCurrent,showToast:toast,api:(path,options={})=>{if(!isCurrent())throw Error('A empresa ativa mudou. Abra a importação novamente.');return api(path,{...options,headers:{...headers,...options.headers}});}});}catch(error){if(isCurrent())toast('Não foi possível abrir a importação',error.message,'error');}finally{if(button.isConnected)button.disabled=false;}};
  }
  let invitationsLoaded=false,deletedLoaded=false,invitationsLoading=false,deletedLoading=false;
  const history=document.querySelector('#admin-invitation-history'),deletedSection=document.querySelector('#view-administration .deleted-profiles');
  async function loadInvitationHistory(){
   if(!current()||invitationsLoading||invitationsLoaded)return;invitationsLoading=true;const body=history.querySelector('[data-invitation-history-body]');body.innerHTML='<p role="status">Carregando histórico de convites…</p>';
   try{const invitations=await api('/api/invitations',{fresh:true});if(!current()||!body.isConnected)return;state.invitations=invitations;invitationsLoaded=true;history.querySelector('[data-invitation-count]').textContent=invitations.length;body.outerHTML=`<div class="admin-section-body"><div class="admin-table-wrap"><table class="data-table"><thead><tr><th>E-mail</th><th>Organização</th><th>Nível de permissão</th><th>Criado por</th><th>Validade</th><th>Status / e-mail</th><th></th></tr></thead><tbody>${state.invitations.length ? state.invitations.map(invitation => { const status = statusLabel(invitation); return `<tr><td><strong>${escapeHtml(invitation.email)}</strong></td><td>${escapeHtml(invitation.company_name || 'Todas as empresas')}</td><td>${escapeHtml(roleLabels[invitation.role] || invitation.role)}</td><td>${escapeHtml(invitation.inviter_name || '—')}</td><td>${relativeTime(invitation.expires_at)}</td><td><span class="invitation-status ${status.toLowerCase()}">${status}</span><small class="admin-cell-note">${({sent:'E-mail enviado',sending:'Envio em andamento',failed:'Falha no e-mail',not_configured:'E-mail não configurado',pending:'Aguardando envio'})[invitation.email_status]||'Envio não registrado'}</small></td><td>${['Pendente','Expirado'].includes(status)&&(invitation.role!=='master'||isGeneralAdmin)?`<button type="button" class="table-action" data-resend-invite="${invitation.id}" ${emailStatus.configured?'':'disabled'}>Reenviar e-mail</button>`:''}${status === 'Pendente' && (invitation.role!=='master'||isGeneralAdmin) ? `<button class="table-action" data-revoke-invite="${invitation.id}">Revogar</button>` : ''}</td></tr>`; }).join('') : '<tr><td colspan="7" class="empty-table">Nenhum convite criado ainda.</td></tr>'}</tbody></table></div></div>`;bindInvitationHistory();}
   catch(error){if(current()&&body.isConnected){body.innerHTML=`<p role="alert">${escapeHtml(error.message)}</p><button type="button" class="ghost-button" data-retry-invitations>Tentar novamente</button>`;body.querySelector('[data-retry-invitations]').onclick=()=>void loadInvitationHistory();}}finally{invitationsLoading=false;}
  }
  function bindInvitationHistory(){const body=history.querySelector('.admin-section-body');
  body.querySelectorAll('[data-resend-invite]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{const result=await api(`/api/invitations/${button.dataset.resendInvite}/resend`,{method:'POST',timeoutMs:90000,body:{}});await renderAdministration();document.querySelector('#admin-invites').open=true;showInvitationResult(result);}catch(error){toast('Não foi possível reenviar',error.message,'error');button.disabled=false;}});
  body.querySelectorAll('[data-revoke-invite]').forEach(button => button.addEventListener('click', async () => { await api(`/api/invitations/${button.dataset.revokeInvite}/revoke`, { method: 'POST' }); toast('Convite revogado', 'Este link não poderá mais ser utilizado.'); await renderAdministration(); }));
  }
  async function loadDeletedProfiles(){
   if(!current()||deletedLoading||deletedLoaded||!deletedSection)return;deletedLoading=true;const body=deletedSection.querySelector('[data-deleted-profiles-body]');body.innerHTML='<p role="status">Carregando perfis excluídos…</p>';
   try{const profiles=await api('/api/companies/deleted',{fresh:true});if(!current()||!body.isConnected)return;state.deletedCompanyProfiles=profiles;deletedLoaded=true;deletedSection.querySelector('summary').textContent=`Perfis excluídos (${profiles.length})`;const deletedProfiles=profiles;body.innerHTML=`<p>Perfis excluídos ficam fora da lista e com acesso bloqueado. Você pode restaurá-los aqui; automações permanecem pausadas.</p>${deletedProfiles.map(company=>`<div class="deleted-profile-row"><span><strong>${escapeHtml(company.name)}</strong><small>${escapeHtml(company.slug)}</small></span><button type="button" class="ghost-button" data-restore-profile="${company.id}">Restaurar perfil</button></div>`).join('')||'<p>Nenhum perfil excluído.</p>'}`;
  body.querySelectorAll('[data-restore-profile]').forEach(button=>button.onclick=async()=>{button.disabled=true;try{await api(`/api/companies/${button.dataset.restoreProfile}/restore`,{method:'POST',timeoutMs:90_000,body:{}});await loadCompanySwitcher();await renderAdministration();toast('Perfil restaurado','Revise as integrações e ative as automações quando desejar.');}catch(error){toast('Não foi possível restaurar',error.message,'error');button.disabled=false;}});
   }catch(error){if(current()&&body.isConnected){body.innerHTML=`<p role="alert">${escapeHtml(error.message)}</p><button type="button" class="ghost-button" data-retry-deleted>Tentar novamente</button>`;body.querySelector('[data-retry-deleted]').onclick=()=>void loadDeletedProfiles();}}finally{deletedLoading=false;}
  }
  history.addEventListener('toggle',()=>{if(history.open)void loadInvitationHistory();});deletedSection?.addEventListener('toggle',()=>{if(deletedSection.open)void loadDeletedProfiles();});
  const administrationSections=[...document.querySelectorAll('#view-administration .admin-menu > .admin-section')];
  administrationSections.forEach(section=>section.addEventListener('toggle',()=>{if(!section.open)return;administrationSections.forEach(other=>{if(other!==section)other.open=false;});}));
  document.querySelector('#admin-text-size')?.addEventListener('click',openTextSizeSettings);
  const customizationForm=document.querySelector('#company-customization-form');
  customizationForm?.elements.logo_file.addEventListener('change',async event=>{const file=event.target.files[0];if(!file)return;try{const image=await createImageBitmap(file);const scale=Math.min(1,320/Math.max(image.width,image.height));const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);customizationForm.elements.logo_url.value=canvas.toDataURL('image/webp',.82);image.close();}catch{toast('Imagem inválida','Escolha um arquivo PNG, JPG ou WebP.','error');}});
  customizationForm?.addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('button');button.disabled=true;try{const data=Object.fromEntries(new FormData(event.currentTarget));delete data.logo_file;const profile=await api('/api/company/profile',{method:'PATCH',timeoutMs:90_000,body:data});state.user={...state.user,companyName:profile.name,companyLogoUrl:profile.logo_url,companyPrimaryColor:profile.primary_color,companyAccentColor:profile.accent_color,companyThemeMode:profile.theme_mode};applyCompanyBrand(state.user);document.querySelector('#profile-name').textContent=profile.name;await loadCompanySwitcher();toast('Conta personalizada','Nome, imagem e tema foram atualizados.');await renderAdministration();document.querySelector('#admin-customization').open=true;}catch(error){toast('Não foi possível personalizar',error.message,'error');button.disabled=false;}});
  const directAccessForm = document.querySelector('#admin-direct-form');
  if (directAccessForm) {
    const updatePasswordMinimum = () => {
      const company = state.companies.find(item => Number(item.id) === Number(directAccessForm.elements.company_id.value));
      const minimum = company?.slug === 'atenva-testes' ? 8 : 10;
      directAccessForm.elements.password.minLength = minimum;
      directAccessForm.elements.password_2.minLength = minimum;
    };
    directAccessForm.elements.company_id.addEventListener('change', updatePasswordMinimum);
    updatePasswordMinimum();
  }
  document.querySelector('#admin-direct-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form=event.currentTarget;const button=form.querySelector('[type=submit]');button.disabled=true;
    try{const data=Object.fromEntries(new FormData(form));const users=[{name:data.name,email:data.email,password:data.password,role:data.role,company_id:data.company_id}];if(data.email_2)users.push({name:data.name_2,email:data.email_2,password:data.password_2,role:data.role,company_id:data.company_id});await api('/api/users',{method:'POST',timeoutMs:90_000,body:{users,replace_existing:data.replace_existing==='on'}});toast(users.length>1?'Acessos criados':'Acesso criado',users.length>1?'Os administradores já podem entrar no Atenva.':'O administrador já pode entrar no Atenva.');await renderAdministration();document.querySelector('#admin-users').open=true;}
    catch(error){toast('Não foi possível criar o acesso',error.message,'error');}
    finally{button.disabled=false;}
  });
  document.querySelector('#create-profile-only')?.addEventListener('click',()=>{const form=document.querySelector('#company-form');form.reset();delete form.dataset.creationComplete;delete form.dataset.creationFingerprint;delete form.dataset.creationRequestId;form.querySelectorAll('button').forEach(b=>b.disabled=false);openModal('company-modal');});
  const provisionForm = document.querySelector('#client-provision-form');
  if (provisionForm) bindClientOnboarding(provisionForm);
  provisionForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const form=event.currentTarget;
    try {await submitCompanyOnce(form,async()=>{
      const data=Object.fromEntries(new FormData(form));
      if(data.access_mode!=='password')delete data.admin_password;
      const result=await api('/api/clients',{method:'POST',timeoutMs:90_000,body:creationPayload(form,data)});
      form.dataset.creationComplete='true';
      form.reset();
      await renderAdministration();
      document.querySelector('#admin-clients').open=true;
      document.querySelector('#client-access-link').value=result.company.access_url;
      document.querySelector('#client-invite-link').value=result.invitation?.invite_url||'';
      document.querySelector('[data-client-invite-result]').hidden=!result.invitation;
      document.querySelector('#client-access-instructions').textContent=result.invitation?'Envie o convite ao administrador para ele definir a senha. Depois, ele pode convidar a equipe em Administração → Convites.':'O acesso já está ativo com o e-mail e a senha definidos. O administrador pode convidar sua equipe em Administração → Convites.';
      document.querySelector('#open-created-client').onclick=()=>location.assign(result.company.access_url);
      document.querySelector('#client-provision-summary').textContent=`${result.company.name} foi criado no plano ${planLabels[result.company.plan]||result.company.plan}.`;
      document.querySelector('#client-provision-result').hidden=false;
      document.querySelector('#client-provision-result').focus();
      document.querySelectorAll('[data-copy-client]').forEach(copy=>copy.onclick=async()=>{const input=document.querySelector(copy.dataset.copyClient==='access'?'#client-access-link':'#client-invite-link');await navigator.clipboard.writeText(input.value);toast('Link copiado','Pronto para enviar ao cliente.');});
      toast('Cliente criado','O ambiente isolado e o convite do administrador estão prontos.');
    });} catch(error){const feedback=form.querySelector('.client-step-error');feedback.textContent=error.message;feedback.hidden=false;toast('Não foi possível criar o cliente',error.message,'error');}
  });
  document.querySelectorAll('[data-copy-url]').forEach(button=>button.addEventListener('click',async()=>{await navigator.clipboard.writeText(button.dataset.copyUrl);toast('Link copiado','Envie este endereço para o cliente acessar.');}));
  document.querySelectorAll('[data-delete-profile]').forEach(button=>button.onclick=()=>{
   const company=state.companies.find(item=>String(item.id)===button.dataset.deleteProfile);if(!company)return;
   const host=document.querySelector('#detail-modal-content');host.innerHTML=`<div class="modal-icon">${icon('trash')}</div><h2>Excluir perfil</h2><p>O perfil <strong>${escapeHtml(company.name)}</strong> será removido da lista e seu acesso será bloqueado. As automações serão pausadas. Ele poderá ser restaurado em “Perfis excluídos”.</p><form id="delete-profile-form"><label>Digite ${escapeHtml(company.name)} para confirmar<input name="confirmation" required autocomplete="off"></label><p class="login-error" id="delete-profile-error" role="alert" hidden></p><div class="modal-actions"><button type="button" class="ghost-button" id="cancel-delete-profile">Cancelar</button><button type="submit" class="danger-outline ghost-button">Excluir perfil</button></div></form>`;openModal('detail-modal');host.querySelector('#cancel-delete-profile').onclick=closeModals;
   host.querySelector('form').onsubmit=async event=>{event.preventDefault();const submit=event.currentTarget.querySelector('[type=submit]');submit.disabled=true;try{await api(`/api/companies/${company.id}`,{method:'DELETE',body:Object.fromEntries(new FormData(event.currentTarget))});closeModals();state.companies=await api('/api/companies');await loadCompanySwitcher();await renderAdministration();toast('Perfil excluído','O acesso está bloqueado. A recuperação está disponível em Perfis excluídos.');}catch(error){const box=host.querySelector('#delete-profile-error');box.hidden=false;box.textContent=error.message;submit.disabled=false;}};
  });
  document.querySelectorAll('[data-client-plan]').forEach(select=>select.addEventListener('change',async()=>{try{await api(`/api/companies/${select.dataset.clientPlan}`,{method:'PATCH',timeoutMs:90_000,body:{plan:select.value}});toast('Plano atualizado','A alteração já está valendo.');}catch(error){toast('Não foi possível alterar',error.message,'error');await renderAdministration();}}));
  document.querySelectorAll('[data-client-status]').forEach(select=>select.addEventListener('change',async()=>{try{await api(`/api/companies/${select.dataset.clientStatus}`,{method:'PATCH',timeoutMs:90_000,body:{status:select.value}});toast('Status atualizado',select.value==='suspended'?'O acesso do cliente foi suspenso.':'A alteração já está valendo.');}catch(error){toast('Não foi possível alterar',error.message,'error');await renderAdministration();}}));
  document.querySelector('#admin-invite-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget; const button = form.querySelector('[type=submit]'); button.disabled = true;
    try {
      const result = await api('/api/invitations', { method: 'POST',timeoutMs:90000, body: Object.fromEntries(new FormData(form)) });
      await renderAdministration();document.querySelector('#admin-invites').open=true;showInvitationResult(result);
    } catch (error) { toast('Não foi possível convidar', error.message, 'error'); }
    finally { button.disabled = false; }
  });
  const showInvitationResult=result=>{
    const box=document.querySelector('#invite-result'),input=document.querySelector('#invite-link');input.value=result.invite_url;box.hidden=false;
    const message=result.email_sent?'O serviço confirmou o envio. A pessoa receberá um link para criar a própria senha; se já tem conta, usará a senha atual.':result.email_error==='email_provider_not_configured'?'O convite foi criado, mas o serviço de e-mail ainda precisa ser ativado. O e-mail não foi enviado.':'O convite foi criado, mas o e-mail não foi enviado. Use Reenviar e-mail para tentar novamente.';
    box.querySelector('[data-invite-result-title]').textContent=result.email_sent?'Convite enviado por e-mail':'Convite criado · e-mail não enviado';box.querySelector('[data-invite-result-message]').textContent=message;
    document.querySelector('#copy-invite').onclick=async()=>{await navigator.clipboard.writeText(input.value);toast('Link copiado','O link também pode ser compartilhado diretamente.');};toast(result.email_sent?'Convite enviado':'E-mail não enviado',message,result.email_sent?'success':'error');
  };
  document.querySelectorAll('[data-add-profile]').forEach(button=>button.onclick=()=>{
    const user=state.users.find(item=>Number(item.id)===Number(button.dataset.addProfile));if(!user)return;
    const available=state.companies.filter(company=>!user.memberships?.some(m=>Number(m.id)===Number(company.id)&&m.is_active)&&['active','trial'].includes(company.status));
    const host=document.querySelector('#detail-modal-content');host.innerHTML=`<h2>Convidar para outro perfil</h2><p>${escapeHtml(user.name)} · ${escapeHtml(user.email)}</p><p>A pessoa mantém o mesmo login e sua senha atual. O novo acesso só é liberado quando ela aceitar.</p><form id="add-profile-invite"><label>Novo perfil<select name="company_id" required><option value="">Selecione o perfil</option>${available.map(company=>`<option value="${company.id}">${escapeHtml(company.name)}</option>`).join('')}</select></label><label>Permissão neste perfil<select name="role"><option value="agent">Atendente</option><option value="manager">Gestor</option><option value="admin">Administrador da empresa</option></select></label><div class="modal-actions"><button type="button" class="ghost-button" data-cancel-profile>Cancelar</button><button class="primary-button" type="submit" ${available.length&&emailStatus.configured?'':'disabled'}>Enviar convite por e-mail</button></div></form>`;openModal('detail-modal');host.querySelector('[data-cancel-profile]').onclick=closeModals;
    host.querySelector('form').onsubmit=async event=>{event.preventDefault();const form=event.currentTarget,submit=form.querySelector('[type=submit]');submit.disabled=true;try{const result=await api('/api/invitations',{method:'POST',timeoutMs:90000,body:{...Object.fromEntries(new FormData(form)),email:user.email}});closeModals();await renderAdministration();document.querySelector('#admin-invites').open=true;showInvitationResult(result);}catch(error){toast('Não foi possível convidar',error.message,'error');submit.disabled=false;}};
  });
  document.querySelectorAll('[data-user-role]').forEach(select=>select.addEventListener('change',async()=>{try{await api(`/api/users/${select.dataset.userRole}`,{method:'PATCH',timeoutMs:90_000,body:{role:select.value,company_id:select.dataset.companyId}});toast('Permissão atualizada','O novo nível de acesso já está valendo.');}catch(error){toast('Não foi possível alterar',error.message,'error');await renderAdministration();}}));
  document.querySelectorAll('[data-user-status]').forEach(button=>button.addEventListener('click',async()=>{try{await api(`/api/users/${button.dataset.userStatus}`,{method:'PATCH',timeoutMs:90_000,body:{is_active:button.dataset.active!=='1',company_id:button.dataset.companyId}});await renderAdministration();}catch(error){toast('Não foi possível alterar',error.message,'error');}}));
  document.querySelectorAll('[data-platform-team]').forEach(select=>select.addEventListener('change',async()=>{select.disabled=true;try{await api(`/api/platform/users/${select.dataset.platformTeam}`,{method:'PATCH',timeoutMs:90_000,body:{team_company_id:select.value?Number(select.value):null}});toast('Equipe atualizada','A permissão global permanece independente da equipe visível.');await renderAdministration();}catch(error){toast('Não foi possível alterar',error.message,'error');select.disabled=false;}}));
  document.querySelectorAll('[data-platform-edit]').forEach(button=>button.addEventListener('click',()=>{
   const user=state.users.find(user=>Number(user.id)===Number(button.dataset.platformEdit));if(!user)return;
   const host=document.querySelector('#detail-modal-content');host.innerHTML=`<h2>Editar acesso</h2><p>Altere o nome e o e-mail. Uma mudança de e-mail encerra as sessões deste usuário.</p><form id="platform-identity-form"><label>Nome<input name="name" value="${escapeHtml(user.name)}" required maxlength="120"></label><label>E-mail<input name="email" type="${user.email==='teste'?'text':'email'}" value="${escapeHtml(user.email)}" ${user.is_general_admin?'readonly aria-describedby="primary-email-note"':''} required maxlength="254">${user.is_general_admin?'<small id="primary-email-note">E-mail protegido da gestão principal da Atenva.</small>':''}</label><p role="alert" id="platform-user-error" hidden></p><div class="modal-actions"><button type="button" class="ghost-button" id="platform-user-cancel">Cancelar</button><button type="submit" class="primary-button">Salvar acesso</button></div></form>`;openModal('detail-modal');host.querySelector('#platform-user-cancel').onclick=closeModals;
   host.querySelector('form').onsubmit=async event=>{event.preventDefault();const submit=event.currentTarget.querySelector('[type=submit]');submit.disabled=true;try{const identity=Object.fromEntries(new FormData(event.currentTarget));await api(`${isMaster?'/api/platform/users/':'/api/users/'}${user.id}`,{method:'PATCH',timeoutMs:90_000,body:identity});if(Number(user.id)===Number(state.user.id)){state.user.name=identity.name.trim();document.querySelector('#sidebar-user-name').textContent=state.user.name;document.querySelector('#sidebar-user-avatar').textContent=initials(state.user.name);}closeModals();toast('Acesso atualizado','Os dados de login foram atualizados.');await renderAdministration();}catch(error){const box=host.querySelector('#platform-user-error');box.hidden=false;box.textContent=error.message;submit.disabled=false;}};
  }));
  document.querySelectorAll('[data-delete-user]').forEach(button=>button.addEventListener('click',async()=>{if(!confirm('Remover este acesso? A pessoa precisará ser convidada novamente.'))return;try{await api(`/api/users/${button.dataset.deleteUser}`,{method:'DELETE',timeoutMs:90_000});toast('Acesso removido','O usuário não possui mais acesso a esta empresa.');await renderAdministration();}catch(error){toast('Não foi possível excluir',error.message,'error');}}));
  if(expandedSection){const section=document.getElementById(expandedSection);if(section)section.open=true;}
}
async function completeTask(id, completed = true) { await api(`/api/tasks/${id}`, { method: 'PATCH', body: { status: completed ? 'completed' : 'pending' } }); toast(completed?'Tarefa concluída':'Tarefa reaberta', 'O histórico e o calendário foram atualizados.'); await refreshTaskSurfaces(); }

let emailModule;
async function renderEmail(){
  const module=await (emailModule ||= import('./email.js?v=20261110.2').then(({createEmailModule})=>createEmailModule({state,api,escapeHtml,icon,openModal,closeModals,toast,relativeTime,getNavigationToken:()=>navigationToken,onExit:()=>navigate('overview')})).catch(error=>{emailModule=null;throw error;}));
  if(state.view==='email')return module.renderEmail();
}

let relationshipModule;
async function renderRelationships(){
  const module=await (relationshipModule ||= import('./relationships.js?v=20261107.2').then(({createRelationshipModule})=>createRelationshipModule({state,api,escapeHtml,icon,openModal,closeModals,toast,initials,money,relativeTime,setLoading})).catch(error=>{relationshipModule=null;throw error;}));
  if(state.view==='automations'&&state.automationTab==='relationships')return module.renderRelationships();
}
async function renderOutcomeAutomations(){const host=document.querySelector('#view-outcome-automations'),scope=scopedPreference('pipeline-outcome-automations'),context=workflowContext();const {renderPipelineOutcomes}=await import('./assets/pipeline-outcomes.js');if(!host.isConnected||scope!==scopedPreference('pipeline-outcome-automations'))return;return renderPipelineOutcomes(host,{api:context.api,isCurrent:()=>context.isCurrent()&&scope===scopedPreference('pipeline-outcome-automations')&&state.view==='automations',canEdit:canUse(state.user,'pipelines.edit'),onSaved:()=>toast('Automação salva','Os próximos resultados seguirão os destinos configurados.')});}
async function renderAutomations(){
  const host=document.querySelector('#view-automations');
  host.innerHTML=`<div class="automation-hub-head"><div><h2>Automações</h2><p>Ativações da base, disparos e continuidade dos negócios em um só lugar.</p></div><div class="automation-hub-tabs" role="tablist"><button type="button" data-automation-tab="relationships" role="tab">Ativações da Base</button><button type="button" data-automation-tab="campaigns" role="tab">Disparos</button><button type="button" data-automation-tab="pipelines" role="tab">Avanço Automático</button><button type="button" data-automation-tab="outcomes" role="tab">Automação entre Funis</button></div></div><div id="view-relationships"></div><div id="view-campaigns"></div><div id="view-pipeline-automations"></div><div id="view-outcome-automations"></div>`;
  const loadedTabs = new Map();
  const tabRenderers={relationships:renderRelationships,campaigns:renderCampaigns,pipelines:renderPipelineAutomations,outcomes:renderOutcomeAutomations};
  const selectTab=async tab=>{state.automationTab=Object.hasOwn(tabRenderers,tab)?tab:'relationships';host.querySelector('#view-outcome-automations').hidden=state.automationTab!=='outcomes';host.querySelector('#view-pipeline-automations').hidden=state.automationTab!=='pipelines';host.querySelector('#view-relationships').hidden=state.automationTab!=='relationships';host.querySelector('#view-campaigns').hidden=state.automationTab!=='campaigns';host.querySelectorAll('[data-automation-tab]').forEach(button=>{const active=button.dataset.automationTab===state.automationTab;button.classList.toggle('active',active);button.setAttribute('aria-selected',String(active));});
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
let formsWorkspace;
async function renderForms(){const {createFormsWorkspace}=await import('./assets/forms.js');formsWorkspace ||= createFormsWorkspace({api,toast,isCurrent:()=>state.view==='forms'});return formsWorkspace.render();}
async function renderApprovalWorkspace(){
  const company = state.user?.companyId, userId = state.user?.id, token = navigationToken;
  const isCurrent = () => state.view === 'content-approval' && state.user?.companyId === company && state.user?.id === userId && navigationToken === token;
  const {renderContentApproval} = await import('./assets/content-approval.js');
  if (isCurrent()) return renderContentApproval(document.querySelector('#view-content-approval'), {api,isCurrent,user:state.user,openInstagram:async()=>{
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

const renderers = { 'content-approval':renderApprovalWorkspace, 'padock-orders':()=>renderPadock('padock-orders'),'padock-quotes':()=>renderPadock('padock-quotes'),'padock-clients':()=>renderPadock('padock-clients'),'padock-finance':()=>renderPadock('padock-finance'),'padock-fiscal':()=>renderPadock('padock-fiscal'),'padock-print':()=>renderPadock('padock-print'), forms:renderForms, overview: ()=>state.user?.companySlug==='padock-camiseteria'?renderPadock('overview'):renderOverview(), inbox: renderInbox, email:renderEmail, deal:renderDealPage, pipeline: renderPipeline, qualification: renderQualification, contacts: renderContacts, automations:renderAutomations, tasks: renderTasks, agent: renderAgent, knowledge: renderKnowledge, 'meta-ads': renderChannels, meta: renderMeta, administration: renderAdministration };
const titles = { 'content-approval':'Aprovação de conteúdo', 'padock-orders':'Pedidos','padock-quotes':'Orçamentos','padock-clients':'Clientes','padock-finance':'Financeiro','padock-fiscal':'Notas fiscais','padock-print':'Ordens de produção', forms:'Formulários', overview: 'Visão geral', inbox: 'Conversas', email:'E-mail', deal:'Negócio', pipeline: 'Funis', qualification: 'Relatórios', contacts: 'Contatos', automations:'Automações', tasks: 'Tarefas', agent: 'Agente Atenva', knowledge: 'Conhecimento', 'meta-ads': 'Canais', meta: 'Integrações', administration: 'Administração' };

function rememberedWorkspaceView(){
 if(dealIdFromHash(location.hash))return 'deal';
 let saved='';try{saved=localStorage.getItem(scopedPreference('last-view'))||'';}catch{}
 const canAdmin=state.user?.isMaster||state.user?.role==='admin'||['owner','admin'].includes(state.user?.companyRole);
 return restoredWorkspaceView(location.hash,saved,canAdmin);
}
let navigationToken = 0,navigationIntent=0;

async function navigate(view, payload, {force=false,fromHistory=false}={}) {
  const previousView=state.view;
  if(view==='relationships'||view==='campaigns'){state.automationTab=view;view='automations';}
  if (!renderers[view]) return;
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
  const token = ++navigationToken;
  cancelWorkspaceCodeWarmup();
  if(view!=='inbox'){conversationPreviewCleanup?.();conversationPreviewCleanup=null;closeInboxTagPopover();messageActionsCleanup?.();messageActionsCleanup=null;chatToolsCleanup?.();chatToolsCleanup=null;chatMediaCleanup?.();chatMediaCleanup=null;voiceRecorderCleanup?.();voiceRecorderCleanup=null;voicePlayersCleanup?.();voicePlayersCleanup=null;}
  state.view = view;
  try{localStorage.setItem(scopedPreference('last-view'),view==='deal'?'pipeline':view);const hash=view==='deal'?dealHash(state.activeDealId):'#'+workspaceRoutes[view],url=location.pathname+location.search+hash;if((view==='deal'||previousView==='deal')&&!fromHistory&&location.hash!==hash)history.pushState({},'',url);else history.replaceState({},'',url);}catch{}
  if(view!=='inbox')stopInboxLive();
  if(view!=='pipeline')stopPipelineLive();
  setPageHeading(view);
  closeMobileSidebar();
  const target = document.querySelector(`#view-${view}`);
  document.querySelectorAll('.view').forEach(item => item.classList.toggle('active', item === target));
  document.querySelectorAll('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === view||view==='deal'&&item.dataset.view==='pipeline'));
  const reusable=!force&&!target?.querySelector('.view-load-error')&&!view.startsWith('padock-')&&!(view==='overview'&&state.user?.companySlug==='padock-camiseteria')&&view!=='inbox'&&view!=='email'&&view!=='tasks'&&view!=='forms'&&view!=='content-approval'&&Object.hasOwn(renderers,view)&&!payload&&Date.now()-(recentViews.get(view)||0)<15000&&target?.children.length;
  if(reusable){if(view==='meta-ads')animateChannelMetrics(target);if(view==='pipeline'){pipelinePolling.activity();schedulePipelineLive(0);}target.classList.remove('view-enter');requestAnimationFrame(()=>{if(token===navigationToken)target.classList.add('view-enter');});scheduleWorkspaceCodeWarmup(view,token);return;}
  if(view!=='tasks')setLoading(`#view-${view}`);
  try {
    if(payload)await renderers[view](payload);
    else await viewLoads.run(`${scopedPreference('view-load')}:${view}`,()=>renderers[view]());
    if(token===navigationToken)recentViews.set(view,Date.now());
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
    target?.classList.remove('is-loading');
    if (token === navigationToken && target) {
      target.classList.remove('view-enter');
      requestAnimationFrame(() => { if(token === navigationToken) target.classList.add('view-enter'); });
      if(view==='inbox')scheduleInboxLive();
      if(view==='pipeline')schedulePipelineLive();
      scheduleWorkspaceCodeWarmup(view,token);
    }
  }
}

function bindViewLinks() { document.querySelectorAll('[data-view-link]').forEach(button => { button.onclick = () => navigate(button.dataset.viewLink); }); }
window.addEventListener('popstate',()=>{if(!state.user)return;const id=dealIdFromHash(location.hash);if(id&&state.view==='deal'&&state.activeDealId===id)return;void navigate(id?'deal':rememberedWorkspaceView(),id?{dealId:id}:undefined,{force:true,fromHistory:true});});
document.querySelectorAll('.nav-item').forEach(button => button.addEventListener('click', () => navigate(button.dataset.view)));
let workspaceWarmTimer=null,workspaceWarmCount=0,workspaceCodeWarmTimer=null;
const workspaceCodeWarmup=createIdleCodeWarmup(),workspaceWarmJobs=new Map();
function cancelWorkspaceCodeWarmup(){clearTimeout(workspaceCodeWarmTimer);workspaceCodeWarmTimer=null;workspaceCodeWarmup.cancel();}
function scheduleWorkspaceCodeWarmup(view,token){
 if(view.startsWith('padock-')||view==='content-approval'||!state.user||navigator.connection?.saveData||['slow-2g','2g'].includes(navigator.connection?.effectiveType))return;
 const scope=scopedPreference('workspace-code'),isCurrent=()=>Boolean(state.user)&&scope===scopedPreference('workspace-code')&&token===navigationToken&&!document.hidden;
 workspaceCodeWarmTimer=setTimeout(()=>{workspaceCodeWarmTimer=null;if(isCurrent())workspaceCodeWarmup.start({scope,currentView:view,isCurrent});},700);
}
function warmWorkspace(view){
 if(!state.user||state.view===view||document.hidden||navigator.connection?.saveData||workspaceWarmCount>=2)return;
 const key=`${scopedPreference('workspace-warm')}:${view}`;if(workspaceWarmJobs.has(key))return workspaceWarmJobs.get(key);
 workspaceWarmCount++;
 const jobs=(workspaceWarmReads[view]||[]).map(path=>api(path,workspaceWarmReadOptions(path)).catch(()=>{}));
 const warm=path=>jobs.push(api(path).catch(()=>{}));
 if(view==='pipeline')warm(pipelineReadPath());
 if(view==='administration')warm(state.user.isMaster?'/api/platform/users':'/api/users');
 if(view==='contacts')warm(`/api/contacts/page?${contactReadQuery().initialQuery}`);
 if(view==='agent'){const params=new URLSearchParams();if(state.agentCommandSessionId)params.set('session_id',state.agentCommandSessionId);warm(`/api/agent/workspace?${params}`);}
 if(view==='qualification'){let filters={};try{filters=JSON.parse(localStorage.getItem(scopedPreference('insights-report-filters'))||'{}')||{};}catch{}filters=normalizeReportFilter(filters);warm('/api/insights/dashboard?'+new URLSearchParams(Object.entries(filters).filter(([key,value])=>['start','end','owner','pipeline'].includes(key)&&value)));}
 if(view==='tasks'&&state.taskView==='list'){const params=new URLSearchParams({start:'0001-01-01',end:'9999-12-31',internal_only:'1',include_undated:'1',all_dates:'1'});if(state.taskOwnerFilter)params.set('assigned_to',state.taskOwnerFilter);warm('/api/tasks?'+params);}
 if(view==='overview')jobs.push(api(`/api/dashboard?${overviewQuery()}`).catch(()=>{}));
 jobs.push(warmWorkspaceCode(view));
 const pending=Promise.allSettled(jobs).finally(()=>{workspaceWarmCount--;if(workspaceWarmJobs.get(key)===pending)workspaceWarmJobs.delete(key);});workspaceWarmJobs.set(key,pending);return pending;
}
document.querySelectorAll('.nav-item').forEach(button=>{
 const schedule=()=>{clearTimeout(workspaceWarmTimer);const scope=scopedPreference('workspace-warm');workspaceWarmTimer=setTimeout(()=>{if(scope===scopedPreference('workspace-warm'))warmWorkspace(button.dataset.view);},140);};
 button.addEventListener('pointerenter',schedule,{passive:true});button.addEventListener('focus',schedule);
 button.addEventListener('pointerdown',()=>{clearTimeout(workspaceWarmTimer);void warmWorkspace(button.dataset.view);},{passive:true});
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
  overlay.hidden=false;
  const dialog=overlay.querySelector('.modal')||overlay.firstElementChild;
  if(dialog){dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');const title=dialog.querySelector('h2');if(title){title.id||=`${id}-title`;dialog.setAttribute('aria-labelledby',title.id);}}
  (overlay.querySelector('input:not([type=hidden]):not(:disabled),textarea:not(:disabled),select:not(:disabled)')||overlay.querySelector('button:not(:disabled)'))?.focus();
}
function closeModals() {
  stopTutorial();const wasOpen=Boolean(document.querySelector('.modal-backdrop:not([hidden])'));
  activeRecordSearchCleanup?.();activeRecordSearchCleanup=null;
  document.querySelectorAll('.modal-backdrop').forEach(modal=>{modal.hidden=true;});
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
async function openGlobalSearch() {
  const ticket=++globalSearchTicket,scope=scopedPreference('record-search');
  try {
    const {openRecordSearch}=await(searchModulePromise ||= import('./assets/record-search.js?v=20261109.5'));
    if(ticket!==globalSearchTicket||scope!==scopedPreference('record-search'))return;
    activeRecordSearchCleanup?.();
    const host=document.querySelector('#detail-modal-content');
    const views=[...document.querySelectorAll('.nav-item:not([hidden])')].map(button=>({view:button.dataset.view,label:button.querySelector('span')?.textContent||button.title}));
    activeRecordSearchCleanup=openRecordSearch({host,api,escapeHtml,openModal,scopeKey:()=>scopedPreference('record-search'),isOpen:()=>!document.querySelector('#detail-modal').hidden,views,
      onNavigate:view=>{closeModals();navigate(view);},
      onResult:async(result,isValid)=>{
        if(result.type==='contact'){
          const [contact,organizations]=await Promise.all([api(`/api/contacts/${result.id}`),api('/api/organizations')]);
          if(!isValid())return;
          state.contacts=[...new Map([...state.contacts,contact].map(c=>[c.id,c])).values()];state.organizations=organizations;
          closeModals();openContactDetail(contact.id);
        }else if(result.type==='company'){
          if(!isValid())return;
          try{localStorage.setItem(scopedPreference('contact-filters'),JSON.stringify({company:String(result.id)}));localStorage.setItem(scopedPreference('contact-browser'),JSON.stringify({q:'',scope:'all',page:1}));}catch{}
          state.contactView='people';closeModals();await navigate('contacts',{refresh:true});
        }else if(result.type==='deal'){
          const record=await api(`/api/deals/${result.id}`);if(!isValid())return;
          closeModals();state.selectedPipelineId=record.pipeline_id;await openDealDetail(record.id,record);
        }else if(result.type==='task'){
          const record=await api(`/api/tasks/${result.id}`);if(!isValid())return;
          closeModals();
          host.innerHTML=`<p class="overline">Tarefa</p><h2>${escapeHtml(record.title)}</h2><p>${escapeHtml(record.description||'')}</p><p>Prazo: ${record.due_at?escapeHtml(dateFromUtc(record.due_at).toLocaleString('pt-BR')):'Sem data'}</p><p>Status: ${record.status==='completed'?'Concluída':'Pendente'}</p><button type="button" class="primary-button" id="search-task-calendar">Abrir na agenda</button>`;
          openModal('detail-modal');host.querySelector('button').onclick=()=>{
            const anchor=dateFromUtc(record.due_at);state.taskCalendarDate=Number.isFinite(anchor.getTime())?anchor:new Date();state.taskView=record.due_at?'day':'list';state.taskRange=null;
            closeModals();navigate('tasks');
          };
        }
      }
    });
  }catch(error){searchModulePromise=null;if(scope===scopedPreference('record-search'))toast('Busca indisponível',error.message,'error');}
}
document.querySelector('#global-search').addEventListener('click',openGlobalSearch);
document.querySelector('#global-search').setAttribute('aria-label','Pesquisar no Atenva');
const searchShortcut=document.querySelector('#global-search kbd');if(searchShortcut)searchShortcut.textContent=/Mac|iPhone|iPad/.test(navigator.platform)?'⌘ K':'Ctrl K';

document.querySelector('#knowledge-form').addEventListener('submit', async event => {
  event.preventDefault(); const form=event.currentTarget; const values=new FormData(form); const file=values.get('playbook'); if(file?.size){ values.set('content',await file.text()); if(!values.get('title'))values.set('title',file.name.replace(/\.[^.]+$/,'')); values.set('category','Playbook'); } const data={id:values.get('id'),title:values.get('title'),category:values.get('category'),content:values.get('content')};
  data.priority=Number(values.get('priority')||50);data.is_authoritative=values.has('is_authoritative');
  try { await api(data.id?`/api/knowledge/${data.id}`:'/api/knowledge', { method: data.id?'PUT':'POST', body: data }); closeModals(); form.reset(); toast('Playbook atualizado', 'O agente e o funil já receberam as novas orientações.'); await renderKnowledge(); }
  catch (error) { toast('Não foi possível adicionar', error.message, 'error'); }
});

document.querySelector('#task-form').addEventListener('submit', async event => {
  event.preventDefault(); const form = event.currentTarget; const data = Object.fromEntries(new FormData(form));
  data.contact_id = data.contact_id ? Number(data.contact_id) : null; data.conversation_id = data.conversation_id ? Number(data.conversation_id) : null; data.deal_id = data.deal_id ? Number(data.deal_id) : null; data.assigned_to = Number(data.assigned_to); data.due_at = new Date(`${data.due_date}T${data.due_time}`).toISOString(); delete data.due_date; delete data.due_time;
  const taskId=data.task_id;delete data.task_id;
  try { const result=await api(taskId?`/api/tasks/${taskId}`:'/api/tasks', { method: taskId?'PATCH':'POST', body: data }); closeModals(); toast(taskId?'Tarefa atualizada':'Tarefa criada', result.calendar_sync_warning||(result.deal_id?'A tarefa ficou vinculada ao negócio e ao contato.':'A alteração foi sincronizada com o calendário.')); await refreshTaskSurfaces(); }
  catch (error) { toast(taskId?'Não foi possível atualizar':'Não foi possível criar', error.message, 'error'); }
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
  const form = event.currentTarget; const button = form.querySelector('[type=submit]'); const values = Object.fromEntries(new FormData(form));
  const value = Number(values.value || 0);
  const body = { lead_source_id:values.deal_lead_source_id?Number(values.deal_lead_source_id):undefined,lead_temperature:values.deal_lead_temperature||null,title: values.title, contact_id: values.contact_id ? Number(values.contact_id) : null, contact: values.contact_id ? null : { first_name:values.contact_first_name, last_name:values.contact_last_name, name:`${values.contact_first_name||''} ${values.contact_last_name||''}`.trim(), phone:values.contact_phone, email:values.contact_email, social:values.contact_social, company:values.contact_company, company_phone:values.company_phone, company_email:values.company_email, company_socials:values.company_socials, company_website:values.company_website, source:(state.leadSources||[]).find(source=>source.id===Number(values.deal_lead_source_id))?.code, temperature:values.deal_lead_temperature||undefined, tags:values.contact_tags, segment:values.contact_segment, notes:values.contact_notes, client_type:values.client_type, budget:values.budget, payment_method:values.payment_method, objective:values.client_objective }, stage_id: Number(values.stage_id), value_cents: Math.round(value * 100), score: Number(values.score || 0), expected_close_at: values.expected_close_at || null };
  button.disabled = true; button.textContent = 'Criando…';
  try {
    const created=await api('/api/deals', { method: 'POST', timeoutMs:90_000, body });
    closeModals(); form.reset(); toast('Negócio criado','O novo card já está disponível no funil.'); await renderPipeline();
  } catch (error) { toast('Não foi possível criar o negócio', error.message, 'error'); }
  finally { button.disabled = false; button.textContent = 'Criar negócio'; }
});

document.querySelector('#edit-pipeline-form').addEventListener('submit', async event => {
  event.preventDefault(); const form=event.currentTarget; const button=form.querySelector('[type=submit]');
  const rows=[...document.querySelectorAll('#pipeline-stage-editor .pipeline-stage-row')];
  const stages=rows.map(row=>({id:row.dataset.stageId?Number(row.dataset.stageId):null,name:row.querySelector('[data-stage-name]').value.trim(),trigger_phrases:row.querySelector('[data-stage-triggers]').value.split(/[,;\n]/).map(value=>value.trim()).filter(Boolean)}));
  if(stages.some(stage=>!stage.name))return toast('Nome obrigatório','Preencha o nome de todas as etapas.','error');
  const name=form.elements.pipeline_name.value.trim();
  if(!name)return toast('Nome obrigatório','Preencha o nome do funil.','error');
  button.disabled=true;button.textContent='Salvando…';
  try{


    const updated=await api(`/api/pipelines/${state.selectedPipelineId}/stages`,{method:'PUT',timeoutMs:90000,body:{name,stages}});
    state.pipelines=state.pipelines.map(pipeline=>pipeline.id===state.selectedPipelineId?{...pipeline,name:updated.name}:pipeline);
    closeModals();toast('Funil atualizado','Nome e etapas foram salvos.');
    await renderPipeline().catch(error=>toast('Funil salvo','Não foi possível atualizar a visualização. Reabra a seção Funis.','error'));
  }
  catch(error){toast('Não foi possível editar',error.message,'error');}
  finally{button.disabled=false;button.textContent='Salvar funil';}
});

bindLossReasonControls(document.querySelector('#loss-modal'));
document.querySelector('#loss-form').addEventListener('submit', async event => {
  event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget));
  try { await api(`/api/deals/${data.deal_id}`, { method: 'PATCH', timeoutMs:90_000, body: { status: 'lost', lost_reason_id:Number(data.lost_reason_id), recovery_strategy:data.recovery_strategy } }); closeModals(); toast('Perda registrada', data.recovery_strategy==='retomada'?'Uma nova oportunidade foi criada no funil Retomada.':'O contato recebeu o tratamento comercial escolhido.'); await renderPipeline(); }
  catch (error) { toast('Não foi possível encerrar', error.message, 'error'); }
});

document.querySelector('#dashboard-form').addEventListener('submit', async event => {
  event.preventDefault(); const cards = new FormData(event.currentTarget).getAll('cards');
  if (!cards.length) return toast('Escolha pelo menos um card', 'O dashboard precisa de um indicador.', 'error');
  state.dashboardPreferences = await api('/api/dashboard/preferences', { method: 'PUT', body: { cards } }); closeModals(); toast('Dashboard personalizado', 'Sua seleção foi salva.'); await renderOverview();
});

document.querySelector('#new-company-button').addEventListener('click',async event=>{event.stopPropagation();document.querySelector('#profile-popover').hidden=true;await openClientOnboarding();});
document.querySelector('#company-form').addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;try{await submitCompanyOnce(form,async()=>{const company=await api('/api/companies',{method:'POST',body:creationPayload(form,Object.fromEntries(new FormData(form)))});await api(`/api/companies/${company.id}/activate`,{method:'POST',body:{}});location.assign(company.access_url);});}catch(error){toast('Não foi possível criar',error.message,'error');}});
document.querySelector('#template-form').addEventListener('submit',async event=>{event.preventDefault();const button=event.currentTarget.querySelector('[type=submit]');button.disabled=true;try{await api('/api/message-templates',{method:'POST',body:Object.fromEntries(new FormData(event.currentTarget))});closeModals();toast('Modelo salvo','A mensagem já pode ser selecionada em uma campanha.');await renderCampaigns(state.selectedCampaignId);}catch(error){toast('Não foi possível salvar',error.message,'error');}finally{button.disabled=false;}});

let systemTourIndex=0,systemTourPaint=0;let activeTourTarget=null;let activeTourClickHandler=null;
const currentProductTour=()=>companyProductTour(state.user?.companySlug,{version:productTourVersion,steps:systemTourSteps});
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

document.querySelector('#toggle-password').addEventListener('click', event => {
  const password = document.querySelector('#login-form input[name=password]');
  password.type = password.type === 'password' ? 'text' : 'password';
  event.currentTarget.textContent = password.type === 'password' ? 'Mostrar' : 'Ocultar';
});

let activeInviteToken = '';

async function showInvitation(token) {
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

document.querySelector('#open-register').addEventListener('click',()=>{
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

document.querySelector('#login-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type=submit]');
  const errorBox = document.querySelector('#login-error');
  button.disabled = true;
  button.textContent = 'A verificar…';
  errorBox.hidden = true;
  try {
    const loginBody = Object.fromEntries(new FormData(form));
    loginBody.company_slug = entryProfile()?.slug || '';
    const result = await api('/api/auth/login', { method: 'POST', body: loginBody });
    csrfToken = result.csrfToken;
    state.user = result.user;
    await applyEntryProfile();
    startupRetryDelay=5_000;
    showApp(state.user);
    await navigate(rememberedWorkspaceView());
    // O tour continua disponível no cabeçalho, sem interromper o primeiro cadastro.
  } catch (error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
    button.innerHTML = `Entrar com segurança ${icon('arrow')}`;
  }
});

document.querySelectorAll('[data-profile-admin]').forEach(button=>button.addEventListener('click',async event=>{event.stopPropagation();document.querySelector('#profile-popover').hidden=true;await navigate('administration');}));
document.querySelector('#profile-menu-button').addEventListener('click', event => {
  event.stopPropagation();
  if (window.innerWidth > 820 && !state.sidebarExpanded) {
    setSidebarExpanded(true);
  }
  const popover = document.querySelector('#profile-popover');
  popover.hidden = !popover.hidden;
  event.currentTarget.setAttribute('aria-expanded', String(!popover.hidden));
});
document.querySelector('#text-size-button').addEventListener('click', event => {
  event.stopPropagation();
  document.querySelector('#profile-popover').hidden = true;
  document.querySelector('#profile-menu-button').setAttribute('aria-expanded','false');
  openTextSizeSettings();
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
  if(startupRestricted||document.querySelector('#app-boot').hidden||navigator.onLine===false||document.visibilityState==='hidden')return;
  clearTimeout(startupRetryTimer);startupRetryTimer=null;void bootstrap();
}
addEventListener('online',resumeStartup);
document.addEventListener('visibilitychange',resumeStartup);
async function runBootstrap() {
  const formRequest=location.pathname&&location.pathname!=='/'?fetch('/api/public/forms/resolve?path='+encodeURIComponent(location.pathname),{signal:AbortSignal.timeout(12000)}).catch(()=>null):null;
  const invitationToken = new URLSearchParams(location.search).get('invite');
  const boot=document.querySelector('#app-boot');const retry=document.querySelector('#retry-bootstrap');const bootMessage=document.querySelector('#app-boot-message');
  // Resolve the public route and verify the session together. A public form
  // still takes precedence; its unused session result cannot reject unhandled.
  const sessionRequest=invitationToken?null:recoverSession(timeoutMs=>api('/api/auth/me',{timeoutMs,headers:{'X-Atenva-Company':''}}),{onRetry:()=>{bootMessage.textContent='Reconectando automaticamente…';retry.hidden=false;}}).then(session=>({session}),error=>({error}));
  if(formRequest){const response=await formRequest;if(response?.ok){const link=await response.json();const {showPublicForm}=await import('./assets/forms.js');await showPublicForm(link.id);return;}}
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
    const integrationParams=new URLSearchParams(location.search);if(['google','meta','google-ads','instagram'].includes(integrationParams.get('integration'))){const providerKey=integrationParams.get('integration');const provider=providerKey==='instagram'?'Instagram':providerKey==='google'?'Google Agenda':providerKey==='google-ads'?'Google Ads':'Meta';const ok=['connected','authorized'].includes(integrationParams.get('status'));const synced=integrationParams.get('synced')==='1';const items=Number(integrationParams.get('items')||0);if(ok){await navigate('meta');if(providerKey==='instagram'){const card=document.querySelector('.instagram-integration-card');if(card){for(const parent of [card.closest('.integration-provider-disclosure'),card])if(parent)parent.open=true;card.scrollIntoView({block:'center'});}}}toast(ok?`${provider} conectado`:`Falha ao conectar ${provider}`,ok?(providerKey==='instagram'?'Autorização recebida. Escolha a conta do Instagram para concluir a conexão.':synced?`Conexão concluída e dados atualizados automaticamente${items?` (${items} item${items===1?'':'s'})`:''}.`:`A conta foi conectada. ${integrationParams.get('message')||'A sincronização automática será repetida.'}`):integrationParams.get('message')||'Tente novamente pela área de Integrações.',ok?'success':'error');history.replaceState({},'',location.pathname+location.hash);}
  } catch (error) {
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
async function refreshLevelPermissions(){if(!state.user||document.hidden||permissionRefreshPending)return;permissionRefreshPending=true;const scope=scopedPreference('permissions');try{const result=await api('/api/user/permissions',{fresh:true,suppressSessionExpiry:true});if(scope===scopedPreference('permissions')){state.user.permissions=result.permissions;applyPermissionControls(document,state.user);}}catch{}finally{permissionRefreshPending=false;}}
window.addEventListener('focus',()=>void refreshLevelPermissions());setInterval(()=>void refreshLevelPermissions(),30000);
let permissionPaintQueued=false;new MutationObserver(()=>{if(permissionPaintQueued||!state.user)return;permissionPaintQueued=true;queueMicrotask(()=>{permissionPaintQueued=false;applyPermissionControls(document,state.user);const gear=document.querySelector('#manage-task-types');if(gear)gear.hidden=!['create','edit','delete','reorder'].some(action=>canUse(state.user,`task_types.${action}`));});}).observe(document.querySelector('#app-shell'),{subtree:true,childList:true});

async function openManualConversation(){if(!canUse(state.user,'conversations.create'))return;const dialog=document.createElement('dialog');dialog.className='task-types-dialog';dialog.innerHTML=`<header><h2>Nova conversa</h2><button type="button" data-close aria-label="Fechar">×</button></header><p>Informe o WhatsApp com DDI e DDD. Nenhuma mensagem será enviada ao criar a conversa.</p><form><label>Nome<input name="name" required minlength="2" maxlength="120" autocomplete="name"></label><label>WhatsApp<input name="phone" type="tel" required placeholder="55 11 99999-9999" autocomplete="tel"></label><p role="alert" data-error></p><button type="submit" class="primary-button">Criar conversa</button></form>`;document.body.append(dialog);dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.showModal();const scope=scopedPreference('conversation-create'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};dialog.querySelector('form').onsubmit=async event=>{event.preventDefault();const button=event.target.querySelector('[type=submit]');button.disabled=true;try{const created=await api('/api/conversations',{method:'POST',headers,body:Object.fromEntries(new FormData(event.target))});dialog.close();if(scope===scopedPreference('conversation-create')){state.inboxQuery='';state.inboxFolder='inbox';state.inboxFilter='all';await renderInbox(created.id);}}catch(error){dialog.querySelector('[data-error]').textContent=error.message;button.disabled=false;}};}

async function manageLeadSources(){const scope=scopedPreference('lead-sources'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};const {openCompanyCatalog}=await import('./assets/company-catalog-editor.js');await openCompanyCatalog({title:'Origens',singular:'canal',description:'Configure os canais disponíveis nos negócios desta empresa.',defaultIcon:'flag',defaultColor:'#598176',permissions:Object.fromEntries(['create','edit','delete','reorder'].map(action=>[action,canUse(state.user,`lead_sources.${action}`)])),isCurrent:()=>scope===scopedPreference('lead-sources'),onChange:()=>window.dispatchEvent(new Event('lead-sources-updated')),load:()=>api('/api/lead-sources',{fresh:true,headers}),mutate:(action,body)=>api(action==='order'?'/api/lead-sources/order':action==='create'?'/api/lead-sources':`/api/lead-sources/${body.id}`,{method:{order:'PUT',create:'POST',edit:'PATCH',delete:'DELETE'}[action],body,headers,timeoutMs:90_000})});}
async function manageLeadTracking(){try{const scope=scopedPreference('lead-tracking'),headers={...companyRequestHeaders(),'X-CSRF-Token':csrfToken};const {openLeadTracking}=await import('./assets/lead-tracking-ui.js');await openLeadTracking({api:(path,options={})=>{if(scope!==scopedPreference('lead-tracking'))throw Error('A empresa ativa mudou. Reabra o rastreamento nos Relatórios.');return api(path,{...options,headers:{...headers,...options.headers}});},isCurrent:()=>scope===scopedPreference('lead-tracking')});}catch(error){toast('Não foi possível abrir o rastreamento',error.message,'error');}}
