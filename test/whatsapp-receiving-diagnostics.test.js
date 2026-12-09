import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareWhatsAppReceivingDiagnostics} from '../src/whatsapp-receiving-diagnostics.js';

function fixture(overrides={}){
 const calls=[],phone='627160433820183',waba='12345678',app='98765432',token='synthetic-private-provider-token',secret='synthetic-private-app-secret',hook='a'.repeat(32);
 const number={phoneNumberId:phone,businessAccountId:waba,appId:app,appSecret:secret,accessToken:token,displayPhoneNumber:'+55 61 8160-8476',webhooksSubscribed:true,apiVersion:'v26.0'};
 let config={...number,numbers:[number]};
 const options={companies:[{id:7,name:'Produtora Mais Tração',status:'active'},{id:8,name:'Private Other Organization',status:'active'}],configFor:(id,requested)=>{assert.equal(id,7);if(requested)assert.equal(requested,phone);return structuredClone(config);},ownAppFor:id=>{assert.equal(id,7);return {appId:app,appSecret:secret,hookId:hook};},configPresentFor:()=>true,ownerFor:ids=>{assert.equal(ids.phoneNumberId,phone);assert.equal(ids.businessAccountId,waba);return 7;},latestReceiptFor:(id,requested)=>{assert.equal(id,7);assert.equal(requested,phone);return {last_received_at:'2026-12-09 19:10:01'};},publicUrl:'https://atenva.com.br',allowedOrigins:['https://mais-tracao-atenva.vercel.app'],fetchImpl:async(input,init)=>{
  const url=new URL(input);assert.equal(url.hostname,'graph.facebook.com');assert.equal(init.method,'GET');assert.equal(init.redirect,'error');assert.ok(init.signal instanceof AbortSignal);calls.push({input,init});
  if(url.pathname===`/v26.0/${waba}/phone_numbers`)return Response.json({data:[{id:phone}]});
  if(url.pathname===`/v26.0/${waba}/subscribed_apps`)return Response.json({data:[{whatsapp_business_api_data:{id:app},override_callback_uri:`https://atenva.com.br/api/webhooks/meta-client/${hook}/whatsapp`}]});
  assert.equal(url.pathname,`/v26.0/${app}/subscriptions`);assert.equal(init.headers.Authorization,`Bearer ${app}|${secret}`);
  return Response.json({data:[{object:'whatsapp_business_account',active:true,fields:[{name:'messages'}],callback_url:'https://mais-tracao-atenva.vercel.app/api/webhooks/whatsapp'}]});
 },...overrides};
 return {options,calls,phone,waba,app,token,secret,hook,set config(value){config=value;},get config(){return config;}};
}

test('inspects only the exact organization with detached GETs and emits sanitized operational facts',async()=>{
 const f=fixture(),prepared=prepareWhatsAppReceivingDiagnostics(f.options);assert.equal(f.calls.length,0);assert.equal(prepared.count,1);
 const result=await prepared.execute();prepared.validate();assert.equal(f.calls.length,3);
 assert.deepEqual(result[0],{company_id:7,organization_active:true,configuration_present:true,number_tail:'8476',credentials_present:true,app_credentials_present:true,subscription_recorded:true,number_owner_matches:true,last_received_at:'2026-12-09T19:10:01.000Z',token_expired:null,phone_in_waba:true,app_subscribed:true,override_callback_matches:true,app_subscription_active:true,app_messages_enabled:true,app_callback_matches:true,checks:[{check:'waba_numbers',http_status:200,meta_code:null,meta_subcode:null},{check:'waba_apps',http_status:200,meta_code:null,meta_subcode:null},{check:'app_subscription',http_status:200,meta_code:null,meta_subcode:null}]});
 const serialized=JSON.stringify([prepared,result]);for(const forbidden of [f.token,f.secret,f.phone,f.waba,f.app,f.hook,'Private Other','callback_url','Authorization'])assert.ok(!serialized.includes(forbidden),forbidden);
});

test('no target or an ambiguous organization cannot fall back to another company',()=>{
 for(const companies of [[{id:8,name:'Other'}],[{id:7,name:'Produtora Mais Tração'},{id:9,name:' PRODUTORA MAIS TRACAO '}]]){
  const f=fixture({companies});assert.throws(()=>prepareWhatsAppReceivingDiagnostics(f.options),error=>/^WHATSAPP_DIAGNOSTIC_(NO_TARGET|AMBIGUOUS_TARGET)$/.test(error.code));assert.equal(f.calls.length,0);
 }
});

