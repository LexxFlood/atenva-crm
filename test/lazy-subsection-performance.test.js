import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createPlatformAdministrationWorkspace} from '../public/assets/platform-administration-workspace.js';
import {mountPlatformIntelligenceSettings} from '../public/assets/platform-intelligence-settings.js';
import {mountWhatsAppNumbersAdmin} from '../public/assets/whatsapp-numbers-admin.js';
import {createPlatformSupportWorkspace} from '../public/assets/platform-support.js';

const source=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initialSettings=()=>({company_id:7,revision:0,conversation_summary:{enabled:true,detail:'balanced',focus:''},channel_attribution:{enabled:false,min_confidence:.85,instructions:''},capabilities:{edit:true}});
const dataFor=kind=>kind==='intelligence'?initialSettings():kind==='numbers'?{numbers:[],pipelines:[]}:[];
function between(text,start,end){const from=text.indexOf(start),to=text.indexOf(end,from);assert.ok(from>=0&&to>from,start);return text.slice(from,to);}
function sectionFixture(kind){
 const body={isConnected:true,innerHTML:'',querySelector:()=>({})},scope={current:true},moduleReady=Promise.withResolvers(),readReady=Promise.withResolvers(),requests=[],mounts=[],toasts=[];
 const functionName=kind==='intelligence'?'loadIntelligenceSettings':'loadWhatsAppNumbers',end=kind==='intelligence'?'  intelligenceSection.addEventListener':'  whatsAppSection.addEventListener';
 const code=between(source('public/assets/administration-workspace.js'),'async function '+functionName+'(',end);
 const mount=(_root,options)=>{mounts.push(options);const ready=Promise.resolve(options.initialRead).then(result=>{if(options.isCurrent())body.innerHTML=result.error?'read failed':'loaded';});return {ready,isDirty:()=>false,refresh:()=>{},destroy(){}};};
 const context={Promise,Error,Object,Boolean,intelligenceLoading:false,whatsAppLoading:false,intelligenceSettingsController:null,whatsAppNumbersController:null,intelligenceSection:{querySelector:()=>body},whatsAppSection:{querySelector:()=>body},current:()=>scope.current,accessApi:async(path,options)=>{if(!scope.current)throw Object.assign(Error('stale'),{staleRequest:true});requests.push({path,options});return readReady.promise;},api(){assert.fail('Mounting may not duplicate the initial request');},headers:{'X-Atenva-Company':'fixture-company'},companyId:7,readOnlyAccount:false,cap:{manage_whatsapp:true,edit_profile:true},canUse:()=>true,state:{user:{}},document:{},icon:()=>'',escapeHtml:esc,toast:(...args)=>toasts.push(args),openModal(){},closeModals(){},runtime:kind==='intelligence'?{loadPlatformIntelligenceSettings:()=>moduleReady.promise}:{loadWhatsAppNumbersAdmin:()=>moduleReady.promise}};
 runInNewContext(code+';this.start='+functionName+';',context);
 const module=kind==='intelligence'?{mountPlatformIntelligenceSettings:mount}:{mountWhatsAppNumbersAdmin:mount};
 return {body,scope,requests,mounts,toasts,context,moduleReady,readReady,module,start:()=>context.start()};
}

test('account subsection GET starts while its module is still downloading, is handed off once, and remains lazy until opened',async()=>{
 for(const kind of ['intelligence','numbers']){
  const f=sectionFixture(kind);assert.equal(f.requests.length,0);const opening=f.start();await flush();assert.equal(f.requests.length,1,kind);assert.equal(f.mounts.length,0,'No module has arrived yet');assert.equal(f.requests[0].path,kind==='intelligence'?'/api/company/intelligence':'/api/administration/whatsapp');assert.equal(f.requests[0].options,undefined,'Initial reads can consume a scoped navigation intent');
  f.readReady.resolve(dataFor(kind));await flush();assert.equal(f.mounts.length,0);f.moduleReady.resolve(f.module);await opening;await flush();assert.equal(f.mounts.length,1);assert.equal(f.requests.length,1);assert.ok(f.mounts[0].initialRead);assert.equal(f.body.innerHTML,'loaded');
 }
});

test('pending subsection reads and failed reads never mount after a company/session change or detached body',async()=>{
 for(const kind of ['intelligence','numbers'])for(const invalidate of [f=>{f.scope.current=false;},f=>{f.body.isConnected=false;}]){
  const f=sectionFixture(kind),opening=f.start();await flush();const before=f.body.innerHTML;invalidate(f);f.readReady.reject(Error('network failed'));f.moduleReady.resolve(f.module);await opening;await flush();assert.equal(f.mounts.length,0);assert.equal(f.body.innerHTML,before);assert.equal(f.toasts.length,0);assert.equal(f.requests.length,1);
 }
});

