import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import {hasActiveCompany,isPlatformOperator,canOpenAccountSettings} from '../public/assets/account-access-policy.js';
import {workspaceRoutes,restoredWorkspaceView} from '../public/assets/workspace-navigation.js';
import {companyProductTour} from '../public/assets/padock-tour.js';
import {systemTourSteps,productTourVersion} from '../public/assets/product-tour.js';

const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
function section(start,end){const begin=app.indexOf(start),finish=app.indexOf(end,begin);assert.ok(begin>=0&&finish>begin,`The actual application section ${start} must exist.`);return app.slice(begin,finish);}
const navigateSource=section('async function navigate(','\nfunction bindViewLinks()');
const rememberedSource=section('function rememberedWorkspaceView()','\nlet navigationToken');
const tourSource=section('const currentProductTour=','\nconst tourPreference=');
const searchSource=section('function globalSearchVisibleViews()','\nasync function openGlobalSearch()');
const policy={canAccessAgentKnowledge,isAgentKnowledgeView,hasActiveCompany,isPlatformOperator,canOpenAccountSettings};
const attendant={id:7,name:'Synthetic attendant',companyId:9,companySlug:'synthetic-company',role:'agent',companyRole:'agent',permissions:{'account.view':true}};
const elevatedAttendant={...attendant,role:'admin',isMaster:true,isGeneralAdmin:true,isPlatformAdmin:true,isPlatformOwner:true};
const manager={...attendant,role:'manager',companyRole:'manager',permissions:{'account.view':false}};
const classList=()=>{const values=new Set();return{toggle(name,on){if(on)values.add(name);else values.delete(name);},add:name=>values.add(name),remove:name=>values.delete(name),contains:name=>values.has(name)};};

function navigation(user){
 const rendered=[],headings=[],loading=[],errors=[],saved=new Map(),history=[];
 const views=['overview','contacts','agent','knowledge'],nodes=Object.fromEntries(views.map(view=>[view,{children:[],classList:classList(),querySelector:()=>null}])),nav=views.map(view=>({dataset:{view},classList:classList()}));
 const context={...policy,state:{user,view:'contacts'},companySwitchInProgress:false,overviewLayoutController:null,chatbotsWorkspaceController:null,dealWorkspaceController:null,formsWorkspace:null,padockWorkspace:null,CONTENT_APPROVAL_COMPANY_SLUG:'synthetic-approval',
  renderers:Object.fromEntries(views.map(view=>[view,async()=>{rendered.push(view);}])) ,workspaceRoutes,scopedPreference:key=>`${user.companyId}:${user.id}:${key}`,dealIdFromHash:()=>null,dealHash:id=>'#negocio/'+id,
  location:{pathname:'/synthetic-company',search:'',hash:'#contatos'},localStorage:{setItem:(key,value)=>saved.set(key,value)},history:{replaceState:(_state,_title,url)=>history.push(url),pushState:(_state,_title,url)=>history.push(url)},
  document:{querySelector:selector=>selector.startsWith('#view-')?nodes[selector.slice(6)]||null:null,querySelectorAll:selector=>selector==='.view'?Object.values(nodes):selector==='.nav-item'?nav:[]},
  viewLoads:{run:(_key,load)=>load()},recentViews:new Map(),passwordVisibility:{reset(){}},invalidateAgentChannelVisit(){},cancelWorkspaceCodeWarmup(){},closeInboxMessageHover(){},closeInboxTagPopover(){},
  conversationPreviewCleanup:null,messageActionsCleanup:null,chatToolsCleanup:null,chatMediaCleanup:null,voiceRecorderCleanup:null,voicePlayersCleanup:null,
  stopInboxLive(){},stopPipelineLive(){},reportsSync:{stop(){},isFresh:()=>true},setPageHeading:view=>headings.push(view),closeMobileSidebar(){},setLoading:selector=>loading.push(selector),bindViewLinks(){},scheduleWorkspaceCodeWarmup(){},
  toast:(...args)=>errors.push(args),icon:()=>'',escapeHtml:String
 };
 runInNewContext('let navigationToken=0,navigationIntent=0;\n'+navigateSource+'\nthis.navigate=navigate;',context);
 return{context,rendered,headings,loading,errors,saved,history,nodes,navigate:context.navigate};
}

