import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {isPlatformOperator,isPlatformOwner,hasActiveCompany,canOpenAccountSettings} from '../public/assets/account-access-policy.js';
import {restoredWorkspaceView,workspaceRoutes} from '../public/assets/workspace-navigation.js';

const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const staff={id:10,role:'admin',isMaster:true,isPlatformAdmin:true,isPlatformOwner:false,companyId:null,companySlug:null};
const actor=(role,permissions={})=>({id:20,role,companyId:2,companySlug:'owned-tenant',isMaster:false,isPlatformAdmin:false,permissions});
const plain=value=>JSON.parse(JSON.stringify(value));

test('account visibility requires a company and honors delegated read access without promoting company admins to platform roles',()=>{
 assert.equal(isPlatformOperator(staff),true);assert.equal(isPlatformOwner(staff),false);assert.equal(hasActiveCompany(staff),false);assert.equal(canOpenAccountSettings(staff),false);
 const admin=actor('admin',{'account.view':false});assert.equal(canOpenAccountSettings(admin),true);assert.equal(isPlatformOperator(admin),false);
 assert.equal(canOpenAccountSettings(actor('manager')),true);assert.equal(canOpenAccountSettings(actor('manager',{'account.view':false})),false);assert.equal(canOpenAccountSettings(actor('agent')),false);assert.equal(canOpenAccountSettings(actor('agent',{'account.view':true})),true);
 for(const key of ['contact_types.create','contact_types.edit','contact_types.delete','contact_types.reorder'])assert.equal(canOpenAccountSettings(actor('agent',{[key]:true,'account.view':false})),true,key);
 assert.equal(isPlatformOperator({...admin,isMaster:true,isPlatformAdmin:false}),false,'the explicit fresh platform flag overrides a legacy master hint');assert.equal(isPlatformOperator({...staff,isPlatformAdmin:undefined}),true,'legacy verified DTOs retain their compatibility flag');
 for(const companyId of [null,undefined,0,-1,1.5,Infinity])assert.equal(hasActiveCompany({...admin,companyId}),false);
});

test('restored routes distinguish account settings from platform administration and retain the old account alias',()=>{
 assert.equal(workspaceRoutes.administration,'configuracoes-da-conta');assert.equal(workspaceRoutes['platform-administration'],'administracao-atenva');
 for(const hash of ['#administracao','#configuracoes-da-conta','#administration']){assert.equal(restoredWorkspaceView(hash,'',true),'administration');assert.equal(restoredWorkspaceView(hash,'',false),'overview');}
 assert.equal(restoredWorkspaceView('#administracao-atenva','',true,{canPlatform:false,hasCompany:true}),'overview');assert.equal(restoredWorkspaceView('#administracao-atenva','',false,{canPlatform:true,hasCompany:false}),'platform-administration');
 assert.equal(restoredWorkspaceView('#funis','administration',true,{canPlatform:true,hasCompany:false}),'platform-administration');assert.equal(restoredWorkspaceView('#%E0%A4%A','contacts',false),'contacts');assert.equal(restoredWorkspaceView('#__proto__','constructor',true),'overview');
});

function headersFor(user,profile={slug:'stale-entry-tenant'}){
 const start=app.indexOf('function companyRequestHeaders()'),end=app.indexOf('\nasync function refreshSession(',start);assert.ok(start>=0&&end>start);
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:{user},entryProfile:()=>profile,isPlatformOperator,hasActiveCompany};runInNewContext(app.slice(start,end)+'\nthis.headers=companyRequestHeaders;',context);return plain(context.headers());
}
test('actual request headers keep platform neutral despite an old company URL and keep tenant requests bound to their selected company',()=>{
 assert.deepEqual(headersFor(staff),{'X-Atenva-Context':'platform'});assert.deepEqual(headersFor({...staff,isPlatformOwner:true}),{'X-Atenva-Context':'platform'});
 assert.deepEqual(headersFor({...staff,companyId:3,companySlug:'selected-client'}),{'X-Atenva-Company':'selected-client'});assert.deepEqual(headersFor(actor('manager')),{'X-Atenva-Company':'owned-tenant'});
 assert.deepEqual(headersFor(null),{'X-Atenva-Company':'stale-entry-tenant'});assert.deepEqual(headersFor(null,null),{});
});

