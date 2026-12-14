import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createReportSync} from '../public/assets/report-sync.js';
import {overviewMetricSelection,overviewMetrics} from '../public/assets/overview-layout-model.js';
import {overviewPresentationModels} from '../public/assets/dashboard-presentations.js';
import {overviewReportPeriods,reportPresetRange,selectedReportPeriod} from '../public/assets/report-periods.js';
import {isPlatformOperator,hasActiveCompany,canOpenAccountSettings} from '../public/assets/account-access-policy.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const sourceLine=prefix=>source.split('\n').find(line=>line.startsWith(prefix));
const renderer=source.slice(source.indexOf('async function renderOverview('),source.indexOf('\nfunction updateDashboardRange()'));
const deferred=()=>Promise.withResolvers();
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const dashboard=(sales=10000)=>({range:{start:'2026-11-01',end:'2026-11-30'},preferences:{cards:['new_contacts','sales_value_cents'],layout:{}},metrics:{sales_value_cents:sales,new_contacts:2,open_conversations:1,unanswered_conversations:1,response_minutes:2,handoffs:1,unread_conversations:1},trend:[],conversations:[],tasks:[],recentActivities:[]});

function fixture({load=async()=>dashboard()}={}){
 const reads=[],layouts=[],toasts=[],storage=new Map(),timers=new Map(),fields=new Map();let serial=0,editable=true;
 const host={writes:0,markup:'',scrollTop:123,contains:()=>false,classList:{remove(){}},set innerHTML(value){this.writes++;this.markup=String(value);},get innerHTML(){return this.markup;},querySelector:()=>null};
 const field=selector=>{if(!fields.has(selector))fields.set(selector,{textContent:'',addEventListener(){},focus(){},value:''});return fields.get(selector);};
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,isPlatformOperator,hasActiveCompany,canOpenAccountSettings,overviewRenderVersion:0,overviewPaintVersion:0,overviewLayoutController:null,overviewSnapshot:'',overviewSnapshotContext:null,overviewRefreshError:'',recentViews:new Map(),csrfToken:'session-one',navigationToken:1,
  state:{view:'overview',user:{id:3,name:'Ana',companyId:1,companySlug:'company1',role:'admin',companyRole:'owner',permissions:{}},dashboardRange:{start:'2026-11-01',end:'2026-11-30'},dashboardPeriod:'custom',trafficChart:'bars'},
  api:async(path,options)=>{reads.push({path,options});return load(path,options);},
  localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value))},
  canRefreshOverview:()=>editable,overviewMetricSelection,overviewMetrics,overviewPresentationModels,overviewReportPeriods,reportPresetRange,selectedReportPeriod,URLSearchParams,
  document:{activeElement:null,querySelector:selector=>selector==='#view-overview'?host:field(selector),querySelectorAll:()=>[],getElementById:()=>null},
  setLoading(){},icon:()=>'',money:value=>'R$ '+value,responseDuration:String,escapeHtml:String,metricCard:(key,_symbol,label,value)=>`<article data-metric="${key}">${label}: ${value}</article>`,trafficPie:()=>'',overviewOperationsMarkup:()=>'',overviewChartMarkup:()=>'',bindViewLinks(){},bindPieTooltips(){},updateDashboardRange(){},openDashboardPreferences(){},toast:(...args)=>toasts.push(args),
  bindOverviewLayout:options=>{const layout={options,disposed:false,dirty:false,editing:false,flushes:0,isDirty(){return this.dirty;},isEditing(){return this.editing;},async flush(){this.flushes++;return true;},dispose(){this.disposed=true;}};layouts.push(layout);return layout;}
 };
 context.scopedPreference=runInNewContext('('+sourceLine('function scopedPreference(')+')',context);
 context.companyRequestHeaders=runInNewContext('('+source.slice(source.indexOf('function companyRequestHeaders()'),source.indexOf('\nasync function refreshSession()'))+')',context);
 context.lazyWorkspaceContext=runInNewContext('('+sourceLine('function lazyWorkspaceContext(')+')',context);
 context.overviewQuery=runInNewContext('('+source.slice(source.indexOf('function overviewQuery()'),source.indexOf('\nasync function renderOverview('))+')',context);
 const render=runInNewContext('('+renderer+')',context);
 Object.assign(context,{renderOverview:render,renderQualification:()=>assert.fail('Overview polling must use its own metrics'),navigator:{onLine:true},createReportSync:options=>createReportSync({...options,setTimer:(callback,delay)=>{const id=++serial;timers.set(id,{callback,delay});return id;},clearTimer:id=>timers.delete(id)})});
 runInNewContext(sourceLine('const reportsSync=').replace('const reportsSync=','this.reportsSync='),context);
 return {context,render,reads,layouts,toasts,host,timers,fields,set editable(value){editable=value;},async runTimer(){const first=timers.entries().next().value;assert.ok(first,'expected an automatic overview refresh');timers.delete(first[0]);await first[1].callback();await tick();}};
}

