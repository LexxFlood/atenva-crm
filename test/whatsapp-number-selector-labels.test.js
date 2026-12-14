import test from 'node:test';
import assert from 'node:assert/strict';
import {whatsAppOnboardingView} from '../public/whatsapp-onboarding.js';
import {renderChatbotsWorkspace} from '../public/assets/chatbots-workspace.js';

const numbers=[
 {phone_number_id:'111',friendly_name:'Vendas & orçamento',display_phone_number:'+55 61 98160-0001',verified_name:'Empresa oficial',active:true},
 {phone_number_id:'222',friendly_name:'Suporte <script>unsafe</script>',display_phone_number:'+55 61 98160-0002',verified_name:'Empresa oficial',active:false}
];

test('the actual WhatsApp sender picker makes each CRM name primary while retaining number identity and provider name',()=>{
 const {html}=whatsAppOnboardingView({connected:true,whatsapp_numbers:numbers});
 assert.match(html,/<button[^>]*data-whatsapp-number="111"[^>]*class="active"><span><b>Vendas &amp; orçamento<\/b><small>\+55 61 98160-0001 · Empresa oficial<\/small>/);
 assert.match(html,/<button[^>]*data-whatsapp-number="222"[^>]*class=""><span><b>Suporte &lt;script&gt;unsafe&lt;\/script&gt;<\/b><small>\+55 61 98160-0002 · Empresa oficial<\/small>/);
 assert.match(html,/Número de envio/);assert.match(html,/Usar para enviar/);assert.doesNotMatch(html,/<script>/);
});

test('the real chatbot catalog displays the matching number name, phone and provider without changing its stored binding',async()=>{
 const calls=[],listeners=new Map(),root={isConnected:true,innerHTML:'',addEventListener(name,fn){listeners.set(name,fn);},removeEventListener(name){listeners.delete(name);},querySelector(){return null;}};
 const bots=[{id:1,name:'Comercial',phone_number_id:'111',pipeline_id:10,enabled:true},{id:2,name:'Pós-venda',phone_number_id:'222',pipeline_id:10,enabled:false}];
 const before=JSON.stringify({bots,numbers});
 const controller=await renderChatbotsWorkspace(root,{api:async(path,options)=>{calls.push({path,options});assert.equal(path,'/api/chatbots');return {bots,numbers,pipelines:[{id:10,name:'Comercial'}]};},isCurrent:()=>true,canEdit:false});
 assert.match(root.innerHTML,/<small>Vendas &amp; orçamento · \+55 61 98160-0001 · Empresa oficial<\/small>/);
 assert.match(root.innerHTML,/<small>Suporte &lt;script&gt;unsafe&lt;\/script&gt; · \+55 61 98160-0002 · Empresa oficial<\/small>/);
 assert.doesNotMatch(root.innerHTML,/<script>/);assert.equal(calls.length,1);assert.equal(calls[0].options.method,undefined);assert.equal(JSON.stringify({bots,numbers}),before);
 controller.destroy();assert.equal(listeners.size,0);
});