function fixtureDom(kind){
 const path=kind==='numbers'?'test/whatsapp-numbers-ui.test.js':kind==='intelligence'?'test/platform-intelligence-settings-ui.test.js':'test/platform-administration-ui.test.js',text=source(path),end=kind==='numbers'?'function data(){':'function fixture(';
 const code=between(text,'function dom(){',end),context={decode:value=>String(value).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&amp;/g,'&'),setImmediate,assert};
 runInNewContext(code+';this.create=dom;',context);return context.create();
}
function controllerFixture(kind,initialRead){
 const view=fixtureDom(kind),requests=[],scope={current:true};
 const api=async(path,options)=>{requests.push({path,options});return dataFor(kind);};
 const common={...view,api,initialRead,isCurrent:()=>scope.current,companyId:7,document:view.document,escapeHtml:esc,icon:()=>'',toast(){},openModal(){},closeModals(){}};
 const controller=kind==='intelligence'?mountPlatformIntelligenceSettings(view.root,common):kind==='numbers'?mountWhatsAppNumbersAdmin(view.root,common):createPlatformSupportWorkspace({...common,root:view.root});
 const start=()=>kind==='support'?controller.render({initialRead}):controller.ready;
 const refresh=()=>kind==='intelligence'?controller.refresh():kind==='numbers'?controller.reload():controller.render();
 return {...view,scope,requests,controller,start,refresh};
}

test('all real subsection controllers consume one supplied read; refresh and retry always issue a new authenticated GET',async()=>{
 for(const kind of ['intelligence','numbers','support']){
  const pending=Promise.withResolvers(),f=controllerFixture(kind,pending.promise),loading=f.start();await flush();assert.equal(f.requests.length,0,kind);pending.resolve({value:dataFor(kind)});await loading;assert.equal(f.requests.length,0,kind);assert.doesNotMatch(f.root.innerHTML,/Carregando configurações de inteligência|Carregando números de WhatsApp|Carregando solicitações de suporte/);await f.refresh();assert.equal(f.requests.length,1,kind);assert.equal(f.requests[0].options.fresh,true);
  const failure=controllerFixture(kind,Promise.resolve({error:Error('temporary error')}));await failure.start();assert.equal(failure.requests.length,0);assert.match(failure.root.innerHTML,/temporary error/);await failure.refresh();assert.equal(failure.requests.length,1);assert.doesNotMatch(failure.root.innerHTML,/temporary error/);failure.controller.destroy();f.controller.destroy();
 }
});

test('real controllers discard a delayed initial response when the captured organization or view becomes stale',async()=>{
 for(const kind of ['intelligence','numbers','support']){
  const pending=Promise.withResolvers(),f=controllerFixture(kind,pending.promise),loading=f.start();await flush();f.scope.current=false;const before=f.root.innerHTML;pending.resolve({value:dataFor(kind)});await loading;assert.equal(f.root.innerHTML,before,kind);assert.equal(f.requests.length,0);f.controller.destroy();
 }
});

function platformFixture(){
 const view=fixtureDom('support'),requests=[],scope={current:true},moduleReady=Promise.withResolvers(),supportReady=Promise.withResolvers(),supportMounts=[];
 const data={platform:{is_owner:true},capabilities:{},metrics:{companies:0,active_companies:0,trial_companies:0,suspended_companies:0,cancelled_companies:0,users:0,active_users:0,staff:0},companies:[],deleted_companies:[],users:[],email:{configured:false}};
 const state={view:'platform-administration',user:{id:1,isMaster:true,isGeneralAdmin:true,isPlatformAdmin:true,isPlatformOwner:true}},runtime={state,document:view.document,escapeHtml:esc,icon:()=>'',openModal(){},closeModals(){},scopedPreference:()=> 'platform-fixture-user1',loadPlatformSupport:()=>moduleReady.promise,captureContext:()=>({isCurrent:()=>scope.current,toast(){},api:async(path,options)=>{requests.push({path,options});return path==='/api/platform/workspace'?data:supportReady.promise;}})};
 const controller=createPlatformAdministrationWorkspace(runtime),module={createPlatformSupportWorkspace:options=>{supportMounts.push(options);return createPlatformSupportWorkspace(options);}};
 return {...view,requests,scope,moduleReady,supportReady,supportMounts,controller,module,async tab(name,properties){const button=view.root.querySelector('#platform-tab-'+name);assert.ok(button,name);return button.dispatch(properties?'keydown':'click',properties);}};
}

test('the platform Support tab overlaps its module and GET and repeated click or End preserves the loaded panel',async()=>{
 const f=platformFixture();await f.controller.render();assert.equal(f.requests.length,1);await f.tab('organizations');assert.equal(f.requests.length,1);await f.tab('support');await flush();assert.equal(f.requests.length,2);assert.equal(f.requests[1].path,'/api/platform/support/tickets?limit=100&status=open');assert.equal(f.supportMounts.length,0);f.supportReady.resolve([]);f.moduleReady.resolve(f.module);await tick();assert.equal(f.supportMounts.length,1);const host=f.root.querySelector('[data-platform-support]');await f.tab('support');await f.tab('support',{key:'End'});assert.equal(f.root.querySelector('[data-platform-support]'),host);assert.equal(f.requests.length,2);assert.equal(f.supportMounts.length,1);await f.tab('organizations');f.controller.destroy();
});

test('leaving platform Support before its module arrives discards the already scoped read',async()=>{
 const f=platformFixture();await f.controller.render();await f.tab('support');await flush();await f.tab('organizations');const before=f.root.innerHTML;f.supportReady.reject(Error('private request failed'));f.moduleReady.resolve(f.module);await tick();assert.equal(f.supportMounts.length,0);assert.equal(f.root.innerHTML,before);assert.equal(f.requests.length,2);f.controller.destroy();
});