test('provider errors and partial pages stay unknown without leaking provider messages or arbitrary payloads',async()=>{
 const raw='private token callback https://example.invalid/secret';
 const f=fixture({fetchImpl:async url=>String(url).includes('/phone_numbers')?Response.json({data:[{id:'unrelated'}],paging:{next:raw}}):String(url).endsWith('/subscriptions')?Response.json({data:[],paging:{next:raw}}):Response.json({error:{code:190,error_subcode:463,message:raw,access_token:raw}},{status:400})});
 const [result]=await prepareWhatsAppReceivingDiagnostics(f.options).execute();assert.equal(result.phone_in_waba,null);assert.equal(result.app_subscribed,null);assert.equal(result.app_subscription_active,null);assert.equal(result.app_callback_matches,null);assert.equal(result.checks.find(check=>check.check==='waba_apps').meta_code,190);assert.ok(!JSON.stringify(result).includes(raw));
});

test('missing numbers distinguish absent configuration from an unreadable stored record without calling Meta',async()=>{
 for(const present of [false,true]){
  const f=fixture({configPresentFor:()=>present});f.config={numbers:[],apiVersion:'v26.0'};
  const prepared=prepareWhatsAppReceivingDiagnostics(f.options);assert.deepEqual(await prepared.execute(),[{company_id:7,organization_active:true,configuration_present:present,numbers_count:0,diagnostic:'no_configured_numbers'}]);assert.equal(f.calls.length,0);prepared.validate();
 }
});

test('changed credentials invalidate the result before it may be logged',async()=>{
 const f=fixture(),prepared=prepareWhatsAppReceivingDiagnostics(f.options);await prepared.execute();f.config={...f.config,accessToken:'changed',numbers:[{...f.config.numbers[0],accessToken:'changed'}]};assert.throws(()=>prepared.validate(),error=>error.code==='WHATSAPP_DIAGNOSTIC_CHANNEL_CHANGED');
});

test('a callback outside the verified deployment aliases is reported only as a boolean mismatch',async()=>{
 const target='https://foreign.invalid/private-token/path';const f=fixture({fetchImpl:async url=>String(url).includes('/phone_numbers')?Response.json({data:[{id:'627160433820183'}]}):String(url).endsWith('/subscriptions')?Response.json({data:[{object:'whatsapp_business_account',active:true,fields:['messages'],callback_url:target}]}):Response.json({data:[{whatsapp_business_api_data:{id:'98765432'},override_callback_uri:target}]})});
 const [result]=await prepareWhatsAppReceivingDiagnostics(f.options).execute();assert.equal(result.app_callback_matches,false);assert.equal(result.override_callback_matches,false);assert.ok(!JSON.stringify(result).includes(target));
});

test('a company with more than five configured numbers is rejected before provider work',()=>{
 const f=fixture();f.config={...f.config,numbers:Array.from({length:6},(_,index)=>({...f.config.numbers[0],phoneNumberId:String(10000000+index)}))};assert.throws(()=>prepareWhatsAppReceivingDiagnostics(f.options),error=>error.code==='WHATSAPP_DIAGNOSTIC_TOO_MANY_NUMBERS');assert.equal(f.calls.length,0);
});

test('suspended and expired trial organizations never call the provider',async()=>{
 for(const state of [{status:'suspended'},{status:'trial',trial_ends_at:'2026-01-01T00:00:00Z'}]){
  const f=fixture({companies:[{id:7,name:'Produtora Mais Tração',...state}],now:()=>Date.parse('2026-12-09T20:00:00Z')});const prepared=prepareWhatsAppReceivingDiagnostics(f.options),rows=await prepared.execute();assert.equal(rows[0].organization_active,false);assert.equal(rows[0].diagnostic,'organization_inactive');assert.equal(f.calls.length,0);
 }
});

test('the deadline aborts outstanding provider reads and emits only unknown states',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const f=fixture({fetchImpl:(_url,options)=>new Promise((_resolve,reject)=>{options.signal.addEventListener('abort',()=>reject(Error('synthetic secret must not be logged')),{once:true});})});
 const pending=prepareWhatsAppReceivingDiagnostics(f.options).execute();t.mock.timers.tick(11_000);
 const [result]=await pending;assert.equal(result.phone_in_waba,null);assert.equal(result.app_subscribed,null);assert.equal(result.app_subscription_active,null);assert.ok(result.checks.every(check=>check.http_status===null));assert.ok(!JSON.stringify(result).includes('synthetic secret'));
});
