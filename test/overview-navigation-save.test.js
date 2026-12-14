import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createViewLoads} from '../public/assets/workspace-performance.js';
import {createReportSync} from '../public/assets/report-sync.js';
import {isPlatformOperator,hasActiveCompany,canOpenAccountSettings} from '../public/assets/account-access-policy.js';

const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const begin=app.indexOf('async function navigate('),end=app.indexOf('\nfunction bindViewLinks()',begin);
assert.ok(begin>=0&&end>begin,'The real navigate function must be available to this regression harness.');
const navigateSource=app.slice(begin,end);
function deferred(){let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};}
function subject({dirty=true,viewLoads={run:(_key,load)=>load()}}={}){
 let scope='company-a:user-a';const flushes=[],rendered=[],headings=[],loads=[],historyChanges=[],cleanups=[],reportSchedules=[],channelInvalidations=[],passwordResets=[];
 const controller={isDirty:()=>dirty,flush:()=>{const pending=deferred();flushes.push(pending);return pending.promise;}};
 const state={view:'overview',user:{id:3,companyId:1,companySlug:'company-a',role:'admin',companyRole:'owner',isMaster:false,isGeneralAdmin:false,isPlatformAdmin:false,isPlatformOwner:false,permissions:{'account.view':true}},activeDealId:null};
 const classList=()=>{const values=new Set();return {toggle(name,on){if(on)values.add(name);else values.delete(name);},add:name=>values.add(name),remove:name=>values.delete(name),contains:name=>values.has(name)};},viewNames=['overview','pipeline','contacts','tasks','qualification'],nodes=Object.fromEntries(viewNames.map(view=>[view,{children:[],classList:classList(),querySelector:()=>null}]));
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state,passwordVisibility:{reset:()=>passwordResets.push(state.view)},companySwitchInProgress:false,agentChannelConfirmation:{invalidate:()=>channelInvalidations.push(state.view)},knowledgeFormContext:{old:true},knowledgeRenderVersion:0,isPlatformOperator,hasActiveCompany,canOpenAccountSettings,reportsSync:createReportSync({isVisible:()=>false,refresh:async()=>{}}),overviewLayoutController:controller,dealWorkspaceController:null,formsWorkspace:null,padockWorkspace:null,CONTENT_APPROVAL_COMPANY_SLUG:'approval-company',
  scopedPreference:key=>scope+':'+key,renderers:Object.fromEntries(viewNames.map(view=>[view,async()=>{rendered.push({view,scope});}])),
  workspaceRoutes:{overview:'visao-geral',pipeline:'funis',contacts:'contatos',tasks:'tarefas',qualification:'relatorios'},dealIdFromHash:()=>null,dealHash:id=>'#negocio/'+id,
  location:{pathname:'/crm',search:'?workspace=fixture',hash:'#visao-geral'},history:{replaceState:(_state,_title,url)=>historyChanges.push({kind:'replace',url}),pushState:(_state,_title,url)=>historyChanges.push({kind:'push',url})},localStorage:{setItem(){}},
  document:{querySelector:selector=>selector.startsWith('#view-')?nodes[selector.slice(6)]||null:null,querySelectorAll:selector=>selector==='.view'?Object.values(nodes):selector==='.nav-item'?viewNames.map(view=>({dataset:{view},classList:classList()})):[]},
  recentViews:new Map(),viewLoads,requestAnimationFrame:callback=>callback(),cancelWorkspaceCodeWarmup:()=>cleanups.push('warmup'),closeInboxMessageHover:()=>cleanups.push('message-hover'),scheduleWorkspaceCodeWarmup(){},stopInboxLive(){},scheduleInboxLive(){},stopPipelineLive(){},schedulePipelineLive(){},pipelinePolling:{activity(){}},setPageHeading:view=>headings.push(view),closeMobileSidebar(){},setLoading:selector=>loads.push(selector),bindViewLinks(){},animateChannelMetrics(){},toast(){},icon:()=>'',escapeHtml:String,closeInboxTagPopover(){},
  conversationPreviewCleanup:null,messageActionsCleanup:null,chatToolsCleanup:null,chatMediaCleanup:null,voiceRecorderCleanup:null,voicePlayersCleanup:null
 };
 const schedule=context.reportsSync.schedule;context.reportsSync.schedule=wait=>{reportSchedules.push(wait);return schedule(wait);};
 runInNewContext('let navigationToken=0,navigationIntent=0;\n'+app.split('\n').find(line=>line.startsWith('function invalidateAgentChannelVisit('))+'\n'+navigateSource+'\nthis.go=navigate;',context);
 return {state,nodes,controller,flushes,rendered,headings,loads,historyChanges,cleanups,reportSchedules,channelInvalidations,passwordResets,context,go:context.go,reuse:view=>{nodes[view].children=[{}];context.recentViews.set(view,Date.now());},setRenderer:(view,render)=>context.renderers[view]=render,setScope:value=>scope=value,setController:value=>context.overviewLayoutController=value};
}

