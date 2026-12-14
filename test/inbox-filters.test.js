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
test('inbox search finds names, WhatsApp profiles, companies, phones, previews, origins and tags without accents',()=>{
 const rows=[{id:1,name:'José Araújo',whatsapp_profile_name:'João 🌱',company:'Clínica São José',phone:'+55 (61) 98160-8476',whatsapp_id:'5561981608476',last_message:'Envio do orçamento amanhã',lead_source:{name:'Indicação'},tags:['Reunião marcada']},{id:2,name:'Maria',phone:'5511999994444'}];
 for(const query of ['jose araujo','JOAO','clinica sao jose','orcamento','indicacao','reuniao marcada','981608476','+55 (61) 98160-8476','61 98160-8476'])assert.deepEqual(filterInboxConversations(rows,{query}).map(row=>row.id),[1],query);
 assert.deepEqual(filterInboxConversations(rows,{query:'   '}).map(row=>row.id),[1,2]);assert.equal(filterInboxConversations(rows,{query:'orcamento 4444'}).length,0);assert.deepEqual(rows.map(row=>row.id),[1,2]);
});
test('repeated inbox searches observe in-place contact, source, phone and tag edits without sharing entries by id',()=>{
 const row={id:1,name:'José',phone:'55119999',lead_source:{name:'Indicação'},tags:['Reunião']},other={id:1,name:'Outra organização'};
 assert.equal(filterInboxConversations([row],{query:'jose'}).length,1);row.name='Márcia';assert.equal(filterInboxConversations([row],{query:'jose'}).length,0);assert.equal(filterInboxConversations([row],{query:'marcia'}).length,1);
 row.lead_source.name='Rádio';row.tags.push('Proposta');row.phone='55618888';row.whatsapp_profile_name='Bênção';for(const query of ['radio','proposta','61 8888','bencao'])assert.equal(filterInboxConversations([row],{query}).length,1,query);
 assert.equal(filterInboxConversations([other],{query:'marcia'}).length,0);assert.equal(filterInboxConversations([other],{query:'organizacao'}).length,1);
});
test('empty searches and structural exclusions avoid building a full search string while preserving folder semantics',()=>{
 const row={id:1,unread_count:0,tags:['Azul'],lead_source_id:4,funnel_positions:[{stage_id:10,pipeline_id:2}],inbox_preferences:{}};Object.defineProperty(row,'last_message',{get(){assert.fail('No text index is needed without a query or after a structural exclusion');}});
 assert.deepEqual(filterInboxConversations([row],{}),[row]);assert.deepEqual(filterInboxConversations([row],{query:'invisível',unread:true}),[]);assert.deepEqual(filterInboxConversations([row],{tag:'stage:10',tags:['Azul'],origin:4}),[row]);
 const rows=[{id:1,last_message_id:10,inbox_preferences:{}},{id:2,last_message_id:10,inbox_preferences:{archived:true}},{id:3,last_message_id:10,inbox_preferences:{favorite:true}},{id:4,last_message_id:10,inbox_preferences:{deleted_before:10}},{id:5,last_message_id:11,inbox_preferences:{deleted_before:10}}];
 const ids=options=>filterInboxConversations(rows,options).map(item=>item.id);assert.deepEqual(ids({}),[1,3,5]);assert.deepEqual(ids({folder:'archived'}),[2]);assert.deepEqual(ids({folder:'favorites'}),[3]);assert.deepEqual(ids({folder:'hidden'}),[4]);
});
