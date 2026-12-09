// Internal, read-only support diagnostics. Prepare under a synchronized read,
// execute outside SQLite, then validate under a fresh read before logging.
// Credentials and provider payloads remain inside the detached closure.
const targetName='produtora mais tracao';
const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
const numeric=value=>/^\d+$/.test(String(value||''));
const failure=code=>Object.assign(new Error('Diagnóstico de recebimento indisponível.'),{code});
const timestamp=value=>{
 const text=String(value||'');
 if(!/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d/.test(text))return null;
 const time=Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(text)?text:text.replace(' ','T')+'Z');
 return Number.isFinite(time)?new Date(time).toISOString():null;
};
const state=(value,next)=>value?true:next?null:false;

export function prepareWhatsAppReceivingDiagnostics({companies,configFor,ownAppFor=()=>null,latestReceiptFor=()=>null,ownerFor=()=>null,configPresentFor=()=>false,publicUrl,allowedOrigins=[],fetchImpl=globalThis.fetch,now=Date.now}={}){
 const matches=(companies||[]).filter(company=>normalize(company.name)===targetName);
 if(matches.length!==1)throw failure(matches.length?'WHATSAPP_DIAGNOSTIC_AMBIGUOUS_TARGET':'WHATSAPP_DIAGNOSTIC_NO_TARGET');
 const companyId=Number(matches[0].id);
 if(!Number.isSafeInteger(companyId)||companyId<1)throw failure('WHATSAPP_DIAGNOSTIC_NO_TARGET');
 const company=matches[0],organizationActive=!company.deleted_at&&(company.status==='active'||company.status==='trial'&&(!company.trial_ends_at||Date.parse(company.trial_ends_at)>now()));
 const origins=new Set([publicUrl,...allowedOrigins].map(value=>{
  try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash?url.origin:null;}catch{return null;}
 }).filter(Boolean));
 if(!origins.size)throw failure('WHATSAPP_DIAGNOSTIC_NO_PUBLIC_ORIGIN');
 const initial=configFor(companyId),own=ownAppFor(companyId),configurationPresent=Boolean(configPresentFor(companyId)),initialSignature=JSON.stringify(initial);
 const candidates=Array.isArray(initial.numbers)&&initial.numbers.length?initial.numbers:initial.phoneNumberId?[initial]:[];
 const numbers=[...new Map(candidates.filter(number=>numeric(number?.phoneNumberId)).map(number=>[String(number.phoneNumberId),number])).values()];
 if(numbers.length>5)throw failure('WHATSAPP_DIAGNOSTIC_TOO_MANY_NUMBERS');
 const ownSignature=JSON.stringify(own);
 const prepared=numbers.map(number=>{
  const phoneId=String(number.phoneNumberId),cfg=configFor(companyId,phoneId);
  if(String(cfg.phoneNumberId)!==phoneId)throw failure('WHATSAPP_DIAGNOSTIC_CHANNEL_CHANGED');
  const appId=String(number.appId||(own?.appId)||'');
  const appSecret=number.appId?number.appSecret||'':own?.appSecret||'';
  const credential={phoneId,waba:String(cfg.businessAccountId||''),token:String(cfg.accessToken||''),apiVersion:String(cfg.apiVersion||''),appId,appSecret};
  const configured=numeric(credential.waba)&&Boolean(credential.token)&&/^v\d+\.\d+$/.test(credential.apiVersion);
  const paths=new Set(['/api/webhooks/whatsapp']);
  if(own?.hookId&&/^[A-Za-z0-9_-]{32}$/.test(own.hookId))paths.add(`/api/webhooks/meta-client/${own.hookId}/whatsapp`);
  const callbackMatches=value=>{
   if(typeof value!=='string'||!value)return null;
   try{const url=new URL(value);return origins.has(url.origin)&&paths.has(url.pathname)&&!url.username&&!url.password&&!url.search&&!url.hash;}catch{return false;}
  };
  const receipt=latestReceiptFor(companyId,phoneId);
  const row={company_id:companyId,organization_active:organizationActive,configuration_present:configurationPresent,number_tail:String(cfg.displayPhoneNumber||phoneId).replace(/\D/g,'').slice(-4),credentials_present:configured,app_credentials_present:numeric(appId)&&Boolean(appSecret),subscription_recorded:cfg.webhooksSubscribed===true,number_owner_matches:Number(ownerFor({phoneNumberId:phoneId,businessAccountId:credential.waba}))===companyId,last_received_at:timestamp(receipt?.last_received_at??receipt),token_expired:timestamp(cfg.tokenExpiresAt)?Date.parse(timestamp(cfg.tokenExpiresAt))<=now():null};
  const signature=JSON.stringify(cfg);
  return {credential,configured,row,callbackMatches,validate:()=>{if(JSON.stringify(configFor(companyId,phoneId))!==signature)throw failure('WHATSAPP_DIAGNOSTIC_CHANNEL_CHANGED');}};
 });
 return {
  count:prepared.length,
  summary:{company_id:companyId,organization_active:organizationActive,configuration_present:configurationPresent,numbers_count:prepared.length},
  validate(){
   if(JSON.stringify(configFor(companyId))!==initialSignature||Boolean(configPresentFor(companyId))!==configurationPresent)throw failure('WHATSAPP_DIAGNOSTIC_CHANNEL_CHANGED');
   if(JSON.stringify(ownAppFor(companyId))!==ownSignature)throw failure('WHATSAPP_DIAGNOSTIC_CHANNEL_CHANGED');
   for(const item of prepared)item.validate();
  },
  async execute(){
   if(!prepared.length)return [{company_id:companyId,organization_active:organizationActive,configuration_present:configurationPresent,numbers_count:0,diagnostic:organizationActive?'no_configured_numbers':'organization_inactive'}];
   if(!organizationActive)return prepared.map(item=>({...item.row,diagnostic:'organization_inactive'}));
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),11_000);timer.unref?.();
   try{
    return await Promise.all(prepared.map(async item=>{
     const {credential:cfg}=item,checks=[];
     const read=async(kind,path,app=false)=>{
      try{
       const response=await fetchImpl(`https://graph.facebook.com/${cfg.apiVersion}${path}`,{method:'GET',headers:{Authorization:`Bearer ${app?`${cfg.appId}|${cfg.appSecret}`:cfg.token}`},signal:controller.signal,redirect:'error'});
       const payload=await response.json();
       checks.push({check:kind,http_status:Number(response.status),meta_code:Number.isSafeInteger(Number(payload?.error?.code))?Number(payload.error.code):null,meta_subcode:Number.isSafeInteger(Number(payload?.error?.error_subcode))?Number(payload.error.error_subcode):null});
       return response.ok?payload:null;
      }catch{checks.push({check:kind,http_status:null,meta_code:null,meta_subcode:null});return null;}
     };
     if(!item.configured)return {...item.row,phone_in_waba:null,app_subscribed:null,override_callback_matches:null,app_subscription_active:null,app_messages_enabled:null,app_callback_matches:null,checks};
     const [phones,subscriptions,appSubscriptions]=await Promise.all([
      read('waba_numbers',`/${cfg.waba}/phone_numbers?fields=id&limit=100`),
      numeric(cfg.appId)?read('waba_apps',`/${cfg.waba}/subscribed_apps`):null,
      item.row.app_credentials_present?read('app_subscription',`/${cfg.appId}/subscriptions`,true):null
     ]);
     const phoneRows=Array.isArray(phones?.data)?phones.data:null;
     const apps=Array.isArray(subscriptions?.data)?subscriptions.data:null;
     const subscribedApp=apps?.find(app=>String(app?.whatsapp_business_api_data?.id??app?.id)===cfg.appId);
     const appRows=Array.isArray(appSubscriptions?.data)?appSubscriptions.data:null;
     const appSubscription=appRows?.find(subscription=>subscription?.object==='whatsapp_business_account');
     const fields=Array.isArray(appSubscription?.fields)?appSubscription.fields.map(field=>typeof field==='string'?field:field?.name):null;
     return {...item.row,
      phone_in_waba:phoneRows?state(phoneRows.some(phone=>String(phone?.id)===cfg.phoneId),phones.paging?.next):null,
      app_subscribed:apps?state(Boolean(subscribedApp),subscriptions.paging?.next):null,
      override_callback_matches:item.callbackMatches(subscribedApp?.override_callback_uri??subscribedApp?.whatsapp_business_api_data?.override_callback_uri),
      app_subscription_active:appSubscription?typeof appSubscription.active==='boolean'?appSubscription.active:null:appRows?state(false,appSubscriptions.paging?.next):null,
      app_messages_enabled:fields?fields.includes('messages'):appSubscription?null:appRows?state(false,appSubscriptions.paging?.next):null,
      app_callback_matches:item.callbackMatches(appSubscription?.callback_url),checks};
    }));
   }finally{clearTimeout(timer);}
  }
 };
}
