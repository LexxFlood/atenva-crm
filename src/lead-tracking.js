import {randomBytes} from 'node:crypto';import {all,get,run,now,asJson,transaction} from './db.js';import {sourceByCode,leadSources} from './lead-sources.js';import {recordAttribution} from './relationships.js';
const fail=(message,statusCode=400)=>Object.assign(new Error(message),{statusCode});
const parameterKeys=['utm_source','utm_medium','utm_campaign','utm_content','utm_term','gclid','gbraid','wbraid','fbclid','referrer','landing'];
const clean=value=>String(value||'').replace(/[\u0000-\u001f]/g,'').slice(0,500);
function pageUrl(value){try{const url=new URL(value);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return null;return (url.origin+url.pathname).slice(0,500);}catch{return null;}}
export function trackingParameters(input={}){return Object.fromEntries(parameterKeys.filter(key=>input[key]).map(key=>[key,['referrer','landing'].includes(key)?pageUrl(input[key]):clean(input[key])]).filter(([,v])=>v));}
export function inferLeadSource(params){
 if(params.gclid||params.gbraid||params.wbraid)return 'google_ads';
 const source=String(params.utm_source||'').toLowerCase(),medium=String(params.utm_medium||'').toLowerCase();
 if(/google|adwords/.test(source))return /cpc|ppc|paid/.test(medium)?'google_ads':'google';
 if(/facebook|instagram|meta|(^fb$)|(^ig$)/.test(source)){if(/cpc|ppc|paid|ads|social_paid/.test(medium)||params.fbclid&&/paid/.test(medium))return 'meta_ads';return /instagram|^ig$/.test(source)?'instagram':'facebook';}
 const ref=pageUrl(params.referrer);if(ref){const host=new URL(ref).hostname;if(/(^|\.)google\./.test(host))return 'google';if(/(^|\.)instagram\.com$/.test(host))return 'instagram';if(/(^|\.)facebook\.com$/.test(host))return 'facebook';}
 return null;
}
export function trackingLinks(companyId){return all(`SELECT l.*,s.name AS source_name,(SELECT COUNT(*) FROM lead_tracking_clicks c WHERE c.company_id=l.company_id AND c.link_token=l.token) AS clicks,(SELECT COUNT(DISTINCT contact_id) FROM lead_tracking_clicks c WHERE c.company_id=l.company_id AND c.link_token=l.token AND contact_id IS NOT NULL) AS contacts FROM lead_tracking_links l JOIN company_lead_sources s ON s.id=l.source_id WHERE l.company_id=? AND l.is_active=1 ORDER BY l.created_at DESC,l.token`,[companyId]);}
export function saveTrackingLink(companyId,input){const source=leadSources(companyId).find(s=>s.id===Number(input?.source_id)),name=clean(input?.name).trim().slice(0,80),phone=String(input?.phone||'').replace(/\D/g,''),message=clean(input?.message||'Olá! Gostaria de mais informações.');if(!source||!name||!/^\d{10,15}$/.test(phone))throw fail('Informe nome, canal e WhatsApp com DDI e DDD.');if(trackingLinks(companyId).length>=100)throw fail('Use até 100 links ativos por empresa.');let host=null;if(input.allowed_host){try{host=new URL(input.allowed_host.includes('://')?input.allowed_host:'https://'+input.allowed_host).hostname;if(!host.includes('.')||host==='localhost')throw Error();}catch{throw fail('Informe o domínio do site, por exemplo suaempresa.com.br.');}}
 const token=randomBytes(24).toString('base64url');run('INSERT INTO lead_tracking_links(token,company_id,source_id,name,phone,message,campaign,allowed_host) VALUES(?,?,?,?,?,?,?,?)',[token,companyId,source.id,name,phone,message,clean(input?.campaign)||null,host]);return trackingLinks(companyId).find(l=>l.token===token);}
