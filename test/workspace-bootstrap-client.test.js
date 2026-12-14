import {canAccessAgentKnowledge,isAgentKnowledgeView} from '../public/assets/agent-knowledge-access-policy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createWorkspaceBootstrapReads} from '../public/assets/workspace-bootstrap.js';
import {isPlatformOperator,hasActiveCompany,canOpenAccountSettings} from '../public/assets/account-access-policy.js';
import {canUse} from '../public/assets/role-permission-policy.js';

const paths=['/api/companies','/api/agent/config','/api/user/preferences/sidebar-order','/api/notifications/summary'];
const envelope=()=>({schema:1,user_id:7,company_id:3,reads:paths.map((path,index)=>({path,status:200,data:{index,items:[index]}}))});
test('shared startup consumers use one fresh response and receive independent values',async()=>{
 let loads=0;
 const startup=createWorkspaceBootstrapReads({userId:7,companyId:3,isCurrent:()=>true,load:async()=>{loads++;return envelope();}});
 const data=await Promise.all([...paths,paths[3]].map(path=>startup.read(path)));
 assert.equal(loads,1);assert.deepEqual(data.map(row=>row.index),[0,1,2,3,3]);
 data[3].items.push('changed');assert.deepEqual(data[4].items,[3]);
 const next=createWorkspaceBootstrapReads({userId:7,companyId:3,isCurrent:()=>true,load:async()=>{loads++;return envelope();}});
 await next.read(paths[0]);assert.equal(loads,2);
});
test('an optional section failure does not hide other sections or amplify failed requests',async()=>{
 let loads=0;const payload=envelope();payload.reads[1]={path:paths[1],status:403,error:'Acesso revogado'};
 const startup=createWorkspaceBootstrapReads({userId:7,companyId:3,isCurrent:()=>true,load:async()=>{loads++;return payload;}});
 const data=await Promise.allSettled(paths.map(path=>startup.read(path)));
 assert.equal(loads,1);assert.equal(data[0].status,'fulfilled');assert.equal(data[3].status,'fulfilled');
 assert.equal(data[1].status,'rejected');assert.equal(data[1].reason.status,403);assert.equal(data[1].reason.message,'Acesso revogado');
 const failed=createWorkspaceBootstrapReads({userId:7,companyId:3,isCurrent:()=>true,load:async()=>{loads++;throw Object.assign(Error('Offline'),{status:503});}});
 const errors=await Promise.allSettled(paths.map(path=>failed.read(path)));assert.ok(errors.every(item=>item.reason.status===503));assert.equal(loads,2);
});
test('obsolete success and failure cannot escape a replaced tenant, user, role or session',async()=>{
 for(const failed of [false,true]){
  let current=true;const gate=Promise.withResolvers();
  const startup=createWorkspaceBootstrapReads({userId:7,companyId:3,isCurrent:()=>current,load:()=>gate.promise});
  const read=startup.read(paths[0]);await Promise.resolve();current=false;
  if(failed)gate.reject(Error('Old request failed'));else gate.resolve(envelope());
  await assert.rejects(read,error=>error.staleRequest===true);
 }
 let loaded=false;const stopped=createWorkspaceBootstrapReads({userId:7,companyId:3,isCurrent:()=>false,load:()=>{loaded=true;}});
 await assert.rejects(stopped.read(paths[0]),error=>error.staleRequest===true);assert.equal(loaded,false);
});
test('the envelope identity is checked and arbitrary reads are never loaded',async()=>{
 for(const change of [payload=>payload.company_id++,payload=>payload.user_id++,payload=>payload.schema=2,payload=>payload.reads=null]){
  const payload=envelope();change(payload);
  const startup=createWorkspaceBootstrapReads({userId:7,companyId:3,isCurrent:()=>true,load:async()=>payload});
  await assert.rejects(startup.read(paths[0]),error=>error.staleRequest===true);
 }
 let loads=0;const startup=createWorkspaceBootstrapReads({userId:7,companyId:3,isCurrent:()=>true,load:async()=>{loads++;return envelope();}});
 await assert.rejects(startup.read('/api/notifications/agenda'));assert.equal(loads,0);
});

