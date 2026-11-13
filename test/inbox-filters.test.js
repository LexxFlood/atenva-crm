import test from 'node:test';import assert from 'node:assert/strict';
import {filterInboxConversations,inboxFunnelGroups} from '../public/assets/inbox-filters.js';
const items=[{id:1,name:'Ana',pipeline_id:1,stage_id:10,stage_name:'Novo',pipeline_name:'Vendas',unread_count:2},{id:2,name:'Bruno',pipeline_id:1,stage_id:11,stage_name:'Ganho',pipeline_name:'Vendas',unread_count:0},{id:3,name:'Ana Silva',pipeline_id:2,stage_id:20,stage_name:'Novo',pipeline_name:'Clientes',unread_count:1}];
test('inbox filters combine search, unread and exact stage or funnel without mixing matching names',()=>{
 assert.deepEqual(filterInboxConversations(items,{tag:'stage:10'}).map(x=>x.id),[1]);assert.deepEqual(filterInboxConversations(items,{tag:'pipeline:1',unread:true,query:'ANA'}).map(x=>x.id),[1]);assert.deepEqual(filterInboxConversations(items,{unread:true}).map(x=>x.id),[1,3]);assert.equal(filterInboxConversations(items,{}).length,3);assert.equal(filterInboxConversations(items,{tag:'stage:999'}).length,0);
});
test('funnel filters use only the configured catalog, including empty stages and distinct same-named stages',()=>{
 const groups=inboxFunnelGroups(items,[{id:12,pipeline_id:1,pipeline_name:'Comercial',name:'Proposta'},{id:20,pipeline_id:2,pipeline_name:'Projetos',name:'Proposta'}]);assert.equal(groups.length,2);assert.deepEqual(groups[0].stages.map(x=>x.id),['12']);assert.deepEqual(groups[1].stages.map(x=>x.id),['20']);assert.equal(inboxFunnelGroups(items,[]).length,0);assert.equal(inboxFunnelGroups([]).length,0);
});
test('stage filters match every current board position and never fall back to a closed or stale deal',()=>{
 const conversations=[{id:1,stage_id:99,pipeline_id:9,funnel_positions:[{stage_id:10,pipeline_id:1},{stage_id:20,pipeline_id:2}]},{id:2,stage_id:99,pipeline_id:9,funnel_positions:[]}];assert.deepEqual(filterInboxConversations(conversations,{tag:'stage:20'}).map(c=>c.id),[1]);assert.deepEqual(filterInboxConversations(conversations,{tag:'pipeline:1'}).map(c=>c.id),[1]);assert.equal(filterInboxConversations(conversations,{tag:'stage:99'}).length,0);
});