test('actual remembered route rejects old tenant and deal routes in a neutral platform context',()=>{
 const start=app.indexOf('function rememberedWorkspaceView()'),end=app.indexOf('\nlet navigationToken',start);assert.ok(start>=0&&end>start);
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:{user:staff},isPlatformOperator,hasActiveCompany,canOpenAccountSettings,restoredWorkspaceView,location:{hash:'#negocio/42'},dealIdFromHash:()=>42,localStorage:{getItem:()=> 'administration'},scopedPreference:key=>key};
 runInNewContext(app.slice(start,end)+'\nthis.remember=rememberedWorkspaceView;',context);assert.equal(context.remember(),'platform-administration');context.state.user=actor('agent');context.location.hash='#administracao';context.dealIdFromHash=()=>null;assert.equal(context.remember(),'overview');context.state.user.permissions={'account.view':true};assert.equal(context.remember(),'administration');
});

test('actual lazy workspace context rejects changed platform capabilities before and after a pending request',async()=>{
 const start=app.indexOf('function lazyWorkspaceContext('),end=app.indexOf('\n',start);assert.ok(start>=0&&end>start);
 let pending=Promise.withResolvers(),calls=0;const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:{user:{...staff},view:'platform-administration'},csrfToken:'session-fixture',navigationToken:1,scopedPreference:key=>key,api:()=>{calls++;return pending.promise;},toast(){}};
 runInNewContext(app.slice(start,end)+'\nthis.capture=lazyWorkspaceContext;',context);const first=context.capture('platform-administration');assert.equal(first.isCurrent(),true);const result=first.api('/api/platform/workspace');context.state.user.isPlatformOwner=true;pending.resolve({companies:[]});await assert.rejects(result,error=>error.staleRequest===true);assert.equal(calls,1);
 const second=context.capture('platform-administration');context.state.user.isPlatformAdmin=false;await assert.rejects(()=>second.api('/api/platform/workspace'),error=>error.staleRequest===true);assert.equal(calls,1);
});

test('actual showApp in a neutral portal skips tenant bootstrap, agent and notification queries',()=>{
 const start=app.indexOf('function showApp('),end=app.indexOf('\nfunction updateAgentNavigation(',start);assert.ok(start>=0&&end>start);
 const nodes=new Map(),node=selector=>{if(!nodes.has(selector))nodes.set(selector,{hidden:false,textContent:'',innerHTML:'',dataset:{},querySelector:()=>null});return nodes.get(selector);};
 const nav=['overview','inbox','administration','platform-administration'].map(view=>({dataset:{view},hidden:false}));let startupCalls=0,notifications=0,health=0;const events=[];
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:{user:null},isPlatformOperator,hasActiveCompany,canOpenAccountSettings,csrfToken:'session',clearPasswordRecovery(){},inboxPolling:{activity(){}},scopedPreference:key=>key,createWorkspaceBootstrapReads(){startupCalls++;throw Error('tenant bootstrap must not run');},configurePadockNavigation(){},CONTENT_APPROVAL_COMPANY_SLUG:'special-client',syncCompanyAddress(){},applyCompanyBrand:user=>events.push(user.companyId),loadTextSizePreference(){},applySidebarState(){},companyAvatar:()=>'',escapeHtml:String,bindCompanyAvatarFallbacks(){},initials:()=> 'PS',sidebarOrderController:{load(){events.push('sidebar');}},applyPermissionControls(){},loadCompanySwitcher(){events.push('companies');},refreshNotifications(){notifications++;},loadHealth(){health++;},scheduledMessageHeartbeat:123,clearInterval(){},document:{querySelector:node,querySelectorAll:selector=>selector==='.nav-item'?nav:[]}};
 runInNewContext(app.slice(start,end)+'\nthis.show=showApp;',context);context.show(staff);assert.equal(startupCalls,0);assert.equal(notifications,0);assert.equal(health,0);assert.equal(context.scheduledMessageHeartbeat,null);assert.equal(context.state.user,staff);assert.equal(node('.notification-wrap').hidden,true);assert.deepEqual(nav.filter(item=>!item.hidden).map(item=>item.dataset.view),['platform-administration']);
});

