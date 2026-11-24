import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {normalizeReportFilter} from '../public/assets/report-periods.js';
import {insightFunnelOrientation} from '../public/assets/insights-layout-model.js';
import {reportFunnelMarkup} from '../public/assets/report-funnel.js';
import {funnelStageShape,funnelBarPercent} from '../public/assets/funnel-shape.js';
import {insightPresentationModels} from '../public/assets/dashboard-presentations.js';
import {workspaceWarmReads} from '../public/assets/workspace-performance.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const sourceLine=prefix=>source.split('\n').find(line=>line.startsWith(prefix));
const companyHeaders=source.slice(source.indexOf('function companyRequestHeaders()'),source.indexOf('\nasync function refreshSession()'));
// Only import resolution is injected; the complete render executor is unchanged.
const executor=source.slice(source.indexOf('async function renderQualification()'),source.indexOf('\nasync function renderPipelineAutomations()')).replaceAll('import(','loadModule(');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
const report=()=>({range:{start:'2026-11-01',end:'2026-11-20'},overview:{stage_basis:'current_business_stage',stages:[{label:'Entrada',value:3,color:'#326B46'}],totals:{lead:3,mql:1,sql:1,customer:1},loss_reasons:[],recovery:[],win_rate:{won:1,total:3,percentage:100/3}}});

function fixture({configMode='slow',loadReport=async()=>report(),revenue=false}={}){
 const reads=[],layouts=[],filters=[],reports=[],revenueBindings=[],morphs=[],storage=new Map(),stage={style:{setProperty(){}}};
 const controls=['vertical','horizontal'].map(funnelOrientation=>({dataset:{funnelOrientation},events:[],classList:{toggle(){}},setAttribute(){},addEventListener(_event,fn){this.events.push(fn);}}));
 const host={markup:'',set innerHTML(value){this.markup=String(value);controls.forEach(control=>control.events=[]);},get innerHTML(){return this.markup;},insertAdjacentHTML(_position,value){this.markup+=value;},querySelector(){return null;},querySelectorAll(){return [];}};
 const context={qualificationRequestVersion:0,qualificationLayoutController:null,qualificationRevenueController:null,csrfToken:'session-one',navigationToken:1,state:{view:'qualification',user:{id:3,companyId:1,companySlug:'company1',role:'admin',companyRole:'owner',permissions:{}},qualification:null},
  localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,String(value))},entryProfile:()=>null,setLoading(){},
  normalizeReportFilter,insightFunnelOrientation,reportFunnelMarkup,funnelStageShape,funnelBarPercent,insightPresentationModels,URLSearchParams,
  icon:()=>'<svg></svg>',escapeHtml:String,money:String,lossReasonReport:()=>'<p>Motivos de perda</p>',canManageLossReasons:()=>false,canUse:(_user,key)=>revenue&&key.startsWith('revenue.'),decorateInsights(){},bindLossReasonControls(){},morphFunnel:(...args)=>morphs.push(args),openDealDetail(){},toast(){},
  document:{querySelector:selector=>selector.includes('.dynamic-funnel')?stage:host,querySelectorAll:selector=>selector.includes('.dynamic-funnel article')?[stage]:selector==='[data-funnel-orientation]'?controls:[]},
  api:async(path,options)=>{reads.push({path,options});if(path==='/api/qualification/config'){if(configMode==='failure')throw new Error('Qualification unavailable');return new Promise(()=>{});}return loadReport(path);},
  loadModule:async path=>path.includes('insights-dashboard')?{insightsReports:data=>{reports.push(data);return '<div>Blocos do relatório</div>';},bindInsightsReportFilters:options=>filters.push(options)}:path.includes('insights-layout')?{bindInsightsLayout:options=>{const controller={options,destroyed:false,shown:0,destroy(){this.destroyed=true;},showFunnel(){this.shown++;}};layouts.push(controller);return controller;}}:{revenueInsightCards:()=>'<div>Receita autorizada</div>',bindRevenueInsightBlocks:options=>{revenueBindings.push(options);return {onVisibilityChange(){},destroy(){}};}}};
 context.scopedPreference=runInNewContext('('+sourceLine('function scopedPreference(')+')',context);
 context.companyRequestHeaders=runInNewContext('('+companyHeaders+')',context);
 context.lazyWorkspaceContext=runInNewContext('('+sourceLine('function lazyWorkspaceContext(')+')',context);
 const render=runInNewContext('('+executor+')',context);
 return {context,render,reads,layouts,filters,reports,revenueBindings,morphs,storage,controls,host,stage};
}

test('the real reports renderer completes even when qualification configuration would hang or fail',{timeout:2000},async()=>{
 for(const configMode of ['slow','failure']){
  const f=fixture({configMode});await f.render();
  assert.equal(f.reads.length,1);assert.ok(f.reads[0].path.startsWith('/api/insights/dashboard?'));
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
 const f=fixture({revenue:true});await f.render();f.controls[0].events[0]();
 assert.equal(f.storage.get('atenva:reports-funnel-orientation:1:3'),'vertical');assert.equal(f.layouts[0].shown,1);assert.equal(f.morphs[0][0],f.stage);assert.equal(f.morphs[0][1],'vertical');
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

test('only report warming drops the unused config; legacy pipeline automation still reads it',()=>{
 assert.deepEqual(workspaceWarmReads.qualification,[]);
 const legacy=source.slice(source.indexOf('async function renderLegacyPipelineAutomations('),source.indexOf('\nasync function ',source.indexOf('async function renderLegacyPipelineAutomations(')+1));
 assert.match(legacy,/api\('\/api\/qualification\/config'\)/);
});
