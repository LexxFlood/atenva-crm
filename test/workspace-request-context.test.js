import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {workspaceReadKey,workspaceReadMaxAge} from '../public/assets/workspace-performance.js';
import {createRequestPool} from '../public/request-pool.js';
import {workspaceReadTimeouts,recoverWorkspaceRead} from '../public/assets/workspace-read-recovery.js';

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const appFunction=name=>source.match(new RegExp(`function ${name}\\([^]*?\\n}`))[0];

test('the actual API wrapper transports the captured company and nonce even when a queued read starts after switching company',async()=>{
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
 assert.deepEqual(await Promise.all([oldRead,newRead]),['one','two']);
 assert.deepEqual(calls.map(call=>[call.headers['X-Atenva-Company'],call.headers['X-CSRF-Token'],call.timeout]),[['one','nonce-one',20000],['two','nonce-two',20000]]);
 assert.equal(await api('/api/pipeline?status=open&include=workspace',{headers:{'X-CSRF-Token':'nonce-two'}}),'two');assert.equal(calls.length,2);
});

test('a late startup agent configuration cannot overwrite the next company or logged-out navigation',async()=>{
 const node={dataset:{},classList:{toggle(){}},style:{},querySelector(){return node;}},state={};let finish,painted=0;
 const context={state,inboxPolling:{activity(){}},document:{querySelector:()=>node,querySelectorAll:()=>[]},
  configurePadockNavigation(){},syncCompanyAddress(){},applyCompanyBrand(){},loadTextSizePreference(){},applySidebarState(){},
  companyAvatar:()=>'',escapeHtml:value=>value,bindCompanyAvatarFallbacks(){},initials:()=>'',sidebarOrderController:null,
  applyPermissionControls(){},loadCompanySwitcher(){},refreshNotifications(){},clearInterval(){},scheduledMessageHeartbeat:null,
  CONTENT_APPROVAL_COMPANY_SLUG:'content',scopedPreference:key=>`${key}:${state.user?.companyId}:${state.user?.id}`,
  api:()=>new Promise(resolve=>{finish=resolve;}),updateAgentNavigation(){painted++;}
 };
 const showApp=runInNewContext(`(${appFunction('showApp')})`,context);
 showApp({id:8,companyId:1,name:'First',role:'admin'});state.user={id:8,companyId:2,name:'Second',role:'admin'};finish({name:'Old company'});await Promise.resolve();assert.equal(painted,0);assert.equal(state.agentConfig,undefined);
 showApp(state.user);finish({name:'Current company'});await Promise.resolve();assert.equal(painted,1);assert.equal(state.agentConfig.name,'Current company');
 showApp(state.user);state.user=null;finish({name:'Logged out'});await Promise.resolve();assert.equal(painted,1);assert.equal(state.agentConfig.name,'Current company');
});
