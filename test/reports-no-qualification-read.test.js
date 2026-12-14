import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {normalizeReportFilter} from '../public/assets/report-periods.js';
import {insightFunnelOrientation} from '../public/assets/insights-layout-model.js';
import {reportFunnelMarkup} from '../public/assets/report-funnel.js';
import {funnelStageShape,funnelBarPercent} from '../public/assets/funnel-shape.js';
import {insightPresentationModels} from '../public/assets/dashboard-presentations.js';
import {supplementalInsightModels} from '../public/assets/insights-dashboard.js';
import {workspaceWarmReads,mutationAffectedViews} from '../public/assets/workspace-performance.js';
import {createReportSync,createReportChangeChannel} from '../public/assets/report-sync.js';
import {isPlatformOperator,hasActiveCompany,canOpenAccountSettings} from '../public/assets/account-access-policy.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const sourceLine=prefix=>source.split('\n').find(line=>line.startsWith(prefix));
const companyHeaders=source.slice(source.indexOf('function companyRequestHeaders()'),source.indexOf('\nasync function refreshSession()'));
// Only import resolution is injected; the complete render executor is unchanged.
const executor=source.slice(source.indexOf('async function renderQualification('),source.indexOf('\nasync function renderPipelineAutomations()')).replaceAll('import(','loadModule(');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});return {promise,resolve,reject};};
const report=()=>({range:{start:'2026-11-01',end:'2026-11-20'},overview:{stage_basis:'current_business_stage',stages:[{label:'Entrada',value:3,color:'#326B46'}],totals:{lead:3,mql:1,sql:1,customer:1},loss_reasons:[],recovery:[],win_rate:{won:1,total:3,percentage:100/3}}});

function fixture({configMode='slow',loadReport=async()=>report(),revenue=false,pollInterval=0,live=false}={}){
 const reads=[],layouts=[],filters=[],reports=[],revenueBindings=[],revenueControllers=[],morphs=[],toasts=[],storage=new Map(),stage={style:{setProperty(){}}};
 const host={markup:'',writes:0,dataset:{},classList:{remove(){}},events:new Map(),addEventListener(name,handler){const list=this.events.get(name)||[];list.push(handler);this.events.set(name,list);},removeEventListener(name,handler){this.events.set(name,(this.events.get(name)||[]).filter(item=>item!==handler));},set innerHTML(value){this.writes++;this.markup=String(value);},get innerHTML(){return this.markup;},insertAdjacentHTML(_position,value){this.markup+=value;},querySelector(selector){return selector.includes('.dynamic-funnel')?stage:null;},querySelectorAll(){return [];}};
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,isPlatformOperator,hasActiveCompany,canOpenAccountSettings,qualificationRequestVersion:0,qualificationPaintVersion:0,qualificationLayoutController:null,qualificationRevenueController:null,qualificationSnapshot:'',qualificationSnapshotContext:null,qualificationRefreshError:'',qualificationFilterDraft:false,recentViews:new Map([['qualification',Date.now()]]),canRefreshQualification:()=>canRefresh,csrfToken:'session-one',navigationToken:1,state:{view:'qualification',user:{id:3,companyId:1,companySlug:'company1',role:'admin',companyRole:'owner',isMaster:false,isGeneralAdmin:false,isPlatformAdmin:false,isPlatformOwner:false,permissions:{}},qualification:null},
  localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value))},entryProfile:()=>null,setLoading(){},
  normalizeReportFilter,insightFunnelOrientation,reportFunnelMarkup,funnelStageShape,funnelBarPercent,insightPresentationModels,URLSearchParams,
  icon:()=>'<svg></svg>',escapeHtml:String,money:String,lossReasonReport:()=>'<p>Motivos de perda</p>',canManageLossReasons:()=>false,canUse:(_user,key)=>revenue&&key.startsWith('revenue.'),decorateInsights(){},bindLossReasonControls(){},morphFunnel:(...args)=>morphs.push(args),openDealDetail(){},toast:(...args)=>toasts.push(args),
  document:{querySelector:selector=>selector.includes('.dynamic-funnel')?stage:host,querySelectorAll:selector=>selector.includes('.dynamic-funnel article')?[stage]:[]},
  api:async(path,options)=>{reads.push({path,options});if(path==='/api/qualification/config'){if(configMode==='failure')throw new Error('Qualification unavailable');return new Promise(()=>{});}return loadReport(path,options);},
  loadModule:async path=>path.includes('insights-dashboard')?{supplementalInsightModels,insightsReports:data=>{reports.push(data);return '<div>Blocos do relatório</div>';},bindInsightsReportFilters:options=>filters.push(options)}:path.includes('insights-layout')?{bindInsightsLayout:options=>{const controller={options,destroyed:false,destroy(){this.destroyed=true;}};layouts.push(controller);return controller;}}:{revenueInsightCards:()=>'<div>Receita autorizada</div>',bindRevenueInsightBlocks:options=>{revenueBindings.push(options);const controller={destroyed:false,refreshes:0,refresh(){this.refreshes++;},onVisibilityChange(){},destroy(){this.destroyed=true;}};revenueControllers.push(controller);return controller;}}};
 context.scopedPreference=runInNewContext('('+sourceLine('function scopedPreference(')+')',context);
 context.companyRequestHeaders=runInNewContext('('+companyHeaders+')',context);
 context.lazyWorkspaceContext=runInNewContext('('+sourceLine('function lazyWorkspaceContext(')+')',context);
 const timers=new Map();let timerId=0,canRefresh=true;
 context.reportsSync=createReportSync({isVisible:()=>context.state.view==='qualification',canRefresh:()=>canRefresh,refresh:()=>render({background:true}),onError:()=>{},pollInterval,setTimer:(callback,delay)=>{const id=++timerId;timers.set(id,{callback,delay});return id;},clearTimer:id=>timers.delete(id)});
 const render=runInNewContext('('+executor+')',context);
 if(live){Object.assign(context,{renderQualification:render,navigator:{onLine:true},createReportSync:options=>createReportSync({...options,setTimer:(callback,delay)=>{const id=++timerId;timers.set(id,{callback,delay});return id;},clearTimer:id=>timers.delete(id)})});runInNewContext(sourceLine('const reportsSync=').replace('const reportsSync=','this.reportsSync='),context);}
 return {context,render,reads,layouts,filters,reports,revenueBindings,revenueControllers,morphs,toasts,storage,host,stage,timers,set canRefresh(value){canRefresh=value;},async runTimer(){const first=timers.entries().next().value;assert.ok(first,'expected a scheduled report refresh');timers.delete(first[0]);await first[1].callback();await tick();}};
}

