import test from 'node:test';
import assert from 'node:assert/strict';
import {inboxBusinessPill,contactBusinessFields,inboxBusinessPayload,inboxBusinessName} from '../public/assets/inbox-business.js';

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

test('names default to WhatsApp without overriding a customized business title or using an archived business',()=>{
 const contact={name:'Nome antigo',whatsapp_profile_name:'Nome atual do WhatsApp',phone:'+5511999990000',preferred_deal_title:null};
 assert.equal(inboxBusinessName(contact),'Nome atual do WhatsApp');assert.equal(inboxBusinessName({...contact,preferred_deal_title:'Minha personalização'}),'Minha personalização');assert.equal(inboxBusinessName({...contact,whatsapp_profile_name:'~'}),'Nome antigo');assert.equal(inboxBusinessName({...contact,whatsapp_profile_name:'~',name:'~'}),'+5511999990000');assert.equal(inboxBusinessName({name:'~',phone:'manual:fixture-123'}),'Contato sem nome');
 assert.equal(inboxBusinessName({...contact,preferred_deal_title:'Outro rascunho'},{title:'Projeto personalizado'}),'Projeto personalizado');assert.equal(inboxBusinessName(contact,{title:'Nome antigo · WhatsApp'}),'Nome atual do WhatsApp');
 assert.equal(inboxBusinessName({whatsapp_profile_name:'Novo contato',name:'Contato sem nome',phone:'google-lead:1:123'}),'Contato sem nome');assert.equal(inboxBusinessName({name:'Novo contato',phone:'+5511999990000'}),'+5511999990000');
});

test('a contact without an eligible business can save its preferred name without creating or choosing a business',()=>{
 const context={contact:{commercial_type:'other',updated_at:'2026-11-23T10:00:00.000Z'},deals:[]};
 const payload=inboxBusinessPayload(context,{commercial_type:'other',deal_title:'  Nome personalizado  '});
 assert.deepEqual(payload,{commercial_type:'other',expected_contact_type:'other',deal_title:'Nome personalizado',expected_contact_updated_at:'2026-11-23T10:00:00.000Z'});for(const key of ['deal_id','expected_deal_uuid','expected_deal_updated_at','lead_source_id','lead_temperature','stage_id','pipeline_id'])assert.equal(payload[key],undefined);
 for(const deal_title of ['', ' ', 'A'.repeat(181)])assert.throws(()=>inboxBusinessPayload(context,{commercial_type:'other',deal_title}),/180 caracteres/);
});
