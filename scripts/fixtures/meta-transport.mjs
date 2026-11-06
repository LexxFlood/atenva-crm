// Test-only transport. Loaded explicitly by verify-optimization.mjs --whatsapp.
// It never connects to Meta or sends messages to a real phone number.
import { randomUUID } from 'node:crypto';
const realFetch=globalThis.fetch;
const json=value=>new Response(JSON.stringify(value),{status:200,headers:{'content-type':'application/json'}});
globalThis.fetch=async(address,options={})=>{
  const url=new URL(address);
  if(url.hostname!=='graph.facebook.com')return realFetch(address,options);
  const body=options.body instanceof URLSearchParams?Object.fromEntries(options.body):options.body?JSON.parse(options.body):null;
  if(url.pathname.endsWith('/debug_token'))return json({data:{is_valid:true,app_id:'123456',scopes:['whatsapp_business_management','whatsapp_business_messaging'],expires_at:0}});
  if(url.pathname.endsWith('/440001/phone_numbers'))return json({data:[{id:'550001',display_phone_number:'+55 61 99999-0001',verified_name:'Conta oficial de teste'}]});
  if(url.pathname.endsWith('/123456/subscriptions')&&!body)return json({data:[]});
  if((url.pathname.endsWith('/subscriptions')&&body)||(url.pathname.endsWith('/subscribed_apps')&&body)){
    const callback=new URL(body.callback_url||body.override_callback_uri);
    callback.searchParams.set('hub.mode','subscribe');callback.searchParams.set('hub.verify_token',body.verify_token);callback.searchParams.set('hub.challenge','fixture-challenge');
    const challenge=await realFetch(callback,{signal:AbortSignal.timeout(5000)});
    if(!challenge.ok||await challenge.text()!=='fixture-challenge')throw new Error('Callback de webhook falhou durante a configuração concorrente.');
    return json({success:true});
  }
  if(url.pathname.endsWith('/subscribed_apps'))return json({success:true});
  if(url.pathname.endsWith('/550001/messages'))return json({messages:[{id:`wamid.fixture-${randomUUID()}`}]});
  throw new Error(`Chamada Meta inesperada no teste: ${url.pathname}`);
};