function installMutationTransport(f,{fetchResponse=async()=>Response.json({id:7,stage_id:11})}={}){
 const context=f.context,snapshotClears=[];f.snapshotClears=snapshotClears;
 Object.assign(context,{mutationAffectedViews,AbortController,AbortSignal,setTimeout,clearTimeout,crypto,
  conversationReadPrefix:id=>'fixture:'+id,conversationSnapshots:{clear:()=>snapshotClears.push(true),invalidatePrefix:()=>snapshotClears.push(true)},conversationSnapshotRevision:0,
  requestPool:{clearCache(){}},conversationReads:{clear(){},invalidatePrefix(){}},viewLoads:{clear(){}},taskWindows:new Map(),taskLoads:new Map(),recentViews:new Map([['qualification',Date.now()]]),
  taskLoadVersion:0,taskRenderVersion:0,taskPaintFrame:null,pipelineLiveRevision:0,pipelineOrderVersion:'',cancelAnimationFrame(){},reportChanges:{publish(){}},fetch:fetchResponse});
 const invalidation=source.slice(source.indexOf('function invalidateViewData('),source.indexOf('\nfunction calendarCompanyKey('));
 const request=source.slice(source.indexOf('async function apiRequest('),source.indexOf('\nfunction showLogin('));
 runInNewContext(`${invalidation}\n${request}\nthis.mutate=apiRequest;`,context);
 return (path='/api/deals/7',body={stage_id:11,workflow_expected_version:'business:1'})=>context.mutate(path,{method:'PATCH',body});
}
const reportWithCount=count=>{const value=report();value.overview.stages[0].value=count;value.overview.totals.lead=count;return value;};

