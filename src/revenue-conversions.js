import {randomBytes} from 'node:crypto';
import {all,get,run,now,asJson} from './db.js';
import {revenueConfig,revenueConsent,storeRevenueConfig} from './revenue-config.js';
import {openRevenue,revenueHash} from './revenue-privacy.js';
import {revenueGoogleAccess} from './revenue-google.js';
import {metaMarketingConfig,metaConfig} from './integrations.js';
import {googleAdsStatus} from './google-ads.js';
const error=(code,retryable=false)=>Object.assign(new Error(code),{code,retryable});
export function prepareRevenueExport(companyId,exportId){
 const job=get(`SELECT x.*,e.contact_id,e.conversation_id,e.event_name,e.event_value_cents,e.currency,e.transaction_id,e.occurred_at,e.attribution_id,e.cancelled_at,c.phone,c.email,c.consent_status FROM revenue_conversion_exports x JOIN revenue_journey_events e ON e.id=x.journey_event_id AND e.company_id=x.company_id JOIN contacts c ON c.id=e.contact_id AND c.company_id=e.company_id JOIN company_profiles p ON p.id=x.company_id WHERE x.id=? AND x.company_id=? AND p.deleted_at IS NULL AND(p.status='active' OR(p.status='trial' AND(p.trial_ends_at IS NULL OR p.trial_ends_at>?)))`,[exportId,companyId,now()]);if(!job)throw error('EVENT_UNAVAILABLE');
 const config=revenueConfig(companyId,{secrets:true}),provider=config[job.destination];
 // Confirmation is read-only: finish an already accepted request even after an
 // operator disables delivery, revokes consent, or cancels the local sale.
 if(job.destination==='google'&&job.request_id)return {job,config,provider,payload:null,url:null,payload_hash:revenueHash(job.request_id)};
 if(!provider.enabled&&!job.validate_only)throw error('DESTINATION_DISABLED');
 const consent=revenueConsent(companyId,job.contact_id);if(job.consent_status==='revoked'||consent.ad_user_data!=='granted'||consent.ad_personalization!=='granted')throw error('CONSENT_REQUIRED');
 if(job.cancelled_at&&job.operation!=='zero_value')throw error('SALE_CANCELLED');
 const attr=job.attribution_id?get('SELECT * FROM revenue_attributions WHERE id=? AND company_id=? AND contact_id=?',[job.attribution_id,companyId,job.contact_id]):null,ids=openRevenue(companyId,'identifiers',attr?.identifiers),phone=String(job.phone||'').replace(/\D/g,'');if(!/^\d{7,15}$/.test(phone))throw error('PHONE_REQUIRED');
 const time=Date.parse(job.occurred_at.includes('T')?job.occurred_at:job.occurred_at.replace(' ','T')+'Z');if(!Number.isFinite(time)||time>Date.now()+300000)throw error('EVENT_TIME_INVALID');
 const age=(Date.now()-time)/86400000;if(age>config.retention_days)throw error('IDENTIFIERS_EXPIRED');
 let payload,url,eventName=provider.event_map?.[job.event_name]||(job.destination==='google'&&job.event_name==='sale'?provider.conversion_action_id:null);if(!eventName)throw error('EVENT_NOT_MAPPED');
 if(job.event_name==='sale'&&(!Number.isSafeInteger(job.event_value_cents)||job.event_value_cents<0||!/^[A-Z]{3}$/.test(job.currency||'')))throw error('SALE_VALUE_REQUIRED');
 if(job.destination==='meta'){
  if(!provider.access_token||!/^\d+$/.test(provider.dataset_id||''))throw error('META_CONFIGURATION_REQUIRED');if(age>7)throw error('META_EVENT_TOO_OLD');if(!ids.ctwa_clid&&!ids.fbc&&!ids.fbclid)throw error('META_MATCH_IDENTIFIER_REQUIRED');
  const user={ph:[revenueHash(phone)],external_id:[revenueHash(`${companyId}:${job.contact_id}`)],whatsapp_business_account_id:provider.waba_id};if(job.email)user.em=[revenueHash(job.email.trim().toLowerCase())];for(const field of ['ctwa_clid','fbc','fbp'])if(ids[field])user[field]=ids[field];if(!user.fbc&&ids.fbclid){const captured=Date.parse(attr.occurred_at.includes('T')?attr.occurred_at:attr.occurred_at.replace(' ','T')+'Z');user.fbc=`fb.1.${Number.isFinite(captured)?captured:time}.${ids.fbclid}`;}
  const event={event_name:eventName,event_time:Math.floor(time/1000),event_id:job.event_id,action_source:'business_messaging',messaging_channel:'whatsapp',user_data:user};if(job.event_name==='sale')event.custom_data={currency:job.currency,value:job.event_value_cents/100,order_id:`atenva:${companyId}:${job.transaction_id}`};
  payload={data:[event],partner_agent:'atenva'};if(job.validate_only){if(!provider.test_event_code)throw error('META_TEST_CODE_REQUIRED');payload.test_event_code=provider.test_event_code;}
  url=`https://graph.facebook.com/${provider.api_version}/${provider.dataset_id}/events`;
 }else{
  if(!/^\d+$/.test(provider.account_id||'')||!/^\d+$/.test(eventName))throw error('GOOGLE_CONFIGURATION_REQUIRED');if(!ids.gclid&&!ids.wbraid&&!ids.gbraid)throw error('GOOGLE_CLICK_IDENTIFIER_REQUIRED');
  const destination={operatingAccount:{accountType:'GOOGLE_ADS',accountId:provider.account_id},productDestinationId:eventName};if(provider.login_account_id)destination.loginAccount={accountType:'GOOGLE_ADS',accountId:provider.login_account_id};
  const event={eventTimestamp:new Date(time).toISOString(),transactionId:job.transaction_id?`atenva:${companyId}:${job.transaction_id}`:job.event_id,eventSource:'MESSAGE',adIdentifiers:Object.fromEntries(['gclid','wbraid','gbraid'].filter(field=>ids[field]).map(field=>[field,ids[field]])),userData:{userIdentifiers:[{phoneNumber:revenueHash('+'+phone)},...(job.email?[{emailAddress:revenueHash(job.email.trim().toLowerCase())}]:[])]},consent:{adUserData:'CONSENT_GRANTED',adPersonalization:'CONSENT_GRANTED'}};
  if(job.event_name==='sale'){event.conversionValue=job.event_value_cents/100;event.currency=job.currency;}
  payload={destinations:[destination],events:[event],encoding:'HEX',validateOnly:Boolean(job.validate_only)};url='https://datamanager.googleapis.com/v1/events:ingest';
 }
 return {job,config,provider,payload,url,payload_hash:revenueHash(JSON.stringify(payload))};
}
async function jsonRequest(url,options,fetchImpl){let response;try{response=await fetchImpl(url,{...options,signal:AbortSignal.timeout(15000),redirect:'error'});}catch{throw error('PROVIDER_UNAVAILABLE',true);}let result;try{result=await response.json();}catch{throw error('PROVIDER_INVALID_RESPONSE',true);}if(!response.ok){const raw=result.error?.code||result.error?.status||response.status,code=String(raw).replace(/[^A-Z0-9_]/gi,'').slice(0,60);const e=error(`PROVIDER_${response.status}_${code}`,response.status===429||response.status>=500);e.retry_after=Math.min(3600,Math.max(0,Number(response.headers?.get?.('retry-after'))||0));throw e;}return result;}
async function verifyMetaScope(prepared,fetchImpl){const {job,provider}=prepared,marketing=metaMarketingConfig(job.company_id),whatsapp=metaConfig(job.company_id);if(!marketing.selectedBusinessId||String(marketing.selectedBusinessId)!==provider.business_id||!(whatsapp.numbers||[]).some(number=>String(number.businessAccountId)===provider.waba_id)&&String(whatsapp.businessAccountId)!==provider.waba_id)throw error('META_BUSINESS_BINDING_REQUIRED');
 const headers={Authorization:`Bearer ${provider.access_token}`};let after='',owned=false;for(let page=0;page<10;page++){const url=`https://graph.facebook.com/${provider.api_version}/${provider.business_id}/owned_whatsapp_business_accounts?`+new URLSearchParams({fields:'id',limit:'100',...(after?{after}:{})}),data=await jsonRequest(url,{headers},fetchImpl);owned=(data.data||[]).some(item=>String(item.id)===provider.waba_id);if(owned||!data.paging?.next)break;after=data.paging?.cursors?.after;if(!after)break;}if(!owned)throw error('META_WABA_NOT_OWNED');const dataset=await jsonRequest(`https://graph.facebook.com/${provider.api_version}/${provider.waba_id}/dataset`,{headers},fetchImpl);if(String(dataset.id||(dataset.data||[])[0]?.id)!==provider.dataset_id)throw error('META_DATASET_NOT_LINKED');}
