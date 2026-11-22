import test from 'node:test';
import assert from 'node:assert/strict';
import {inboxBusinessPill,contactBusinessFields,inboxBusinessPayload} from '../public/assets/inbox-business.js';

test('conversation-only rows keep three shared edit buttons while business markers remain neutral',()=>{
 for(const [type,label] of [['staff','Colaborador'],['employee','Colaborador'],['partner','Parceiro'],['other','Outros'],['supplier','Outros']]){
  const item={id:7,name:'Contato',commercial_type:type,business_deal_id:99,business:{title:'Negócio antigo'},lead_temperature:'hot',lead_source:{name:'Google Ads',color:'#cc1111'}};
  const markup=inboxBusinessPill(item);
  assert.match(markup,new RegExp(label));assert.equal((markup.match(/data-edit-business="7"/g)||[]).length,3);assert.match(markup,/inbox-origin-pill is-unavailable/);assert.match(markup,/inbox-intent-button is-unavailable/);assert.match(markup,/Intenção do negócio de Contato: Indisponível/);assert.doesNotMatch(markup,/Google Ads|Negócio antigo|#2e8b57|Criar|Crie/);assert.equal(contactBusinessFields(item),'');
 }
});
test('lead, prospect and customer keep their permitted business origin and intention controls',()=>{
 for(const type of ['lead','prospect','customer']){
  const item={id:7,name:'Contato',commercial_type:type,business_deal_id:99,business:{title:'Negócio permitido',pipeline_name:'Funil',stage_name:'Etapa'},lead_temperature:'warm',lead_source:{name:'Site',color:'#ccaa11'}};
  const markup=inboxBusinessPill(item);assert.equal((markup.match(/data-edit-business="7"/g)||[]).length,3);assert.match(markup,/inbox-contact-type/);assert.match(markup,/Site/);assert.ok(markup.indexOf('class="inbox-origin-pill')<markup.indexOf('class="inbox-contact-type'));assert.ok(markup.indexOf('class="inbox-contact-type')<markup.indexOf('class="inbox-intent-button'));assert.match(contactBusinessFields(item),/Negócio permitido/);
 }
});

test('the shared panel sends type-only changes without selecting an arbitrary business',()=>{
 const deals=[{id:9,workflow_uuid:'first',lead_source_id:3},{id:10,workflow_uuid:'second',lead_source_id:4}];
 assert.deepEqual(inboxBusinessPayload({deals:[]},{commercial_type:'staff'}),{commercial_type:'staff'});
 assert.deepEqual(inboxBusinessPayload({deals:[],contact:{commercial_type:'partner'}},{commercial_type:'staff'}),{commercial_type:'staff',expected_contact_type:'partner'});
 assert.deepEqual(inboxBusinessPayload({deals},{commercial_type:'prospect',deal_id:''}),{commercial_type:'prospect'});
 assert.throws(()=>inboxBusinessPayload({deals,contact:{commercial_type:'lead'}},{commercial_type:'customer',deal_id:''}),/Selecione o negócio/);
 assert.deepEqual(inboxBusinessPayload({deals},{commercial_type:'customer',deal_id:'10',lead_source_id:'4',lead_temperature:'warm'}),{commercial_type:'customer',deal_id:10,expected_deal_uuid:'second',lead_source_id:4,lead_temperature:'warm'});
 assert.equal(deals[0].lead_source_id,3);assert.throws(()=>inboxBusinessPayload({deals},{commercial_type:'invalid'}),/tipo de contato/);assert.throws(()=>inboxBusinessPayload({deals},{commercial_type:'lead',deal_id:'99'}),/negócio disponível/);
});

test('business names update only the explicit business, with no funnel or stage mutation',()=>{
 const context={contact:{commercial_type:'lead'},deals:[{id:9,title:'Original',workflow_uuid:'first',updated_at:'2026-11-22T20:00:00.000Z'},{id:10,title:'Outro negócio',workflow_uuid:'second'}]};
 const payload=inboxBusinessPayload(context,{commercial_type:'lead',deal_id:'9',deal_title:'  Proposta ACME  ',lead_source_id:'3',lead_temperature:'hot'});
 assert.deepEqual(payload,{commercial_type:'lead',expected_contact_type:'lead',deal_title:'Proposta ACME',deal_id:9,expected_deal_uuid:'first',expected_deal_updated_at:'2026-11-22T20:00:00.000Z',lead_source_id:3,lead_temperature:'hot'});assert.equal(context.deals[1].title,'Outro negócio');assert.equal(payload.stage_id,undefined);assert.equal(payload.pipeline_id,undefined);
 for(const deal_title of ['', '  ', 'A'.repeat(181)])assert.throws(()=>inboxBusinessPayload(context,{commercial_type:'lead',deal_id:'9',deal_title}),/180 caracteres/);
 assert.throws(()=>inboxBusinessPayload(context,{commercial_type:'lead',deal_title:'Nome sem negócio'}),/Selecione um negócio/);
});

test('business summary uses the actual business owner and the shared intention labels',()=>{
 const item={id:7,commercial_type:'lead',lead_temperature:'hot',business:{id:9,title:'Negócio',pipeline_name:'Comercial',stage_name:'Entrada',owner_name:'Ana <Equipe>'}};
 assert.match(contactBusinessFields(item),/Responsável pelo negócio/);assert.match(contactBusinessFields(item),/Ana &lt;Equipe&gt;/);assert.match(contactBusinessFields(item),/>Alta</);assert.match(contactBusinessFields({...item,business:{...item.business,owner_name:null}}),/Sem responsável/);
});