test('the real reports renderer completes even when qualification configuration would hang or fail',{timeout:2000},async()=>{
 for(const configMode of ['slow','failure']){
  const f=fixture({configMode});await f.render();
  assert.equal(f.reads.length,1);assert.ok(f.reads[0].path.startsWith('/api/insights/dashboard?'));assert.equal(f.reads[0].options.fresh,true);
  assert.match(f.host.innerHTML,/Relatórios/);assert.match(f.host.innerHTML,/Entrada/);assert.equal(f.context.state.insights.totals.lead,3);
  assert.equal(f.filters.length,1);assert.equal(f.layouts.length,1);assert.equal(f.layouts[0].options.models['funnel-chart'].rows[0].values[0],3);assert.equal(f.revenueBindings.length,0);
 }
});

test('filters still persist, issue the exact scoped report query and recreate the layout',async()=>{
 const f=fixture();await f.render();const first=f.layouts[0];
 f.filters[0].onApply({start:'2026-10-01',end:'2026-10-31',period:'custom',owner:'7',pipeline:'4'});await tick();
 assert.equal(f.reads.length,2);const query=new URL('http://local'+f.reads[1].path).searchParams;
 assert.equal(query.get('start'),'2026-10-01');assert.equal(query.get('end'),'2026-10-31');assert.equal(query.get('owner'),'7');assert.equal(query.get('pipeline'),'4');assert.equal(query.has('period'),false);
 assert.equal(first.destroyed,true);assert.equal(f.layouts.length,2);assert.equal(f.layouts[1].options.key,'atenva:insights-layout:1:3');
 assert.equal(JSON.parse(f.storage.get('atenva:insights-report-filters:1:3')).owner,'7');
});

test('funnel orientation and authorized revenue blocks keep their report bindings',async()=>{
 const f=fixture({revenue:true});await f.render();
 assert.equal(f.layouts[0].options.funnelOrientation,'horizontal');assert.equal(typeof f.layouts[0].options.onFunnelOrientation,'function');
 assert.doesNotMatch(f.host.innerHTML,/data-funnel-orientation|funnel-orientation-controls/);
 f.layouts[0].options.onFunnelOrientation('vertical');
 assert.equal(f.storage.get('atenva:reports-funnel-orientation:1:3'),'vertical');assert.equal(f.morphs[0][0],f.stage);assert.equal(f.morphs[0][1],'vertical');
 assert.equal(f.revenueBindings.length,1);assert.equal(f.revenueBindings[0].permissions.view,true);assert.equal(f.revenueBindings[0].isCurrent(),true);
 await f.revenueBindings[0].api('/api/revenue/analytics');assert.equal(f.reads[1].options.headers['X-Atenva-Company'],'company1');assert.equal(f.reads[1].options.headers['X-CSRF-Token'],'session-one');
 f.context.state.user.companyId=2;assert.equal(f.layouts[0].options.isCurrent(),false);assert.equal(f.revenueBindings[0].isCurrent(),false);
 assert.throws(()=>f.revenueBindings[0].api('/api/revenue/analytics'),/empresa ativa mudou/);
});

test('late report data cannot render after changing tenant, user, session, navigation or permissions',async()=>{
 for(const invalidate of [f=>{f.context.state.user.companyId=2;},f=>{f.context.state.user.id=4;},f=>{f.context.csrfToken='session-two';},f=>{f.context.navigationToken++;},f=>{f.context.state.user.permissions={'revenue.view':false};},f=>{f.context.state.user.role='agent';},f=>{f.context.state.view='tasks';}]){
  const response=deferred(),f=fixture({loadReport:()=>response.promise}),pending=f.render();await tick();invalidate(f);response.resolve(report());await pending;
  assert.equal(f.host.innerHTML,'');assert.equal(f.layouts.length,0);assert.equal(f.filters.length,0);assert.equal(f.context.state.insights,undefined);
 }
});