function entrySubject({user={...staff,companyId:7,companySlug:'previous-client'},profile=null}={}){
 const enterStart=app.indexOf('async function enterPlatformContext('),enterEnd=app.indexOf('\nasync function activatePlatformCompany(',enterStart),applyStart=app.indexOf('async function applyEntryProfile('),applyEnd=app.indexOf('\nconst moneyFormats',applyStart);assert.ok(enterStart>=0&&enterEnd>enterStart&&applyStart>=0&&applyEnd>applyStart);
 const calls=[],paint=[],resets=[],target={...staff,companyId:8,companySlug:'target-client'};let pending=null;
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:{user,view:'overview',companies:[{id:8,slug:'target-client'}]},csrfToken:'session-fixture',companySwitchInProgress:false,companySwitcherRead:0,invalidateAgentChannelVisit(){},isPlatformOperator,hasActiveCompany,entryProfile:()=>profile,dealWorkspaceController:null,
  api:async(path,options)=>{calls.push({path,options});if(pending)return pending.promise;return {user:path==='/api/platform/context'?{...staff}:target,csrfToken:'session-fixture'};},resetCompanyScopedState:()=>resets.push(true),showApp:value=>paint.push(value),closeProfilePopover(){}};
 runInNewContext(app.slice(enterStart,enterEnd)+'\n'+app.slice(applyStart,applyEnd)+'\nthis.apply=applyEntryProfile;',context);
 return {context,calls,paint,resets,target,apply:context.apply,setPending:value=>{pending=value;}};
}

test('actual entry restoration neutralizes an old global cookie on the root URL without painting or bootstrapping the previous company',async()=>{
 const f=entrySubject();await f.apply();assert.equal(f.calls.length,1);assert.equal(f.calls[0].path,'/api/platform/context');assert.equal(f.calls[0].options.method,'POST');assert.equal(f.context.state.user.companyId,null);assert.equal(f.context.state.view,'platform-administration');assert.equal(f.resets.length,1);assert.deepEqual(f.paint,[]);assert.equal(f.context.companySwitchInProgress,false);
 const alreadyNeutral=entrySubject({user:staff});await alreadyNeutral.apply();assert.deepEqual(alreadyNeutral.calls,[]);assert.deepEqual(alreadyNeutral.paint,[]);
});

test('actual company-address restoration consumes the confirmed activation DTO directly and rejects stale or foreign replies',async()=>{
 const profile={slug:'target-client'},f=entrySubject({user:{...staff},profile});await f.apply();assert.equal(f.calls.length,1);assert.equal(f.calls[0].path,'/api/companies/8/activate');assert.equal(f.calls[0].options.method,'POST');assert.equal(f.context.state.user.companyId,8);assert.equal(f.resets.length,1);assert.deepEqual(f.paint,[]);
 const stale=entrySubject({user:{...staff},profile}),pending=Promise.withResolvers();stale.setPending(pending);const request=stale.apply();stale.context.state.user={...staff,id:999};pending.resolve({user:stale.target,csrfToken:'session-fixture'});await assert.rejects(request,error=>error.staleRequest===true);assert.deepEqual(stale.resets,[]);
 const foreign=entrySubject({user:{...staff},profile}),reply=Promise.withResolvers();foreign.setPending(reply);const wrong=foreign.apply();reply.resolve({user:{...foreign.target,companyId:999},csrfToken:'session-fixture'});await assert.rejects(wrong,/confirmar/);assert.deepEqual(foreign.resets,[]);
});