export async function deliverRevenueExport(prepared,{fetchImpl=fetch,scopeCheck=true}={}){
 const {job,provider,url,payload}=prepared;let headers={'Content-Type':'application/json'},tokenUpdate=null;
 if(job.destination==='meta'){if(scopeCheck)await verifyMetaScope(prepared,fetchImpl);headers.Authorization=`Bearer ${provider.access_token}`;}else{if(scopeCheck&&String(googleAdsStatus(job.company_id).selected_account_id)!==provider.account_id)throw error('GOOGLE_ACCOUNT_NOT_BOUND');tokenUpdate=await revenueGoogleAccess(provider,fetchImpl);headers.Authorization=`Bearer ${tokenUpdate.access_token}`;}
 if(job.request_id&&job.destination==='google'){
  const result=await jsonRequest('https://datamanager.googleapis.com/v1/requestStatus:retrieve?'+new URLSearchParams({requestId:job.request_id}),{method:'GET',headers},fetchImpl),statuses=result.requestStatusPerDestination||[];if(statuses.some(item=>['FAILED','PARTIAL_SUCCESS'].includes(item.requestStatus))){const codes=statuses.flatMap(item=>item.errorInfo?.errorCounts||[]).map(item=>String(item.reason||item.errorReason||'REJECTED').replace(/[^A-Z0-9_]/g,'')).filter(Boolean);return {status:'dead',response_code:codes.join(',').slice(0,180)||'GOOGLE_REJECTED',last_error:'GOOGLE_ASYNC_REJECTED',tokenUpdate};}if(statuses.length&&statuses.every(item=>item.requestStatus==='SUCCESS'))return {status:'succeeded',response_code:'GOOGLE_CONFIRMED',tokenUpdate};return {status:'submitted',response_code:'GOOGLE_PROCESSING',tokenUpdate};
 }
 const result=await jsonRequest(url,{method:'POST',headers,body:JSON.stringify(payload)},fetchImpl);
 if(job.destination==='meta'){if(Number(result.events_received)!==1)throw error('META_EVENT_NOT_ACKNOWLEDGED',true);return {status:job.validate_only?'validated':'succeeded',response_code:'META_ACCEPTED'};}
 if(job.validate_only)return {status:'validated',response_code:'GOOGLE_VALIDATED',tokenUpdate};if(!result.requestId)throw error('GOOGLE_REQUEST_ID_MISSING',true);return {status:'submitted',response_code:'GOOGLE_RECEIVED',request_id:String(result.requestId).slice(0,500),tokenUpdate};
}
export async function processRevenueExports({read=callback=>callback(),write=callback=>callback(),fetchImpl=fetch,deadline=Date.now()+45000,limit=10,scopeCheck=true}={}){
 const result={processed:0,succeeded:0,failed:0,blocked:0};
 for(let n=0;n<limit&&Date.now()+20000<deadline;n++){
  const prepared=await write(()=>{
   const row=get(`SELECT x.* FROM revenue_conversion_exports x WHERE ((x.status IN('queued','failed','submitted') AND x.available_at<=?) OR(x.status='processing' AND x.claimed_at<?))
    AND NOT EXISTS(SELECT 1 FROM revenue_conversion_exports older WHERE older.company_id=x.company_id AND older.journey_event_id=x.journey_event_id AND older.destination=x.destination AND older.validate_only=x.validate_only AND older.revision<x.revision AND older.status IN('queued','processing','submitted','failed')) ORDER BY x.id LIMIT 1`,[now(),new Date(Date.now()-120000).toISOString()]);
   if(!row)return null;
   if(row.request_id&&row.first_submitted_at&&Date.now()-Date.parse(row.first_submitted_at)>86400000){run("UPDATE revenue_conversion_exports SET status='dead',last_error='GOOGLE_CONFIRMATION_TIMEOUT',claim_token=NULL,updated_at=? WHERE id=?",[now(),row.id]);result.failed++;return {skip:true};}
   let data;try{data=prepareRevenueExport(row.company_id,row.id);}catch(e){run("UPDATE revenue_conversion_exports SET status='blocked',last_error=?,claim_token=NULL,updated_at=? WHERE id=?",[e.code||'VALIDATION_REQUIRED',now(),row.id]);result.blocked++;return {skip:true};}
   const claim=randomBytes(16).toString('hex');run("UPDATE revenue_conversion_exports SET status='processing',claim_token=?,claimed_at=?,attempts=attempts+?,poll_attempts=poll_attempts+?,payload_hash=?,config_revision=?,updated_at=? WHERE id=?",[claim,now(),row.request_id?0:1,row.request_id?1:0,data.payload_hash,data.config.revision,now(),row.id]);data.claim=claim;return data;
  });
  if(!prepared)break;if(prepared.skip)continue;result.processed++;
  let delivery;
  try{
   const valid=await read(()=>{const current=get('SELECT status,claim_token FROM revenue_conversion_exports WHERE id=? AND company_id=?',[prepared.job.id,prepared.job.company_id]);try{const fresh=prepareRevenueExport(prepared.job.company_id,prepared.job.id);return current?.claim_token===prepared.claim&&fresh.config.revision===prepared.config.revision&&fresh.payload_hash===prepared.payload_hash;}catch{return false;}});if(!valid)throw error('EXPORT_CHANGED_OR_REVOKED');
   delivery=await deliverRevenueExport(prepared,{fetchImpl,scopeCheck});
  }catch(e){const failures=prepared.job.consecutive_failures+1,temporary=e.retryable&&failures<6;delivery={status:temporary?'failed':e.code==='CONSENT_REQUIRED'||e.code==='EXPORT_CHANGED_OR_REVOKED'?'blocked':'dead',last_error:e.code||'PROVIDER_FAILED',response_code:e.code||'PROVIDER_FAILED',consecutive_failures:failures,retry_after:e.retry_after||Math.min(3600,30*2**failures)};result.failed++;}
  await write(()=>{
   const current=get('SELECT claim_token,last_error FROM revenue_conversion_exports WHERE id=?',[prepared.job.id]);if(current?.claim_token!==prepared.claim)return;
   const submitted=delivery.status==='submitted',review=current.last_error==='META_ADJUSTMENT_REQUIRES_PLATFORM_REVIEW'?current.last_error:null;
   run(`UPDATE revenue_conversion_exports SET status=?,request_id=COALESCE(?,request_id),response_code=?,last_error=?,consecutive_failures=?,first_submitted_at=COALESCE(first_submitted_at,?),available_at=?,claim_token=NULL,claimed_at=NULL,completed_at=?,updated_at=? WHERE id=? AND company_id=?`,[delivery.status,delivery.request_id||null,delivery.response_code||null,review||delivery.last_error||null,delivery.consecutive_failures||0,submitted?now():null,new Date(Date.now()+(submitted?60:delivery.retry_after||0)*1000).toISOString(),['succeeded','validated','dead'].includes(delivery.status)?now():null,now(),prepared.job.id,prepared.job.company_id]);
   if(delivery.tokenUpdate){const currentConfig=revenueConfig(prepared.job.company_id,{secrets:true});if(currentConfig.revision===prepared.config.revision){currentConfig.google={...currentConfig.google,...delivery.tokenUpdate};storeRevenueConfig(prepared.job.company_id,currentConfig);}}
  });if(['succeeded','validated'].includes(delivery.status))result.succeeded++;
 }
 return result;
}
