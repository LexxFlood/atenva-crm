import test from 'node:test';
import assert from 'node:assert/strict';
import {inboxBusinessPill,contactBusinessFields} from '../public/assets/inbox-business.js';

test('conversation-only classifications have a readable type and no stale business controls',()=>{
 for(const [type,label] of [['staff','Colaborador'],['employee','Colaborador'],['partner','Parceiro'],['other','Outros'],['supplier','Outros']]){
  const item={id:7,name:'Contato',commercial_type:type,business_deal_id:99,business:{title:'Negócio antigo'},lead_temperature:'hot',lead_source:{name:'Google Ads',color:'#cc1111'}};
  const markup=inboxBusinessPill(item);
  assert.match(markup,new RegExp(label));assert.doesNotMatch(markup,/data-edit-business|button|Google Ads|Intenção|Criar|Crie/);assert.equal(contactBusinessFields(item),'');
 }
});
test('lead, prospect and customer keep their permitted business origin and intention controls',()=>{
 for(const type of ['lead','prospect','customer']){
  const item={id:7,name:'Contato',commercial_type:type,business_deal_id:99,business:{title:'Negócio permitido',pipeline_name:'Funil',stage_name:'Etapa'},lead_temperature:'warm',lead_source:{name:'Site',color:'#ccaa11'}};
  assert.match(inboxBusinessPill(item),/data-edit-business="7"/);assert.match(contactBusinessFields(item),/Negócio permitido/);
 }
});