test('confirmed business mutations refresh the visible report once with the same saved filters and preferences',async()=>{
 let count=3;const f=fixture({loadReport:async()=>reportWithCount(count)}),ack=deferred();
 f.storage.set('atenva:insights-report-filters:1:3',JSON.stringify({start:'2026-11-01',end:'2026-11-20',period:'custom',owner:'7',pipeline:'4'}));
 f.storage.set('atenva:reports-funnel-orientation:1:3','vertical');
 f.storage.set('atenva:insights-layout:1:3','Saved personal layout');
 await f.render();assert.equal(f.context.reportsSync.isFresh(),true);
 const mutate=installMutationTransport(f,{fetchResponse:async()=>(await ack.promise).clone()}),pending=mutate();await tick();
 assert.equal(f.timers.size,0,'an unconfirmed write cannot announce new report facts');assert.equal(f.context.state.insights.totals.lead,3);
 count=8;ack.resolve(Response.json({id:7,stage_id:11}));await pending;
 assert.equal(f.snapshotClears.length,1);assert.equal(f.context.conversationSnapshotRevision,1,'the committed business write clears conversation snapshots');
 await mutate('/api/conversations/44/business-fields',{commercial_type:'prospect'});
 assert.equal(f.snapshotClears.length,2);assert.equal(f.context.conversationSnapshotRevision,2);
 assert.equal(f.context.reportsSync.isFresh(),false);assert.equal(f.context.recentViews.has('qualification'),false);assert.equal(f.timers.size,1);assert.equal(f.reads.length,1,'ACKs group before the next read');
 await f.runTimer();assert.equal(f.reads.length,2);assert.equal(f.reads[1].options.fresh,true);assert.equal(f.context.state.insights.totals.lead,8);assert.equal(f.context.reportsSync.isFresh(),true);
 const query=new URL('http://local'+f.reads[1].path).searchParams;assert.equal(query.get('owner'),'7');assert.equal(query.get('pipeline'),'4');assert.equal(query.get('start'),'2026-11-01');assert.equal(query.get('end'),'2026-11-20');
 assert.equal(f.storage.get('atenva:reports-funnel-orientation:1:3'),'vertical');assert.equal(f.storage.get('atenva:insights-layout:1:3'),'Saved personal layout');
});

test('a report read started before a confirmed write cannot replace the refreshed current facts',async()=>{
 const old=deferred();let reads=0;const f=fixture({loadReport:()=>++reads===1?old.promise:Promise.resolve(reportWithCount(8))}),initial=f.render();await tick();
 const mutate=installMutationTransport(f);await mutate();assert.equal(f.timers.size,1);await f.runTimer();
 assert.equal(f.snapshotClears.length,1);assert.equal(f.context.conversationSnapshotRevision,1);
 assert.equal(f.context.state.insights.totals.lead,8);assert.equal(f.host.writes,1);assert.equal(f.layouts.length,1);
 old.resolve(reportWithCount(3));await initial;
 assert.equal(f.context.state.insights.totals.lead,8);assert.equal(f.host.writes,1);assert.equal(f.layouts.length,1);assert.equal(f.context.reportsSync.isFresh(),true);
});

test('a rejected business mutation neither invalidates the report nor schedules invented metrics',async()=>{
 const f=fixture();await f.render();const revision=f.context.reportsSync.revision(),mutate=installMutationTransport(f,{fetchResponse:async()=>Response.json({error:'Conflict'},{status:409})});
 await assert.rejects(()=>mutate(),error=>error.status===409);assert.equal(f.context.reportsSync.revision(),revision);assert.equal(f.context.reportsSync.isFresh(),true);assert.equal(f.timers.size,0);assert.equal(f.reads.length,1);assert.equal(f.context.state.insights.totals.lead,3);
 assert.equal(f.snapshotClears.length,0,'a rejected write cannot invalidate the usable conversation snapshots');assert.equal(f.context.conversationSnapshotRevision,0);
});

test('confirmed inbox actions and messages invalidate report facts and notify other organization tabs',async()=>{
 for(const endpoint of ['list-actions','messages','attachments','audio']){
  let count=3,published=0;const f=fixture({loadReport:async()=>reportWithCount(count)});await f.render();
  const mutate=installMutationTransport(f);f.context.reportChanges.publish=()=>published++;
  count=8;await mutate(`/api/conversations/44/${endpoint}`,{action:'close'});
  assert.equal(f.context.reportsSync.isFresh(),false,`${endpoint} must invalidate the current report`);
  assert.equal(published,1,`${endpoint} must notify other tabs of the same organization`);
  assert.equal(f.context.recentViews.has('qualification'),false);
  assert.equal(f.timers.size,1);await f.runTimer();assert.equal(f.context.state.insights.totals.lead,8);
  assert.equal(f.reads[1].options.fresh,true);
 }
});