test('leaving Overview waits for its pending layout save before switching the active view or painting its destination',async()=>{
 const page=subject(),pending=page.go('pipeline');assert.equal(page.flushes.length,1);assert.equal(page.state.view,'overview');assert.deepEqual(page.rendered,[]);assert.deepEqual(page.headings,[]);assert.deepEqual(page.cleanups,[]);assert.deepEqual(page.passwordResets,[],'Pending navigation must not reset the current Overview');
 page.flushes[0].resolve(true);await pending;
 assert.equal(page.state.view,'pipeline');assert.deepEqual(page.rendered,[{view:'pipeline',scope:'company-a:user-a'}]);assert.deepEqual(page.headings,['pipeline']);assert.deepEqual(page.loads,['#view-pipeline']);assert.deepEqual(page.cleanups,['warmup','message-hover'],'Inbox cleanup starts only after the layout save succeeds');assert.deepEqual(page.passwordResets,['overview'],'Accepted navigation resets password visibility once before switching views');
});

test('a failed layout flush keeps Overview visible and restores its history route without painting the requested destination',async()=>{
 const page=subject(),pending=page.go('contacts',undefined,{fromHistory:true});page.flushes[0].resolve(false);await pending;
 assert.equal(page.state.view,'overview');assert.deepEqual(page.rendered,[]);assert.deepEqual(page.headings,[]);assert.deepEqual(page.loads,[]);assert.deepEqual(page.cleanups,[]);assert.deepEqual(page.passwordResets,[],'A cancelled navigation preserves the active view and its controls');
 assert.deepEqual(page.historyChanges,[{kind:'replace',url:'/crm?workspace=fixture#visao-geral'}]);
});

test('a company or layout-controller change invalidates navigation waiting for a previous Overview save',async()=>{
 for(const invalidate of [page=>page.setScope('company-b:user-a'),page=>page.setController({isDirty:()=>false,flush:()=>Promise.resolve(true)})]){
  const page=subject(),pending=page.go('qualification');invalidate(page);page.flushes[0].resolve(true);await pending;
  assert.equal(page.state.view,'overview');assert.deepEqual(page.rendered,[]);assert.deepEqual(page.headings,[]);assert.deepEqual(page.cleanups,[]);assert.deepEqual(page.historyChanges,[]);assert.deepEqual(page.passwordResets,[],'An obsolete navigation cannot reset controls in a different active scope');
 }
});

