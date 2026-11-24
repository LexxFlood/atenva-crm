import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSearchActions} from '../public/assets/global-search-actions.js';

const views=['overview','inbox','pipeline','qualification','contacts','tasks','forms','knowledge','automations','meta','administration'].map(view=>({view,label:view}));
const ids=rows=>new Set(rows.map(row=>row.id));

test('search commands keep privileged administration and creation options out of an attendant search',()=>{
 const rows=buildSearchActions({role:'agent',permissions:{'deals.create':false,'pipelines.create':false,'pipelines.edit':false,'tasks.create':false,'conversations.create':false}},views),available=ids(rows);
 for(const id of ['view:administration','admin:whatsapp','admin:users','admin:permissions','pipeline:new-deal','pipeline:new','pipeline:edit','tasks:new','inbox:new','contacts:import'])assert.equal(available.has(id),false,id);
 for(const id of ['view:inbox','view:contacts','pipeline:list','tasks:calendar','contacts:export','preferences:reading'])assert.equal(available.has(id),true,id);
});

test('company administrators get configuration shortcuts while global access controls remain restricted',()=>{
 const rows=buildSearchActions({role:'admin',companyRole:'owner'},views),available=ids(rows);
 for(const id of ['admin:whatsapp','admin:business-import','admin:sources','admin:loss-reasons','admin:task-types','admin:users','pipeline:new-deal'])assert.equal(available.has(id),true,id);
 assert.equal(available.has('admin:permissions'),false);assert.equal(available.has('admin:clients'),false);
 const general=ids(buildSearchActions({role:'admin',isMaster:true,isGeneralAdmin:true},views));assert.equal(general.has('admin:permissions'),true);assert.equal(general.has('admin:clients'),true);
 assert.equal(available.size,rows.length,'duplicate targets must not create duplicate commands');
});

test('the catalog only points at visible workspaces and returns inert descriptors, never an operation to send or delete',()=>{
 const rows=buildSearchActions({role:'admin',isMaster:true},[{view:'inbox',label:'Conversas'},{view:'tasks',label:'Tarefas'}]);
 assert.ok(rows.every(row=>!row.view||['inbox','tasks'].includes(row.view)));
 assert.ok(rows.every(row=>!['send','delete','save','archive'].includes(row.action)));
 assert.equal(ids(rows).has('admin:whatsapp'),false);
 assert.equal(ids(buildSearchActions({role:'manager'},views)).has('contacts:import'),true);
});
