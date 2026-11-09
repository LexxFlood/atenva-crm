import test from 'node:test';import assert from 'node:assert/strict';
import {filterInboxConversations,inboxFunnelGroups} from '../public/assets/inbox-filters.js';
const items=[{id:1,name:'Ana',pipeline_id:1,stage_id:10,stage_name:'Novo',pipeline_name:'Vendas',unread_count:2},{id:2,name:'Bruno',pipeline_id:1,stage_id:11,stage_name:'Ganho',pipeline_name:'Vendas',unread_count:0},{id:3,name:'Ana Silva',pipeline_id:2,stage_id:20,stage_name:'Novo',pipeline_name:'Clientes',unread_count:1}];
test('inbox filters combine search, unread and exact stage or funnel without mixing matching names',()=>{
 assert.deepEqual(filterInboxConversations(items,{tag:'stage:10'}).map(x=>x.id),[1]);assert.deepEqual(filterInboxConversations(items,{tag:'pipeline:1',unread:true,query:'ANA'}).map(x=>x.id),[1]);assert.deepEqual(filterInboxConversations(items,{unread:true}).map(x=>x.id),[1,3]);assert.equal(filterInboxConversations(items,{}).length,3);assert.equal(filterInboxConversations(items,{tag:'stage:999'}).length,0);
});
test('funnel tags include configured empty stages and keep same-named stages separate',()=>{
 const groups=inboxFunnelGroups(items,[{id:12,pipeline_id:1,pipeline_name:'Vendas',name:'Proposta'}]);assert.equal(groups.length,2);assert.deepEqual(groups[0].stages.map(x=>x.id),['12','10','11']);assert.deepEqual(groups[1].stages.map(x=>x.id),['20']);assert.equal(inboxFunnelGroups([]).length,0);
});