const source=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const showApp=source.match(/function showApp\([^]*?\n}/)[0];
function appFixture({role='manager'}={}){
 const pending=Promise.withResolvers(),calls=[],values=[],reads=[],requestedReads=[],recoveryClears=[],user={id:7,companyId:3,companySlug:'synthetic',name:'Synthetic User',role,companyRole:role,permissions:{'menu.organize':false}};
 const nav=['overview','agent','knowledge','administration'].map(view=>({dataset:{view},hidden:false}));
 const elements=new Map(),element=selector=>{if(!elements.has(selector))elements.set(selector,{hidden:false,textContent:'',innerHTML:'',classList:{toggle(){}}});return elements.get(selector);};
 const consume=(name,read)=>{const promise=read().then(value=>values.push({name,value}),error=>values.push({name,error}));reads.push(promise);return promise;};
 const context={canAccessAgentKnowledge,isAgentKnowledgeView,state:{user},user,csrfToken:'session-a',CONTENT_APPROVAL_COMPANY_SLUG:'other-synthetic',createWorkspaceBootstrapReads:options=>{const startup=createWorkspaceBootstrapReads(options);return{read:path=>{requestedReads.push(path);return startup.read(path);}};},isPlatformOperator,hasActiveCompany,canOpenAccountSettings,canUse,JSON,Boolean,Intl,clearInterval,scheduledMessageHeartbeat:null,
  clearPasswordRecovery:()=>recoveryClears.push({companyId:context.state.user?.companyId}),inboxPolling:{activity(){}},scopedPreference:key=>`${key}:${context.state.user?.companyId}:${context.state.user?.id}`,
  api:async(path,options)=>{calls.push({path,options});return pending.promise;},
  configurePadockNavigation(){},syncCompanyAddress(){},applyCompanyBrand(){},loadTextSizePreference(){},applySidebarState(){},applyPermissionControls(){},initials:()=> 'SU',companyAvatar:()=>'',escapeHtml:value=>value,bindCompanyAvatarFallbacks(){},
  document:{querySelector:element,querySelectorAll:selector=>selector==='.nav-item'?nav:[]},
  sidebarOrderController:{load:(current,read)=>consume('sidebar',read)},loadCompanySwitcher:read=>consume('companies',read),
  refreshNotifications:(render,read)=>consume('notifications',read),loadHealth:read=>consume('connection',read),updateAgentNavigation:config=>values.push({name:'agent',value:config})};
 runInNewContext(`${showApp}\nthis.show=showApp;`,context);
 return {context,user,pending,calls,values,reads,requestedReads,nav,recoveryClears};
}
test('the real application startup supplies all navigation chrome with one request',async()=>{
 const f=appFixture();f.context.show(f.user);await Promise.resolve();
 assert.deepEqual(f.recoveryClears,[{companyId:3}],'Opening the authenticated workspace clears any pre-login recovery challenge exactly once');
 assert.deepEqual(f.calls.map(item=>item.path),['/api/workspace/bootstrap']);
 f.pending.resolve(envelope());await Promise.all(f.reads);await Promise.resolve();
 assert.deepEqual(f.values.map(item=>item.name).sort(),['agent','companies','connection','notifications','sidebar']);
 assert.equal(f.calls.length,1);assert.ok(f.values.every(item=>!item.error));
 assert.ok(f.requestedReads.includes('/api/agent/config'));assert.ok(f.nav.filter(node=>['agent','knowledge'].includes(node.dataset.view)).every(node=>!node.hidden));
});
test('attendant startup hides Agent and Knowledge and never requests or caches their bootstrap configuration despite delegated account grants',async()=>{
 const f=appFixture({role:'agent'});f.user.permissions['account.view']=true;f.context.show(f.user);await Promise.resolve();
 assert.ok(f.nav.filter(node=>['agent','knowledge'].includes(node.dataset.view)).every(node=>node.hidden));
 assert.equal(f.requestedReads.includes('/api/agent/config'),false);f.pending.resolve(envelope());await Promise.all(f.reads);await Promise.resolve();
 assert.equal(f.context.state.agentConfig,undefined);assert.equal(f.values.some(value=>value.name==='agent'),false);assert.ok(f.values.some(value=>value.name==='companies'));
});
test('the real startup discards a response after session, company or permission changes',async()=>{
 for(const change of [f=>f.context.csrfToken='session-b',f=>f.user.companyId++,f=>f.user.role='admin',f=>f.user.permissions['menu.organize']=true,f=>f.context.state.user={...f.user}]){
  const f=appFixture();f.context.show(f.user);await Promise.resolve();assert.equal(f.recoveryClears.length,1);change(f);f.pending.resolve(envelope());await Promise.all(f.reads);await Promise.resolve();
  assert.ok(f.values.every(item=>item.error?.staleRequest));assert.equal(f.context.state.agentConfig,undefined);
 }
});
test('the real connection consumer ignores obsolete bootstrap failures without repainting the same account',async()=>{
 for(const fail of [false,true]){
  const f=appFixture(),label=f.context.document.querySelector('#connection-label');label.textContent='Current connection';
  f.context.loadHealth=runInNewContext(`(async ${source.match(/function loadHealth\([^]*?\n}/)[0]})`,f.context);
  f.context.show(f.user);await Promise.resolve();assert.equal(f.recoveryClears.length,1);f.context.csrfToken='new-session';
  if(fail)f.pending.reject(Error('Old connection failed'));else f.pending.resolve(envelope());
  await Promise.all(f.reads);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(label.textContent,'Current connection');
 }
});
