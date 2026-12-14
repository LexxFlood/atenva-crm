import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSearchActions} from '../public/assets/global-search-actions.js';

const views=['overview','inbox','pipeline','qualification','contacts','tasks','forms','knowledge','automations','meta','administration','platform-administration'].map(view=>({view,label:view}));
const ids=rows=>new Set(rows.map(row=>row.id));

test('search commands keep privileged administration and creation options out of an attendant search',()=>{
 const rows=buildSearchActions({role:'agent',permissions:{'deals.create':false,'pipelines.create':false,'pipelines.edit':false,'tasks.create':false,'conversations.create':false}},views),available=ids(rows);
 for(const id of ['view:administration','admin:whatsapp','admin:users','admin:permissions','pipeline:new-deal','pipeline:new','pipeline:edit','tasks:new','inbox:new','contacts:import'])assert.equal(available.has(id),false,id);
 for(const id of ['view:inbox','view:contacts','pipeline:list','tasks:calendar','contacts:export','preferences:reading'])assert.equal(available.has(id),true,id);
});

test('company administrators get configuration shortcuts while global access controls remain restricted',()=>{
 const rows=buildSearchActions({role:'admin',companyRole:'owner',companyId:7},views),available=ids(rows);
 for(const id of ['admin:whatsapp','admin:business-import','admin:sources','admin:loss-reasons','admin:task-types','admin:users','pipeline:new-deal'])assert.equal(available.has(id),true,id);
 assert.equal(available.has('admin:permissions'),true);assert.equal(available.has('admin:clients'),false);assert.equal(available.has('view:platform-administration'),false);
 const general=ids(buildSearchActions({role:'admin',isMaster:true,isGeneralAdmin:true,companyId:7},views));assert.equal(general.has('admin:permissions'),true);assert.equal(general.has('admin:clients'),false);assert.equal(general.has('view:platform-administration'),true);
 assert.equal(rows.find(row=>row.id==='view:administration').label,'Configurações da Conta');
 assert.equal(rows.find(row=>row.id==='admin:whatsapp').label,'Configuração de Fluxo por Número');
 assert.equal(rows.find(row=>row.id==='admin:sources').label,'Canais de Origens');
 assert.equal(available.size,rows.length,'duplicate targets must not create duplicate commands');
});

test('platform shortcuts require a platform capability and account shortcuts require an active company',()=>{
 const platform=ids(buildSearchActions({role:'admin',isPlatformAdmin:true,companyId:null},views));
 assert.equal(platform.has('view:platform-administration'),true);assert.equal(platform.has('view:administration'),false);assert.ok([...platform].every(id=>!id.startsWith('admin:')));
 for(const id of ['platform:organizations','platform:access','platform:staff','platform:system','platform:new-company'])assert.equal(platform.has(id),true,id);
 const revoked=ids(buildSearchActions({role:'agent',isMaster:true,isPlatformAdmin:false,companyId:7,permissions:{'account.view':false}},views));
 assert.equal(revoked.has('view:platform-administration'),false);
 assert.ok([...revoked].every(id=>!id.startsWith('platform:')));
 assert.equal(ids(buildSearchActions({role:'admin',companyId:0},views)).has('view:administration'),false);
});

test('authorized attendants can find read-only settings without access, invite or configuration write shortcuts',()=>{
 const user={role:'agent',companyRole:'agent',companyId:7,permissions:{'account.view':true,'account.invite':true,'account.users.manage':true,'revenue.manage':true}};
 const rows=buildSearchActions(user,views),available=ids(rows);
 for(const id of ['view:administration','admin:preferences','admin:sources','admin:loss-reasons','admin:task-types'])assert.equal(available.has(id),true,id);
 for(const id of ['view:platform-administration','admin:users','admin:invites','admin:invite-history','admin:permissions','admin:clients','admin:business-import','admin:revenue'])assert.equal(available.has(id),false,id);
 assert.equal(ids(buildSearchActions({...user,permissions:{'account.view':false}},views)).has('view:administration'),false);
});

test('manager account shortcuts follow the independently configurable permissions',()=>{
 const user={role:'manager',companyRole:'manager',companyId:7,permissions:{'account.view':true,'account.users.manage':false,'account.invite':true}},available=ids(buildSearchActions(user,views));
 assert.equal(available.has('view:administration'),true);assert.equal(available.has('admin:users'),false);assert.equal(available.has('admin:invites'),true);assert.equal(available.has('admin:permissions'),false);
 assert.equal(ids(buildSearchActions({...user,permissions:{'account.view':false,'account.invite':true}},views)).has('admin:invites'),false);
});

test('the catalog only points at visible workspaces and returns inert descriptors, never an operation to send or delete',()=>{
 const rows=buildSearchActions({role:'admin',isMaster:true},[{view:'inbox',label:'Conversas'},{view:'tasks',label:'Tarefas'}]);
 assert.ok(rows.every(row=>!row.view||['inbox','tasks'].includes(row.view)));
 assert.ok(rows.every(row=>!['send','delete','save','archive'].includes(row.action)));
 assert.equal(ids(rows).has('admin:whatsapp'),false);
 assert.equal(ids(buildSearchActions({role:'manager'},views)).has('contacts:import'),true);
});

test('automatic advancement and qualification search shortcuts open account intelligence rather than their former menus',()=>{
 for(const user of [{role:'admin',companyRole:'owner',companyId:7},{role:'agent',companyRole:'agent',companyId:7,permissions:{'account.view':true}}]){
  const rows=buildSearchActions(user,views),advance=rows.find(row=>row.id==='automations:pipelines'),qualification=rows.find(row=>row.id==='knowledge:playbook');
  assert.equal(advance.view,'administration');assert.equal(advance.action,'intelligence');assert.equal(advance.intelligence,'automatic_advancement');assert.equal(qualification.view,'administration');assert.equal(qualification.label,'Critérios de Qualificação');assert.equal(qualification.intelligence,'qualification');
 }
 const hidden=buildSearchActions({role:'agent',companyId:7,permissions:{'account.view':false}},views);assert.equal(hidden.some(row=>['automations:pipelines','knowledge:playbook'].includes(row.id)),false);
});