test('Overview fetches current facts on entry and follows server-side changes while visible',async()=>{
 let sales=10000;const f=fixture({load:async()=>dashboard(sales)});await f.render();
 assert.equal(f.reads[0].options?.fresh,true,'entry must bypass the five-second navigation cache');
 assert.equal(f.timers.size,1,'server-side changes must be discovered without navigation or an in-tab mutation');
 sales=25000;await f.runTimer();assert.equal(f.context.state.dashboard.metrics.sales_value_cents,25000);assert.match(f.host.innerHTML,/R\$ 25000/);
 assert.equal(f.reads[1].options.fresh,true);assert.equal(f.timers.size,1);
});

test('unchanged Overview polls keep the same layout, chart handlers and scroll position',async()=>{
 const f=fixture();await f.render();const layout=f.layouts[0],markup=f.host.innerHTML;await f.render({background:true});
 assert.equal(f.layouts.length,1);assert.equal(layout.disposed,false);assert.equal(layout.options.isCurrent(),true);
 assert.equal(f.host.writes,1);assert.equal(f.host.innerHTML,markup);assert.equal(f.host.scrollTop,123);
});

test('late Overview responses cannot paint after session, user, tenant, permissions or navigation changes',async()=>{
 for(const invalidate of [f=>{f.context.csrfToken='session-two';},f=>{f.context.state.user.id=4;},f=>{f.context.state.user.companyId=2;},f=>{f.context.state.user.permissions={'revenue.view':false};},f=>{f.context.navigationToken++;},f=>{f.context.state.view='tasks';}]){
  const response=deferred(),f=fixture({load:()=>response.promise}),pending=f.render();await tick();invalidate(f);response.resolve(dashboard(999999));
  await pending;assert.equal(f.host.writes,0);assert.equal(f.layouts.length,0);assert.equal(f.context.state.dashboard,undefined);
 }
});

test('background failure preserves Overview and authorization removal clears private data',async()=>{
 let outcome=dashboard();const f=fixture({load:async()=>{if(outcome instanceof Error)throw outcome;return outcome;}});await f.render();const layout=f.layouts[0],markup=f.host.innerHTML;
 outcome=Object.assign(Error('Temporariamente indisponível'),{status:503,retryAfterMs:45000});await f.render({background:true});
 assert.equal(f.host.innerHTML,markup);assert.equal(layout.disposed,false);assert.equal([...f.timers.values()][0].delay,45000);
 outcome=Object.assign(Error('Acesso revogado'),{status:403});await f.render({background:true});assert.match(f.host.innerHTML,/Acesso revogado/);assert.doesNotMatch(f.host.innerHTML,/R\$ 10000/);assert.equal(layout.disposed,true);assert.equal(f.context.state.dashboard,null);assert.equal(f.timers.size,0);
});

test('a background Overview read cannot replace facts after a confirmed mutation',async()=>{
 const late=deferred();let calls=0;const f=fixture({load:()=>++calls===1?Promise.resolve(dashboard()):calls===2?late.promise:Promise.resolve(dashboard(25000))});await f.render();const pending=f.render({background:true});await tick();
 f.context.reportsSync.changed();late.resolve(dashboard(10000));await pending;assert.equal(f.host.writes,1);
 await f.runTimer();assert.equal(f.context.state.dashboard.metrics.sales_value_cents,25000);assert.equal(f.context.reportsSync.isFresh(),true);
});

test('the live Overview poll pauses offline, while hidden or editing, then resumes without losing server updates',async()=>{
 let sales=10000;const f=fixture({load:async()=>dashboard(sales)});await f.render();assert.equal([...f.timers.values()][0].delay,5000);
 f.editable=false;sales=25000;await f.runTimer();assert.equal(f.reads.length,1);assert.equal([...f.timers.values()][0].delay,500);
 f.editable=true;await f.runTimer();assert.equal(f.context.state.dashboard.metrics.sales_value_cents,25000);
 for(const [object,key]of [[f.context.document,'hidden'],[f.context.navigator,'onLine']]){
  object[key]=key==='hidden';await f.runTimer();assert.equal(f.timers.size,0);const reads=f.reads.length;
  object[key]=key!=='hidden';f.context.reportsSync.schedule(0);assert.equal([...f.timers.values()][0].delay,0);await f.runTimer();assert.equal(f.reads.length,reads+1);
 }
});

test('foreground Overview refresh skips a clean layout flush and still waits for dirty personalization',async()=>{
 const f=fixture();await f.render();const clean=f.layouts[0];await f.render();assert.equal(clean.flushes,0);
 const dirty=f.layouts[1];dirty.dirty=true;await f.render();assert.equal(dirty.flushes,1);assert.equal(f.reads[2].options.dedupe,false);assert.equal(f.reads[2].options.fresh,true);
});