test('the real visible Reports scheduler discovers worker changes within five seconds and same-company tab changes immediately',async()=>{
 let count=3;const f=fixture({live:true,loadReport:async()=>reportWithCount(count)});await f.render();
 assert.equal([...f.timers.values()][0].delay,5000);count=8;await f.runTimer();assert.equal(f.context.state.insights.totals.lead,8);assert.equal(f.reads[1].options.fresh,true);
 installMutationTransport(f);let receiver;
 const target={BroadcastChannel:class{constructor(){receiver=this;}close(){}},addEventListener(){},removeEventListener(){}};
 const channel=createReportChangeChannel({getCompanyId:()=>f.context.state.user.companyId,target,onChange:()=>f.context.refreshOrganizationData()});
 receiver.onmessage({data:{type:'crm-changed',companyId:99}});assert.equal([...f.timers.values()][0].delay,5000,'a different organization cannot force a refresh');
 count=11;receiver.onmessage({data:{type:'crm-changed',companyId:1}});assert.equal([...f.timers.values()][0].delay,100);await f.runTimer();
 assert.equal(f.context.state.insights.totals.lead,11);assert.equal(f.context.reportsSync.isFresh(),true);channel.close();
});

test('background failure preserves rendered facts and the existing usable layout controller',async()=>{
 const response=deferred();let calls=0;const f=fixture({loadReport:()=>++calls===1?Promise.resolve(report()):response.promise});await f.render();
 const original=f.host.innerHTML,layout=f.layouts[0];const pending=f.render({background:true});await tick();
 assert.equal(f.host.innerHTML,original);assert.equal(layout.destroyed,false);assert.equal(layout.options.isCurrent(),true,'the visible controller stays usable while the replacement read is pending');
 response.reject(Error('Reports unavailable'));await pending;
 assert.equal(f.host.innerHTML,original);assert.equal(f.context.state.insights.totals.lead,3);assert.equal(layout.destroyed,false);assert.equal(layout.options.isCurrent(),true,'failure must not leave the still-visible controller permanently obsolete');assert.equal(f.layouts.length,1);assert.ok(f.toasts.some(args=>args.join(' ').includes('Reports unavailable')));
});

test('refreshes defer during editing and keep one filter-draft handler after repeated paints',async()=>{
 let reads=0;const f=fixture({loadReport:async()=>reportWithCount(++reads===1?3:8)});await f.render();const original=f.host.innerHTML;f.canRefresh=false;f.context.reportsSync.changed();await f.runTimer();
 assert.equal(f.reads.length,1);assert.equal(f.host.innerHTML,original);assert.equal(f.timers.size,1);
 f.canRefresh=true;await f.runTimer();assert.equal(f.reads.length,2);assert.equal(f.layouts.length,2);
 const handlers=kind=>(f.host.events.get(kind)||[]).length+(typeof f.host['on'+kind]==='function'?1:0);
 assert.equal(handlers('input'),1);assert.equal(handlers('change'),0,'native change must not mark a just-applied filter as a new draft');
});

test('an unchanged background report commits freshness without remounting blocks or resetting preferences',async()=>{
 const f=fixture({revenue:true,pollInterval:30000});await f.render();f.layouts[0].options.onFunnelOrientation('vertical');
 const markup=f.host.innerHTML,layout=f.layouts[0],revenue=f.revenueControllers[0],paintVersion=f.context.qualificationPaintVersion,orientationHandler=f.layouts[0].options.onFunnelOrientation;
 await f.runTimer();
 assert.equal(f.reads.length,2);assert.equal(f.reads[1].options.fresh,true);assert.equal(f.host.innerHTML,markup);assert.equal(f.host.writes,1);assert.equal(f.layouts.length,1);assert.equal(f.filters.length,1);assert.equal(f.revenueBindings.length,1);
 assert.equal(layout.destroyed,false);assert.equal(layout.options.isCurrent(),true);assert.equal(revenue.destroyed,false);assert.equal(revenue.refreshes,1,'an unchanged main report still revalidates visible revenue facts without rebinding its controller');assert.equal(f.context.qualificationPaintVersion,paintVersion);assert.equal(layout.options.onFunnelOrientation,orientationHandler);assert.equal(f.storage.get('atenva:reports-funnel-orientation:1:3'),'vertical');
 assert.equal(f.context.reportsSync.isFresh(),true);assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0].delay,30000);
});

