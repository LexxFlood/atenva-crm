import test from 'node:test';
import assert from 'node:assert/strict';
import {inboxBusinessPill,contactBusinessFields,inboxBusinessPayload,inboxBusinessName,inboxBusinessStageOptions} from '../public/assets/inbox-business.js';

test('conversation-only rows keep three shared edit buttons while business markers remain neutral',()=>{
 for(const [type,label] of [['prospect','Prospect'],['customer','Cliente'],['staff','Colaborador'],['employee','Colaborador'],['partner','Parceiro'],['other','Outros'],['supplier','Outros']]){
  const item={id:7,name:'Contato',commercial_type:type,business_deal_id:99,business:{title:'Negócio antigo'},lead_temperature:'hot',lead_source:{name:'Google Ads',color:'#cc1111'}};
  const markup=inboxBusinessPill(item);
  assert.match(markup,new RegExp(label));assert.equal((markup.match(/data-edit-business="7"/g)||[]).length,3);assert.match(markup,/inbox-origin-pill is-unavailable/);assert.match(markup,/inbox-intent-button is-unavailable/);assert.match(markup,/Intenção do negócio de Contato: Indisponível/);assert.doesNotMatch(markup,/Google Ads|Negócio antigo|#2e8b57|Criar|Crie/);assert.equal(contactBusinessFields(item),'');
 }
});
test('only leads keep eligible business origin and intention controls',()=>{
 for(const type of ['lead']){
  const item={id:7,name:'Contato',commercial_type:type,business_deal_id:99,business:{title:'Negócio permitido',pipeline_name:'Funil',stage_name:'Etapa'},lead_temperature:'warm',lead_source:{name:'Site',color:'#ccaa11'}};
  const markup=inboxBusinessPill(item);assert.equal((markup.match(/data-edit-business="7"/g)||[]).length,3);assert.match(markup,/inbox-contact-type/);assert.match(markup,/Site/);assert.ok(markup.indexOf('class="inbox-origin-pill')<markup.indexOf('class="inbox-contact-type'));assert.ok(markup.indexOf('class="inbox-contact-type')<markup.indexOf('class="inbox-intent-button'));assert.match(contactBusinessFields(item),/Negócio permitido/);
 }
});

test('the shared panel sends type-only changes without selecting an arbitrary business',()=>{
 const deals=[{id:9,workflow_uuid:'first',lead_source_id:3},{id:10,workflow_uuid:'second',lead_source_id:4}];
 assert.deepEqual(inboxBusinessPayload({deals:[]},{commercial_type:'staff'}),{commercial_type:'staff'});
 assert.deepEqual(inboxBusinessPayload({deals:[],contact:{commercial_type:'partner'}},{commercial_type:'staff'}),{commercial_type:'staff',expected_contact_type:'partner'});
 assert.deepEqual(inboxBusinessPayload({deals},{commercial_type:'prospect',deal_id:''}),{commercial_type:'prospect'});
 assert.deepEqual(inboxBusinessPayload({deals,contact:{commercial_type:'lead'}},{commercial_type:'customer',deal_id:''}),{commercial_type:'customer',expected_contact_type:'lead'});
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

test('stage changes target the explicit business and retain its workflow and stale-edit guards',()=>{
 const context={contact:{commercial_type:'lead'},deals:[{id:9,stage_id:3,pipeline_id:1,workflow_uuid:'first',workflow_version:4,updated_at:'2026-11-23T12:00:00.000Z'},{id:10,stage_id:5,pipeline_id:2,workflow_uuid:'second',workflow_version:2}],stages:[{id:3,pipeline_id:1},{id:5,pipeline_id:1},{id:6,pipeline_id:2}]};
 const values={commercial_type:'lead',deal_id:'9',deal_title:'Nome atualizado',stage_id:'5',lead_source_id:'2',lead_temperature:'warm'},payload=inboxBusinessPayload(context,values);
 assert.deepEqual(payload,{commercial_type:'lead',expected_contact_type:'lead',deal_title:'Nome atualizado',deal_id:9,expected_deal_uuid:'first',expected_deal_updated_at:'2026-11-23T12:00:00.000Z',lead_source_id:2,lead_temperature:'warm',stage_id:5,expected_version:'first:4'});assert.equal(context.deals[1].stage_id,5);assert.equal(payload.pipeline_id,undefined);
 const unchanged=inboxBusinessPayload(context,{...values,stage_id:'3'});assert.equal(unchanged.stage_id,undefined);assert.equal(unchanged.expected_version,undefined);
 for(const stage_id of ['', '0', '5.5', '6', '99'])assert.throws(()=>inboxBusinessPayload(context,{...values,stage_id}),/etapa disponível/);
 assert.throws(()=>inboxBusinessPayload(context,{...values,commercial_type:'prospect'}),/Salve o tipo do contato/);
 assert.throws(()=>inboxBusinessPayload({...context,deals:[]},{commercial_type:'lead',stage_id:'5'}),/Selecione um negócio/);
 assert.throws(()=>inboxBusinessPayload({...context,deals:[{...context.deals[0],workflow_version:undefined}]},values),/Atualize os dados/);
});

test('stage choices keep pipeline grouping, actual labels and current placement without inventing options',()=>{
 const deal={stage_id:3,pipeline_id:1,pipeline_name:'Comercial',stage_name:'Entrada'},stages=[{id:3,pipeline_id:1,pipeline_name:'Comercial',name:'Entrada'},{id:4,pipeline_id:1,pipeline_name:'Comercial',name:'Proposta <nova>'},{id:5,pipeline_id:2,pipeline_name:'Renovação & Suporte',name:'Análise'}];
 const markup=inboxBusinessStageOptions(stages,deal);assert.equal((markup.match(/<optgroup/g)||[]).length,1);assert.equal((markup.match(/<option /g)||[]).length,2);assert.match(markup,/<option value="3" selected>Comercial — Entrada/);assert.doesNotMatch(markup,/Renovação|value="5"/);assert.match(markup,/Proposta &lt;nova&gt;/);assert.doesNotMatch(markup,/value="99"/);
 assert.match(inboxBusinessStageOptions(stages.slice(2),deal),/<option value="3" selected>Comercial — Entrada/);assert.equal(inboxBusinessStageOptions([],null),'');assert.equal(stages.length,3);
});

test('compact inbox cards keep the contact type action and group the business details',()=>{
 const item={id:7,name:'Marina',commercial_type:'lead',business_deal_id:3,business:{title:'Projeto & empresa',pipeline_name:'Vendas',stage_name:'Proposta'}};
 const row=inboxBusinessPill(item,{compact:true});
 assert.equal((row.match(/data-edit-business="7"/g)||[]).length,1);
 assert.match(row,/inbox-contact-type/);
 assert.doesNotMatch(row,/inbox-origin-pill|inbox-intent-button/);
 const details=contactBusinessFields(item,{compact:true});
 assert.match(details,/Projeto &amp; empresa/);
 assert.match(details,/Vendas · Proposta/);
 assert.match(details,/<summary>Dados do negócio<\/summary>/);
});
