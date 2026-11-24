import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const app=readFileSync(new URL('../public/assets/integrations-workspace.js',import.meta.url),'utf8');
function runtime(){
  const listeners=new Set(),timers=new Map(),scripts=[];let sequence=0;
  const window={addEventListener:(name,callback)=>listeners.add(callback),removeEventListener:(name,callback)=>listeners.delete(callback)};
  const document={head:{append:script=>scripts.push(script)},createElement:()=>({remove(){}}),querySelector:()=>scripts.at(-1)};
  const globals={window,document,URL,Promise,Error,JSON,setTimeout:callback=>{const id=++sequence;timers.set(id,callback);return id;},clearTimeout:id=>timers.delete(id)};
  const sdk=app.slice(app.indexOf('function loadFacebookSdk('),app.indexOf('function chooseWhatsAppOnboardingMode('));
  const signup=app.slice(app.indexOf('function embeddedSignupResult('),app.indexOf('function installOfficialWhatsAppConnect('));
  const functions=runInNewContext(`let facebookSdkPromise=null;${sdk}\n${signup}\n({loadFacebookSdk,embeddedSignupResult})`,globals);
  return {functions,window,listeners,timers,scripts};
}

test('login Meta pode tentar novamente depois de bloqueio do SDK',async()=>{
  const r=runtime();const first=r.functions.loadFacebookSdk('app','v26.0');r.scripts[0].onerror();
  await assert.rejects(first,/carregar/);
  const second=r.functions.loadFacebookSdk('app','v26.0');assert.notEqual(second,first);assert.equal(r.scripts.length,2);
  let initialized=false;r.window.FB={init:()=>{initialized=true;}};r.window.fbAsyncInit();
  assert.equal(await second,r.window.FB);assert.equal(initialized,true);assert.equal(r.timers.size,0);
});

test('Embedded Signup combina código e evento confiável em qualquer ordem e remove listeners',async()=>{
  for(const codeFirst of [true,false]){
    const r=runtime();let authorize;let options;
    const result=r.functions.embeddedSignupResult({login:(callback,input)=>{authorize=callback;options=input;}},'config','coexistence');
    const listener=[...r.listeners][0];
    listener({origin:'https://facebook.com.attacker.test',data:{type:'WA_EMBEDDED_SIGNUP',event:'FINISH',data:{waba_id:'wrong'}}});
    if(codeFirst)authorize({authResponse:{code:'temporary-code'}});
    listener({origin:'https://www.facebook.com',data:JSON.stringify({type:'WA_EMBEDDED_SIGNUP',event:'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING',data:{waba_id:'44',phone_number_id:'55'}})});
    if(!codeFirst)authorize({authResponse:{code:'temporary-code'}});
    const connection=await result;
    assert.equal(connection.code,'temporary-code');assert.equal(connection.waba_id,'44');assert.equal(connection.onboarding_type,'coexistence');
    assert.equal(options.extras.featureType,'whatsapp_business_app_onboarding');assert.equal(r.listeners.size,0);assert.equal(r.timers.size,0);
  }
});

test('erro ao abrir popup não deixa listener e timeout pendurados',async()=>{
  const r=runtime();await assert.rejects(r.functions.embeddedSignupResult({login:()=>{throw new Error('popup blocked');}},'config'),/popup blocked/);
  assert.equal(r.listeners.size,0);assert.equal(r.timers.size,0);
});


test('SDK já carregado usa a identidade WhatsApp em vez do aplicativo anterior',async()=>{
  const r=runtime(),inits=[];r.window.FB={init:options=>inits.push(options)};
  assert.equal(await r.functions.loadFacebookSdk('whatsapp-app','v26.0'),r.window.FB);
  assert.equal(inits[0].appId,'whatsapp-app');assert.equal(inits[0].version,'v26.0');assert.equal(r.scripts.length,0);
});