test('interactive platform switches verify the scope before painting and save the last selection in the background',async()=>{
 const start=app.indexOf('let companySelectionWrite ='),end=app.indexOf('\nasync function loadCompanySwitcher(',start);
 const firstRead=Promise.withResolvers(),firstWrite=Promise.withResolvers(),firstWriteStarted=Promise.withResolvers(),opening=Promise.withResolvers(),events=[],reads=[],writes=[];
 const target={...staff,companyId:7,companySlug:'confirmed-client',companyName:'Confirmed Client'};
 const context={
  state:{user:staff,view:'platform-administration'},csrfToken:'same-session',setTimeout,isPlatformOperator,hasActiveCompany,dealWorkspaceController:null,
  invalidateAgentChannelVisit(){},resetCompanyScopedState(){events.push('reset');},closeProfilePopover(){},
  showApp(user){context.state.user=user;events.push(user.companyName??'platform');},
  navigate(view){events.push(view);return opening.promise;},
  companyRequestHeaders:()=>context.state.user.companySlug?{'X-Atenva-Company':context.state.user.companySlug}:{'X-Atenva-Context':'platform'},
  api(path,options){reads.push({path,options});return path==='/api/platform/context'?Promise.resolve({user:staff,csrfToken:context.csrfToken}):firstRead.promise;},
  apiRequest(path,options){writes.push({path,options});firstWriteStarted.resolve();return writes.length===1?firstWrite.promise:Promise.resolve();},
  toast(){assert.fail('No persistence error expected');}
 };
 runInNewContext(app.slice(start,end)+'\nthis.openCompany=activatePlatformCompany;this.openPlatform=enterPlatformContext;this.saved=()=>companySelectionWrite;',context);
 const pending=context.openCompany(target.companyId);
 assert.equal(reads[0].options.method,undefined,'The foreground selection uses GET');
 assert.deepEqual(events,[]);
 firstRead.resolve({user:target,csrfToken:'same-session'});
 await firstWriteStarted.promise;
 assert.deepEqual(events,['reset','Confirmed Client','overview']);
 assert.equal(writes[0].options.headers['X-Atenva-Company'],'confirmed-client');
 assert.equal(writes[0].options.method,'POST');
 await context.openPlatform();
 assert.equal(context.state.user.companyId,null,'Pending persistence cannot delay the next profile');
 assert.equal(reads[1].options.method,undefined);
 assert.equal(writes.length,1,'Preferences are serialized even across different contexts');
 firstWrite.resolve();
 opening.resolve();
 await pending;
 await context.saved();
 assert.deepEqual(writes.map(write=>write.path),['/api/companies/7/activate','/api/platform/context']);
 assert.equal(writes[1].options.headers['X-Atenva-Context'],'platform');
 assert.equal(writes[1].options.headers['X-Atenva-Company'],'');
});

function companySelector({user={...staff,permissions:{'account.view':true}},companies=[]}={}){
 const start=app.indexOf('async function loadCompanySwitcher('),end=app.indexOf('\nasync function applyEntryProfile(',start);assert.ok(start>=0&&end>start);
 const writes=[],requests=[],activations=[],existing=[{id:99,name:'Previously confirmed catalog'}],name={textContent:'Previously confirmed profile'},avatar={innerHTML:'previous-avatar'};let buttons=[],markup='Previously confirmed selector';
 const host={get innerHTML(){return markup;},set innerHTML(value){markup=value;writes.push(value);buttons=[...value.matchAll(/data-company-switch="(\d+)"/g)].map(match=>({dataset:{companySwitch:match[1]},setAttribute(){},removeAttribute(){},addEventListener(_event,callback){this.click=callback;}}));},querySelector:selector=>selector==='[data-company-switch]'?buttons[0]||null:null,querySelectorAll:()=>buttons};
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:{user,companies:existing,view:'overview'},csrfToken:'selector-session',isPlatformOperator,companySwitchInProgress:false,companySwitcherRead:0,invalidateAgentChannelVisit(){},document:{querySelector:selector=>selector==='#company-switcher'?host:selector==='#profile-name'?name:avatar},companyAvatar:()=>'',escapeHtml:String,bindCompanyAvatarFallbacks(){},syncCompanyAddress(){},closeProfilePopover(){},dealWorkspaceController:null,resetCompanyScopedState(){},showApp(){},navigate(){},saveCompanySelection(){},toast(){},companyRequestHeaders:()=>({}),activatePlatformCompany:async id=>activations.push(id),api:async path=>{requests.push(path);return companies;}};
 runInNewContext(app.slice(start,end)+'\nthis.load=loadCompanySwitcher;',context);
 return {context,existing,writes,requests,activations,host,name,avatar,load:context.load,get ids(){return buttons.map(button=>Number(button.dataset.companySwitch));},get buttons(){return buttons;}};
}

