import test from 'node:test';
import assert from 'node:assert/strict';
import {dealBusinessName} from '../public/assets/deal-lead-fields.js';
test('business cards retain custom opportunity titles while historical WhatsApp-generated names use the current person',()=>{
 const person={contact_name:'Javier Alejandro',whatsapp_profile_name:'Javier do WhatsApp',phone:'+5511999900000'};
 assert.equal(dealBusinessName({...person,title:'Javier Alejandro · WhatsApp'}),'Javier do WhatsApp');
 assert.equal(dealBusinessName({...person,title:'  javier   alejandro • WHATSAPP  '}),'Javier do WhatsApp');
 assert.equal(dealBusinessName({...person,title:'Novo contato · WhatsApp'}),'Javier do WhatsApp');
 for(const title of ['Orçamento residencial','Plano anual · WhatsApp','WhatsApp comercial','A'.repeat(180)])assert.equal(dealBusinessName({...person,title}),title);
 assert.equal(dealBusinessName({...person,title:''}),'Javier do WhatsApp');
 assert.equal(dealBusinessName({title:'~ · WhatsApp',contact_name:'~',phone:'+5511999900000'}),'+5511999900000');
});
