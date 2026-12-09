import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {workspaceReadKey,workspaceReadMaxAge,workspaceWarmReads} from '../public/assets/workspace-performance.js';
import {createRequestPool} from '../public/request-pool.js';
import {workspaceReadTimeouts,recoverWorkspaceRead} from '../public/assets/workspace-read-recovery.js';
import {normalizeReportFilter} from '../public/assets/report-periods.js';
import {createWorkspaceBootstrapReads} from '../public/assets/workspace-bootstrap.js';
import {isPlatformOperator,hasActiveCompany,canOpenAccountSettings} from '../public/assets/account-access-policy.js';
import {canUse} from '../public/assets/role-permission-policy.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const appFunction=name=>source.match(new RegExp(`function ${name}\\([^]*?\\n}`))[0];

test('the actual API wrapper discards an old queued company read and transports only the current company and nonce',async()=>{
 const state={user:{id:8,companyId:1,role:'manager',permissions:{'deals.edit':true}},conversations:[]},calls=[];
 let company='one';
 const api=runInNewContext(`(${appFunction('api')})`,{
  state,companyRequestHeaders:()=>({'X-Atenva-Company':company}),scopedPreference:key=>`${key}:${state.user.companyId}:${state.user.id}`,
  workspaceReadKey,workspaceReadMaxAge,workspaceReadTimeouts,referenceReads:new Set(),requestPool:createRequestPool(),
  recoverWorkspaceRead:(load,options)=>recoverWorkspaceRead(load,{...options,wait:async()=>{}}),
  apiRequest:async(path,options)=>{calls.push({path,headers:options.headers,timeout:options.timeoutMs});return options.headers['X-Atenva-Company'];}
 });
 const oldRead=api('/api/pipeline?status=open&include=workspace',{headers:{'X-CSRF-Token':'nonce-one'}});
 company='two';state.user={...state.user,companyId:2,role:'agent',permissions:{'deals.edit':false}};
 const newRead=api('/api/pipeline?include=workspace&status=open',{headers:{'X-CSRF-Token':'nonce-two'}});
 await assert.rejects(oldRead,error=>error.staleRequest===true);assert.equal(await newRead,'two');
 assert.deepEqual(calls.map(call=>[call.headers['X-Atenva-Company'],call.headers['X-CSRF-Token'],call.timeout]),[['two','nonce-two',20000]]);
 assert.equal(await api('/api/pipeline?status=open&include=workspace',{headers:{'X-CSRF-Token':'nonce-two'}}),'two');assert.equal(calls.length,1);
});

test('a late startup agent configuration cannot overwrite the next company or logged-out navigation',async()=>{
 const node={dataset:{},classList:{toggle(){}},style:{},querySelector(){return node;}},state={};let finish,painted=0,recoveryClears=0;
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state,isPlatformOperator,hasActiveCompany,canOpenAccountSettings,canUse,clearPasswordRecovery(){recoveryClears++;},inboxPolling:{activity(){}},document:{querySelector:()=>node,querySelectorAll:()=>[]},
  configurePadockNavigation(){},syncCompanyAddress(){},applyCompanyBrand(){},loadTextSizePreference(){},applySidebarState(){},
  companyAvatar:()=>'',escapeHtml:value=>value,bindCompanyAvatarFallbacks(){},initials:()=>'',sidebarOrderController:null,
  applyPermissionControls(){},loadCompanySwitcher(){},refreshNotifications(){},loadHealth(){},clearInterval(){},scheduledMessageHeartbeat:null,csrfToken:'session-one',createWorkspaceBootstrapReads,
  CONTENT_APPROVAL_COMPANY_SLUG:'content',scopedPreference:key=>`${key}:${state.user?.companyId}:${state.user?.id}`,
  api:()=>new Promise(resolve=>{finish=resolve;}),updateAgentNavigation(){painted++;}
 };
 const showApp=runInNewContext(`(${appFunction('showApp')})`,context);
 const payload=(company,name)=>({schema:1,user_id:8,company_id:company,reads:[{path:'/api/agent/config',status:200,data:{name}}]});
 const settled=()=>new Promise(resolve=>setImmediate(resolve));
 showApp({id:8,companyId:1,name:'First',role:'admin',companyRole:'owner',isMaster:false,isPlatformAdmin:false});assert.equal(recoveryClears,1,'A verified startup discards pre-authentication recovery state');await Promise.resolve();state.user={id:8,companyId:2,name:'Second',role:'admin',companyRole:'owner',isMaster:false,isPlatformAdmin:false};finish(payload(1,'Old company'));await settled();assert.equal(painted,0);assert.equal(state.agentConfig,undefined);
 showApp(state.user);assert.equal(recoveryClears,2);await Promise.resolve();finish(payload(2,'Current company'));await settled();assert.equal(painted,1);assert.equal(state.agentConfig.name,'Current company');
 showApp(state.user);assert.equal(recoveryClears,3);await Promise.resolve();state.user=null;finish(payload(2,'Logged out'));await settled();assert.equal(painted,1);assert.equal(state.agentConfig.name,'Current company');
});