test('two quick destination clicks during a flush obey the latest navigation intent in either completion order',async()=>{
 for(const latestFinishesFirst of [false,true]){
  const page=subject(),first=page.go('pipeline'),latest=page.go('contacts');assert.equal(page.flushes.length,2);assert.equal(page.state.view,'overview');
  if(latestFinishesFirst){page.flushes[1].resolve(true);await latest;page.flushes[0].resolve(true);await first;}
  else{page.flushes[0].resolve(true);await first;assert.equal(page.state.view,'overview');assert.deepEqual(page.rendered,[]);page.flushes[1].resolve(true);await latest;}
  assert.equal(page.state.view,'contacts');assert.deepEqual(page.rendered,[{view:'contacts',scope:'company-a:user-a'}]);assert.deepEqual(page.headings,['contacts']);assert.deepEqual(page.loads,['#view-contacts']);assert.deepEqual(page.cleanups,['warmup','message-hover'],'Only the winning navigation runs cleanup');assert.deepEqual(page.passwordResets,['overview'],'Only the winning navigation resets password visibility');
 }
});

test('a clean Overview takes the normal navigation path without calling or awaiting flush',async()=>{
 const page=subject({dirty:false}),pending=page.go('tasks');assert.equal(page.flushes.length,0);assert.equal(page.state.view,'tasks');assert.deepEqual(page.rendered,[{view:'tasks',scope:'company-a:user-a'}]);await pending;
 assert.deepEqual(page.headings,['tasks']);assert.deepEqual(page.loads,[]);assert.deepEqual(page.cleanups,['warmup','message-hover']);
});

test('reopening a loading workspace starts a render for the new visit and shares rapid duplicate clicks',async()=>{
 const page=subject({dirty:false,viewLoads:createViewLoads()}),renders=[];
 page.setRenderer('contacts',()=>{const gate=deferred();renders.push(gate);return gate.promise;});
 const abandoned=page.go('contacts');await Promise.resolve();
 await page.go('overview');
 const current=page.go('contacts'),duplicate=page.go('contacts');await Promise.resolve();
 assert.equal(renders.length,2);
 assert.equal(page.state.view,'contacts');
 renders[1].resolve();await Promise.all([current,duplicate]);
 renders[0].resolve();await abandoned;
 assert.deepEqual(page.headings,['contacts','overview','contacts']);
});

test('a reused Overview appears immediately and schedules a fresh background validation for the new visit',async()=>{
 const page=subject({dirty:false});page.state.view='contacts';page.reuse('overview');await page.go('overview');
 assert.equal(page.state.view,'overview');assert.deepEqual(page.rendered,[],'reuse must keep the existing fast paint');assert.deepEqual(page.loads,[]);
 assert.deepEqual(page.reportSchedules,[0],'the cached paint must immediately revalidate current server facts');assert.equal(page.flushes.length,0);
});

test('reopening committed menus clears an abandoned background loading indicator without blocking reuse',async()=>{
 for(const view of ['overview','pipeline','contacts']){
  const page=subject({dirty:false});page.state.view='tasks';page.reuse(view);page.nodes[view].classList.add('is-loading');
  await page.go(view);
  assert.equal(page.nodes[view].classList.contains('is-loading'),false,view);
  assert.equal(page.state.view,view);assert.deepEqual(page.rendered,[]);assert.deepEqual(page.loads,[]);
 }
});

test('real navigation invalidates protected visits and old knowledge forms before painting a destination',async()=>{
 const page=subject({dirty:false});page.setRenderer('contacts',()=>{assert.deepEqual(page.channelInvalidations,['overview']);assert.equal(page.context.knowledgeFormContext,null);assert.equal(page.context.knowledgeRenderVersion,1);});await page.go('contacts');
 assert.deepEqual(page.channelInvalidations,['overview']);
});


test('unsupported destinations and a blocked company switch cannot reset password visibility',async()=>{
 const page=subject({dirty:false});await page.go('not-a-real-menu');assert.deepEqual(page.passwordResets,[]);assert.equal(page.state.view,'overview');page.context.companySwitchInProgress=true;await page.go('contacts');assert.deepEqual(page.passwordResets,[]);assert.equal(page.state.view,'overview');page.context.companySwitchInProgress=false;await page.go('contacts');assert.deepEqual(page.passwordResets,['overview']);assert.equal(page.state.view,'contacts');
});