test('actual direct navigation redirects attendants to Overview despite elevated public roles and grants, while managers can open both workspaces',async()=>{
 for(const user of [attendant,elevatedAttendant])for(const view of ['agent','knowledge']){
  const f=navigation(user);await f.navigate(view);
  assert.equal(f.context.state.view,'overview');assert.deepEqual(f.rendered,['overview']);assert.deepEqual(f.headings,['overview']);assert.deepEqual(f.loading,['#view-overview']);assert.deepEqual(f.errors,[]);
  assert.equal(f.saved.get(`${user.companyId}:${user.id}:last-view`),'overview');assert.equal(f.history.at(-1),'/synthetic-company#inicio');assert.equal(f.nodes.overview.classList.contains('active'),true);assert.equal(f.nodes[view].classList.contains('active'),false);
 }
 const allowed=navigation(manager);for(const view of ['agent','knowledge']){await allowed.navigate(view);assert.equal(allowed.context.state.view,view);assert.equal(allowed.history.at(-1),'/synthetic-company#'+workspaceRoutes[view]);}
 assert.deepEqual(allowed.rendered,['agent','knowledge']);assert.deepEqual(allowed.errors,[]);
});

test('actual remembered view restoration rejects Agent and Knowledge hashes and saved preferences using the current account role',()=>{
 const state={user:attendant},context={...policy,state,restoredWorkspaceView,location:{hash:''},dealIdFromHash:()=>null,scopedPreference:key=>key,localStorage:{getItem:()=>context.saved},saved:''};
 runInNewContext(rememberedSource+'\nthis.restore=rememberedWorkspaceView;',context);
 const attempts=[['#agente','contacts','agent'],['#conhecimento','contacts','knowledge'],['#agent','','agent'],['#knowledge','','knowledge'],['#%61gente','','agent'],['#unknown','agent','agent'],['','knowledge','knowledge']];
 for(const [hash,saved,expected]of attempts){context.location.hash=hash;context.saved=saved;for(const user of [attendant,elevatedAttendant]){state.user=user;assert.equal(context.restore(),'overview',hash+' '+saved);}state.user=manager;assert.equal(context.restore(),expected,hash+' '+saved);}
 state.user=attendant;context.location.hash='#conversas';context.saved='agent';assert.equal(context.restore(),'inbox','The independent conversation workspace remains accessible.');
 state.user={...elevatedAttendant,companyId:null,companySlug:null,companyRole:null};context.location.hash='#agente';assert.equal(context.restore(),'platform-administration','A neutral platform session must not restore a tenant workspace.');
});

test('actual product-tour selection removes restricted steps for attendants in both standard and Padock tours without changing the shared catalog',()=>{
 const state={user:attendant},context={...policy,state,companyProductTour,systemTourSteps,productTourVersion};
 runInNewContext(tourSource+'\nthis.tour=currentProductTour;',context);
 for(const companySlug of ['synthetic-company','padock-camiseteria']){
  const original=companyProductTour(companySlug,{version:productTourVersion,steps:systemTourSteps}),allViews=original.steps.map(step=>step.view);
  assert.ok(allViews.includes('agent'));assert.ok(allViews.includes('knowledge'));
  for(const user of [attendant,elevatedAttendant]){state.user={...user,companySlug};const filtered=context.tour();assert.equal(filtered.version,original.version);assert.deepEqual(Array.from(filtered.steps,step=>step.view),allViews.filter(view=>!isAgentKnowledgeView(view)));assert.ok(filtered.steps.some(step=>step.view==='inbox'));}
  state.user={...manager,companySlug};assert.deepEqual(Array.from(context.tour().steps,step=>step.view),allViews);assert.deepEqual(original.steps.map(step=>step.view),allViews,'Filtering must not mutate the shared tour for the next account.');
 }
});

test('actual global search ignores stale visible Agent and Knowledge menu nodes and reads the current account role on every invocation',()=>{
 const nodes=['overview','agent','knowledge','inbox','contacts'].map(view=>({dataset:{view},title:'Title '+view,hidden:false,closest:()=>null,querySelector:()=>({textContent:'Label '+view})}));
 nodes.find(node=>node.dataset.view==='contacts').closest=()=>({hidden:true});
 const state={user:manager},context={...policy,state,document:{querySelectorAll:selector=>{assert.equal(selector,'.nav-item:not([hidden])');return nodes;}}};
 runInNewContext(searchSource+'\nthis.visible=globalSearchVisibleViews;',context);
 assert.deepEqual(Array.from(context.visible(),row=>row.view),['overview','agent','knowledge','inbox']);
 for(const user of [attendant,elevatedAttendant]){state.user=user;assert.deepEqual(Array.from(context.visible(),row=>row.view),['overview','inbox']);assert.ok(nodes.filter(node=>isAgentKnowledgeView(node.dataset.view)).every(node=>node.hidden===false),'The exclusion must survive stale visible DOM, rather than depend on nav repaint.');}
 state.user=manager;assert.deepEqual(Array.from(context.visible(),row=>row.view),['overview','agent','knowledge','inbox']);assert.equal(context.visible().find(row=>row.view==='agent').label,'Label agent');
});