test('a forbidden background report removes old private metrics and disposes their controllers',async()=>{
 let reads=0;const f=fixture({revenue:true,pollInterval:30000,loadReport:async()=>{if(++reads>1)throw Object.assign(Error('Acesso aos relatórios revogado'),{status:403});return report();}});await f.render();
 const layout=f.layouts[0],revenue=f.revenueControllers[0];f.context.qualificationRefreshError='Earlier transient failure';assert.match(f.context.qualificationSnapshot,/Entrada/);await f.runTimer();
 assert.match(f.host.innerHTML,/role="alert"/);assert.match(f.host.innerHTML,/Acesso aos relatórios revogado/);assert.doesNotMatch(f.host.innerHTML,/Entrada|Receita autorizada|Blocos do relatório/);
 assert.equal(f.context.state.insights,null);assert.equal(f.context.qualificationSnapshot,'');assert.equal(f.context.qualificationSnapshotContext,null);assert.equal(f.context.qualificationLayoutController,null);assert.equal(f.context.qualificationRevenueController,null);
 assert.equal(layout.destroyed,true);assert.equal(revenue.destroyed,true);assert.equal(layout.options.isCurrent(),false);assert.equal(f.revenueBindings[0].isCurrent(),false);assert.equal(f.context.recentViews.has('qualification'),false);assert.equal(f.context.reportsSync.isFresh(),false);assert.equal(f.context.qualificationRefreshError,'');assert.equal(f.timers.size,0,'authorization failures must never poll the forbidden report again');
});

test('transient refresh failures recover at a bounded cadence without repeating the same warning',async()=>{
 const failure=retryAfterMs=>Object.assign(Error('Service temporarily unavailable'),{status:503,retryAfterMs});
 const replies=[reportWithCount(3),failure(45000),failure(1000),reportWithCount(8),failure(1000)];
 const f=fixture({pollInterval:30000,loadReport:async()=>{const value=replies.shift();if(value instanceof Error)throw value;return value;}});await f.render();
 const markup=f.host.innerHTML,layout=f.layouts[0];await f.runTimer();
 assert.equal(f.toasts.length,1);assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0].delay,45000,'Retry-After may extend the normal interval');assert.equal(f.host.innerHTML,markup);assert.equal(layout.destroyed,false);assert.equal(layout.options.isCurrent(),true);
 await f.runTimer();assert.equal(f.toasts.length,1,'the same ongoing failure is announced only once');assert.equal([...f.timers.values()][0].delay,30000,'a shorter Retry-After must not create rapid retries');assert.equal(f.context.state.insights.totals.lead,3);
 await f.runTimer();assert.equal(f.context.state.insights.totals.lead,8);assert.equal(f.context.qualificationRefreshError,'');assert.equal(f.context.reportsSync.isFresh(),true);assert.equal([...f.timers.values()][0].delay,30000);
 await f.runTimer();assert.equal(f.toasts.length,2,'a new outage after recovery is announced again');assert.equal(f.context.state.insights.totals.lead,8);assert.equal(f.reads.length,5);assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0].delay,30000);
});

test('old layout and revenue callbacks reject same-identity session or permission changes',async()=>{
 for(const invalidate of [f=>{f.context.csrfToken='session-two';},f=>{f.context.navigationToken++;},f=>{f.context.state.user.permissions={'revenue.view':false};}]){
  const response=deferred();let reads=0;const f=fixture({revenue:true,loadReport:()=>++reads===1?Promise.resolve(report()):response.promise});await f.render();
  const revenue=f.revenueBindings[0],pending=revenue.api('/api/revenue/analytics');await tick();invalidate(f);response.resolve({private:'old'});
  await assert.rejects(pending,error=>error.staleRequest===true);assert.equal(revenue.isCurrent(),false);assert.equal(f.layouts[0].options.isCurrent(),false);
 }
});

test('qualification criteria stay out of report warming and Knowledge after moving to account intelligence',()=>{
 assert.deepEqual(workspaceWarmReads.qualification,[]);
 const knowledge=source.slice(source.indexOf('async function renderKnowledge('),source.indexOf('async function openClientOnboarding('));
 assert.doesNotMatch(knowledge,/qualification\/config|data-knowledge-playbook/);
 const automations=source.slice(source.indexOf('async function renderAutomations('),source.indexOf('let formsWorkspace;',source.indexOf('async function renderAutomations(')));
 assert.doesNotMatch(automations,/data-automation-tab="pipelines"/);
});
