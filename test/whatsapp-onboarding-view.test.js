import test from 'node:test';
import assert from 'node:assert/strict';
import {whatsAppOnboardingView} from '../public/whatsapp-onboarding.js';

test('cliente sem API recebe cadastro incorporado sem formulário de credenciais',()=>{
  const view=whatsAppOnboardingView({oauth:{embedded_signup_configured:true,embedded_signup_production_ready:true}});
  assert.equal(view.canLaunchSignup,true);
  assert.match(view.html,/Conectar com Facebook/);
  assert.match(view.html,/não precisa criar aplicativo nem copiar tokens/);
  assert.doesNotMatch(view.html,/<input|disabled|name="access_token"/);
});

test('cadastro não liberado não simula aprovação; somente Master testa o app',()=>{
  const status={oauth:{embedded_signup_configured:true,embedded_signup_production_ready:false}};
  assert.equal(whatsAppOnboardingView(status).canLaunchSignup,false);
  assert.match(whatsAppOnboardingView(status).html,/disabled/);
  assert.equal(whatsAppOnboardingView(status,{isMaster:true}).canLaunchSignup,true);
  assert.equal(whatsAppOnboardingView({},{isMaster:true}).canLaunchSignup,false);
});

test('cadastro preserva números vinculados e escapa dados recebidos da integração',()=>{
  const view=whatsAppOnboardingView({connected:true,whatsapp_numbers:[{phone_number_id:'123" onclick="evil()',verified_name:'<script>bad</script>',active:true}]});
  assert.match(view.html,/1 número\(s\) vinculado\(s\)/);
  assert.match(view.html,/Número de envio/);
  assert.doesNotMatch(view.html,/<script>|" onclick="evil/);
});

test('provedor habilitado libera cliente sem app próprio; credenciais isoladas não declaram aprovação',()=>{
  const pending={whatsapp_onboarding:{provider:'ycloud',configured:true,onboarding_available:false}};
  assert.equal(whatsAppOnboardingView(pending).canLaunchSignup,false);
  assert.equal(whatsAppOnboardingView(pending,{isMaster:true}).canLaunchSignup,true);
  assert.match(whatsAppOnboardingView(pending,{isMaster:true}).html,/Verificar liberação do provedor/);
  const active={whatsapp_onboarding:{provider:'ycloud',configured:true,onboarding_available:true}};
  assert.equal(whatsAppOnboardingView(active).canLaunchSignup,true);
  assert.doesNotMatch(whatsAppOnboardingView(active).html,/disabled|Testar cadastro|Aguardando liberação/);
});

test('conta própria conectada atualiza números sem tentar cadastro de parceiro',()=>{
 const status={connected:true,whatsapp_onboarding:{provider:'ycloud',configured:true,account_connected:true,onboarding_available:false},whatsapp_numbers:[{phone_number_id:'1',verified_name:'Teste',active:true}]};
 for(const isMaster of [false,true]){
   const view=whatsAppOnboardingView(status,{isMaster});
   assert.equal(view.canLaunchSignup,false);
   assert.match(view.html,/id="sync-whatsapp-ycloud"/);
   assert.match(view.html,/Número de envio/);
   assert.doesNotMatch(view.html,/connect-whatsapp-official|Verificar liberação|Aguardando liberação|Entre com o Facebook/);
 }
});
test('credencial própria sem número conectado oferece recuperação sem declarar conexão',()=>{
 const view=whatsAppOnboardingView({connected:false,whatsapp_onboarding:{provider:'ycloud',account_connected:true}});
 assert.match(view.html,/Atualizar conexão/);
 assert.match(view.html,/Sincronizar números/);
 assert.doesNotMatch(view.html,/<strong>WhatsApp conectado/);
});