test('late health successes and failures cannot paint another company or a logged-out account',async()=>{
 const state={user:{id:8,companyId:1}},label={textContent:'Current status'};let finish,reject;
 const load=runInNewContext(`(async ${appFunction('loadHealth')})`,{state,document:{querySelector:()=>label},scopedPreference:key=>`${key}:${state.user?.companyId}:${state.user?.id}`,api:()=>new Promise((resolve,fail)=>{finish=resolve;reject=fail;})});
 const old=load();state.user={id:8,companyId:2};finish({whatsapp:{connected:true}});await old;assert.equal(label.textContent,'Current status');
 const current=load();finish({whatsapp:{connected:true}});await current;assert.equal(label.textContent,'Cloud API conectada');
 const failed=load();state.user={id:9,companyId:3};reject(Error('Old provider down'));await failed;assert.equal(label.textContent,'Cloud API conectada');
 const loggedOut=load();state.user=null;finish({whatsapp:{connected:false}});await loggedOut;assert.equal(label.textContent,'Cloud API conectada');
});

test('switching companies opens the new view without waiting for an optional health check',async()=>{
 const state={user:{id:8,companyId:1,role:'admin',companyRole:'owner',isMaster:false,isPlatformAdmin:false},view:'overview'},node={innerHTML:'',hidden:false},navigated=[],buttons=[1,2].map(id=>({dataset:{companySwitch:String(id)},setAttribute(){},removeAttribute(){},addEventListener(_,handler){this.click=handler;}}));
 const host={...node,querySelectorAll:()=>buttons},companies=[{id:1,name:'First',slug:'first',status:'active'},{id:2,name:'Second',slug:'second',status:'active'}];
 const load=runInNewContext(`async ${appFunction('activateMemberCompany')}\n(async ${appFunction('loadCompanySwitcher')})`,{state,isPlatformOperator,document:{querySelector:selector=>selector==='#company-switcher'?host:node},companyAvatar:()=>'',escapeHtml:value=>value,bindCompanyAvatarFallbacks(){},syncCompanyAddress(){},dealWorkspaceController:null,toast(){},resetCompanyScopedState(){},showApp:user=>{state.user=user;},loadHealth:()=>new Promise(()=>{}),navigate:async view=>{navigated.push(view);},
  companySwitchInProgress:null,companySwitcherRead:0,invalidateAgentChannelVisit(){},companyRequestHeaders:()=>({}),closeProfilePopover(){},saveCompanySelection(){},api:async path=>path==='/api/companies'?companies:{csrfToken:'same',user:{id:8,companyId:2,role:'admin',companyRole:'owner',isMaster:false,isPlatformAdmin:false}},csrfToken:'same'});
 await load();await buttons[1].click({stopPropagation(){}});assert.deepEqual(navigated,['overview']);assert.equal(state.user.companyId,2);
});

test('the real Reports warm-up uses renderer-normalized dates, preserving period, owner and pipeline',async()=>{
 const now=new Date('2026-11-23T12:00:00Z'),normalize=value=>normalizeReportFilter(value,{now});
 for(const saved of [{},{period:'month',owner:7,pipeline:3},{period:'custom',start:'2026-01-02',end:'2026-02-05',owner:8,pipeline:4}]){
  const calls=[],warm=runInNewContext(`(${appFunction('warmWorkspace')})`,{canAccessAgentKnowledge,isAgentKnowledgeView,state:{user:{id:8,companyId:1},view:'overview'},csrfToken:'session-one',document:{hidden:false},navigator:{connection:{}},workspaceWarmCount:0,workspaceWarmJobs:new Map(),scopedPreference:key=>`${key}:1:8`,workspaceWarmReads,workspaceWarmReadOptions:()=>({}),warmWorkspaceCode:()=>Promise.resolve(),localStorage:{getItem:()=>JSON.stringify(saved)},normalizeReportFilter:normalize,URLSearchParams,api:async path=>{calls.push(path);return {};}});
  await warm('qualification');const expected='/api/insights/dashboard?'+new URLSearchParams(Object.entries(normalize(saved)).filter(([key,value])=>['start','end','owner','pipeline'].includes(key)&&value));assert.deepEqual(calls,[expected]);
 }
});