export function archiveTrackingLink(companyId,token){const row=get('SELECT token FROM lead_tracking_links WHERE token=? AND company_id=? AND is_active=1',[token,companyId]);if(!row)throw fail('Link não encontrado.',404);run('UPDATE lead_tracking_links SET is_active=0 WHERE token=? AND company_id=?',[token,companyId]);return {deleted:true};}
export function trackingDestination(token,input={}, {record=true}={}){
 const link=get(`SELECT l.* FROM lead_tracking_links l JOIN company_profiles p ON p.id=l.company_id JOIN company_lead_sources s ON s.id=l.source_id AND s.company_id=l.company_id WHERE l.token=? AND l.is_active=1 AND s.is_active=1 AND p.deleted_at IS NULL AND (p.status='active' OR(p.status='trial' AND(p.trial_ends_at IS NULL OR p.trial_ends_at>?)))`,[token,now()]);if(!link)throw fail('Link de atendimento indisponível.',404);
 const params=trackingParameters(input),nonce=randomBytes(12).toString('hex');if(link.allowed_host&&params.landing){const host=new URL(params.landing).hostname;if(host!==link.allowed_host&&!host.endsWith('.'+link.allowed_host))throw fail('Este link não está disponível para esse site.',403);}
 if(record)run('INSERT INTO lead_tracking_clicks(token,link_token,company_id,parameters) VALUES(?,?,?,?)',[nonce,token,link.company_id,JSON.stringify(params)]);
 const text=link.message+(record?`\n\n[ATV:${nonce}]`:'');return {url:`https://wa.me/${link.phone}?text=${encodeURIComponent(text)}`};
}
export function captureLeadEvidence({companyId,contactId,dealId=null,content='',referral=null,messageId=null}){
 const prior=messageId&&get("SELECT id FROM contact_attribution_events WHERE company_id=? AND contact_id=? AND json_extract(metadata,'$.provider_message_id')=?",[companyId,contactId,String(messageId)]);if(prior)return null;
 let source=null,params={},evidence=null,trackingToken=null,campaign=null,ad=null;
 const marker=String(content).match(/\[ATV:([a-f0-9]{24})\]/i);
 if(marker){const click=get(`SELECT c.*,l.source_id,l.campaign FROM lead_tracking_clicks c JOIN lead_tracking_links l ON l.token=c.link_token AND l.company_id=c.company_id WHERE c.token=? AND c.company_id=? AND c.created_at>=datetime('now','-30 days')`,[marker[1].toLowerCase(),companyId]);if(click&&(!click.contact_id||Number(click.contact_id)===Number(contactId))){params=asJson(click.parameters,{});const configured=get('SELECT * FROM company_lead_sources WHERE id=? AND company_id=?',[click.source_id,companyId]);source=configured?.code.startsWith('custom_')?configured:sourceByCode(companyId,inferLeadSource(params))||configured;evidence='tracked_link';trackingToken=click.token;campaign=params.utm_campaign||click.campaign;}}
 if(referral&&typeof referral==='object'&&(referral.source_id||referral.ctwa_clid||referral.source_url)){
  let code=referral.source_type==='ad'||referral.ctwa_clid?'meta_ads':null;
  const url=pageUrl(referral.source_url);if(!code&&url){const h=new URL(url).hostname;if(/(^|\.)instagram\.com$/.test(h))code='instagram';else if(/(^|\.)facebook\.com$/.test(h))code='facebook';}
  if(code){source=sourceByCode(companyId,code);evidence='whatsapp_referral';ad=clean(referral.source_id)||null;params={...params,ad_id:ad,ctwa_clid:clean(referral.ctwa_clid)||null,source_url:url,headline:clean(referral.headline)||null};}
 }
 if(!source||!evidence)return null;
 return transaction(()=>{if(trackingToken)run('UPDATE lead_tracking_clicks SET contact_id=? WHERE token=? AND company_id=? AND(contact_id IS NULL OR contact_id=?)',[contactId,trackingToken,companyId,contactId]);
 const first=!get("SELECT id FROM contact_attribution_events WHERE company_id=? AND contact_id=? AND json_extract(metadata,'$.evidence') IS NOT NULL LIMIT 1",[companyId,contactId]);
 const id=recordAttribution({companyId,contactId,dealId,eventType:first?'first_touch':'touch',source:source.code,medium:params.utm_medium|| (evidence==='whatsapp_referral'?'paid_social':'tracked_link'),campaign,content:params.utm_content||ad,referrer:params.referrer||params.source_url||null,destination:'WhatsApp',metadata:{...params,evidence,source_id:source.id,provider_message_id:messageId?clean(messageId):null}});
 if(first){run("UPDATE contacts SET source=? WHERE id=? AND company_id=? AND source IN('whatsapp','manual','outro')",[source.code,contactId,companyId]);run("UPDATE deals SET lead_source_id=? WHERE contact_id IN(SELECT id FROM contacts WHERE id=? AND company_id=?) AND lead_source_manual=0 AND(lead_source_id IS NULL OR lead_source_id IN(SELECT id FROM company_lead_sources WHERE company_id=? AND code IN('whatsapp','manual','outro')))",[source.id,contactId,companyId,companyId]);}
 return {id,source_id:source.id,evidence};});
}