test('the actual selector includes usable trials while retaining the full authorized catalog for platform management',async()=>{
 const companies=[{id:1,name:'Active first',status:'active'},{id:2,name:'Trial account',status:'trial',trial_ends_at:'2099-01-01T00:00:00.000Z'},{id:8,name:'Expired trial',status:'trial',trial_ends_at:'2000-01-01T00:00:00.000Z'},{id:3,name:'Suspended account',status:'suspended'},{id:4,name:'Cancelled account',status:'cancelled'},{id:5,name:'Active second',status:'active'},{id:6,name:'Archived account',status:'cancelled',deleted_at:'2026-01-01'}],f=companySelector({companies});
 await f.load();assert.deepEqual(f.ids,[1,2,5]);assert.equal(f.context.state.companies,companies);assert.deepEqual(f.requests,['/api/companies']);for(const name of ['Expired trial','Suspended account','Cancelled account','Archived account'])assert.ok(!f.host.innerHTML.includes(name));
 await f.buttons[2].click({stopPropagation(){}});assert.deepEqual(f.activations,[5]);
 const own=[{id:7,name:'Owned active organization',status:'active'}],ordinary=companySelector({user:{...actor('admin'),companyId:7},companies:own});await ordinary.load();assert.deepEqual(ordinary.ids,[7]);assert.deepEqual(ordinary.requests,['/api/companies']);assert.equal(ordinary.context.state.companies,own);
});

test('a pending platform selector response cannot repaint the catalog after same-identity authorization or session changes',async()=>{
 const mutations=[f=>{f.context.csrfToken='replaced-session';},f=>{f.context.state.user.role='agent';},f=>{f.context.state.user.companyRole='agent';},f=>{f.context.state.user.isPlatformAdmin=false;},f=>{f.context.state.user.isPlatformOwner=true;},f=>{f.context.state.user.isMaster=false;},f=>{f.context.state.user.permissions['account.view']=false;},f=>{f.context.state.user.companyId=8;}];
 for(const change of mutations){
  const f=companySelector(),pending=Promise.withResolvers(),loading=f.load(()=>pending.promise),loadingWrites=[...f.writes];assert.match(f.host.innerHTML,/Carregando/);change(f);pending.resolve([{id:1,name:'Old privileged catalog',status:'active'}]);await loading;
  assert.deepEqual(f.writes,loadingWrites);assert.equal(f.context.state.companies,f.existing);assert.equal(f.name.textContent,'Previously confirmed profile');assert.equal(f.avatar.innerHTML,'previous-avatar');assert.ok(!f.host.innerHTML.includes('Old privileged catalog'));
 }
 const fresh=companySelector(),pending=Promise.withResolvers(),loading=fresh.load(()=>pending.promise);pending.resolve([{id:1,name:'Current authorized catalog',status:'active'}]);await loading;assert.deepEqual(fresh.ids,[1]);assert.equal(fresh.writes.length,2);
});


test('the latest company selector refresh wins over an older bootstrap catalog',async()=>{
 const f=companySelector(),old=Promise.withResolvers(),loading=f.load(()=>old.promise);
 await f.load(async()=>[{id:11,name:'Newly created organization',status:'trial',trial_ends_at:'2099-01-01T00:00:00.000Z'}]);
 old.resolve([{id:1,name:'Stale original catalog',status:'active'}]);await loading;
 assert.deepEqual(f.ids,[11]);assert.equal(f.context.state.companies[0].id,11);assert.ok(!f.host.innerHTML.includes('Stale original catalog'));
});


test('background company refresh keeps current choices visible and discovers a new membership without a session reload',async()=>{
 const f=companySelector({user:{...actor('agent'),companyId:7},companies:[{id:7,name:'Current organization',status:'active'}]});
 await f.load();const previous=f.host.innerHTML,pending=Promise.withResolvers(),refresh=f.load(()=>pending.promise,{background:true});
 assert.equal(f.host.innerHTML,previous);assert.deepEqual(f.ids,[7]);
 pending.resolve([{id:7,name:'Current organization',status:'active'},{id:8,name:'New manager organization',status:'active',membership_role:'manager'}]);await refresh;
 assert.deepEqual(f.ids,[7,8]);assert.equal(f.context.state.user.companyId,7);
 const failed=f.load(async()=>{throw Error('temporary connection issue');},{background:true});await failed;
 assert.deepEqual(f.ids,[7,8]);assert.match(f.host.innerHTML,/New manager organization/);
});
