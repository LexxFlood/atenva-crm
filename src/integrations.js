import {whatsappNumberNames} from './whatsapp-number-names.js';
import {metaRowMetrics,campaignProfile,rankCampaignAds,aggregateMetaRows} from '../public/assets/meta-campaign-metrics.js';
import {businessAssets,assertBusinessAccount,scopedAsset,scopedCampaigns} from './meta-business-scope.js';
import {clientMetaApp,clientMetaAppStatus,storeClientMetaApp,removeClientMetaApp,validateClientMetaApp} from './meta-client-app.js';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { all, get, now, run, transaction } from './db.js';
import { managedWhatsAppVerifyToken, managedWhatsAppChallenge } from './whatsapp-verification.js';
import {ensureAgentChannels} from './agent-channel-scope.js';

const integrationKey = companyId => `integration:meta-whatsapp:${Number(companyId) || 1}`;
const marketingKey = companyId => `integration:meta-marketing:${Number(companyId) || 1}`;

function key() {
  return createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY || process.env.SESSION_SECRET || 'verde-local-integration-key').digest();
}

function encrypt(payload) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}

function decrypt(value) {
  try {
    const [version, iv, tag, encrypted] = String(value || '').split('.');
    if (version !== 'v1') return {};
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64url')), decipher.final()]).toString('utf8'));
  } catch {
    return {};
  }
}

function storedMetaConfig(companyId = 1) {
  return decrypt(get('SELECT value FROM settings WHERE key=?', [integrationKey(companyId)])?.value || (Number(companyId)===1 ? get('SELECT value FROM settings WHERE key=?',['integration:meta-whatsapp'])?.value : ''));
}

function persistMetaConfig(companyId, payload) {
  ensureAgentChannels(companyId);
  const encrypted = encrypt(payload);
  run(`INSERT INTO settings (key,value,updated_at) VALUES (?,?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`, [integrationKey(companyId), encrypted, now()]);
  if (Number(companyId) === 1) run(`INSERT INTO settings (key,value,updated_at) VALUES ('integration:meta-whatsapp',?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`, [encrypted, now()]);
  ensureAgentChannels(companyId);
}

function storedMetaMarketingConfig(companyId = 1) {
  return decrypt(get('SELECT value FROM settings WHERE key=?', [marketingKey(companyId)])?.value || '');
}

function persistMetaMarketingConfig(companyId, payload) {
  run(`INSERT INTO settings (key,value,updated_at) VALUES (?,?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`, [marketingKey(companyId), encrypt(payload), now()]);
}

function storedMarketingConfigs() {
  return all("SELECT key,value FROM settings WHERE key LIKE 'integration:meta-marketing:%'")
    .map(row => ({ companyId:Number(row.key.split(':').at(-1)), config:decrypt(row.value) }))
    .filter(item => Number.isInteger(item.companyId));
}

export function metaMarketingConfig(companyId = 1) {
  const stored = storedMetaMarketingConfig(companyId);
  // Migração compatível: versões anteriores gravavam o OAuth de anúncios no
  // mesmo cofre do WhatsApp. Recuperamos essa conexão até o próximo login,
  // mas nunca usamos um token criado pelo novo Embedded Signup como Ads.
  const legacy = storedMetaConfig(companyId);
  const legacyAccessToken = !stored.disconnected && !stored.accessToken && legacy.accessToken && !legacy.onboardingMethod && !legacy.phoneNumberId && !legacy.businessAccountId ? legacy.accessToken : '';
  return {
    accessToken: stored.accessToken || legacyAccessToken || '',
    apiVersion: stored.apiVersion || process.env.WHATSAPP_API_VERSION || process.env.META_API_VERSION || 'v26.0',
    connectedAt: stored.connectedAt || null,
    permissions: Array.isArray(stored.permissions) ? stored.permissions : [],
    pages: Array.isArray(stored.pages) ? stored.pages.filter(item=>scopedAsset(item,stored.selectedBusinessId)) : [],
    accounts: Array.isArray(stored.accounts) ? stored.accounts.filter(item=>scopedAsset(item,stored.selectedBusinessId)) : [],
    adSnapshots: Array.isArray(stored.adSnapshots) ? stored.adSnapshots.filter(item=>scopedAsset(item,stored.selectedBusinessId)) : [],
    selectedBusinessId: stored.selectedBusinessId || '',
    lastSyncedAt: stored.lastSyncedAt || null,
    syncError: stored.syncError || null
  };
}

// Freeze shared fields on each number before another connection becomes active.
// Older snapshots stored only one number, or kept its credentials at the root.
function storedWhatsAppNumbers(stored) {
  const fields=['accessToken','businessAccountId','appId','appSecret','verifyToken','apiVersion','verifiedName','displayPhoneNumber','qualityRating','registrationPin','connectedAt','webhooksSubscribed','onboardingMethod','coexistence','tokenExpiresAt'];
  const shared=Object.fromEntries(fields.filter(field=>stored[field]!==undefined).map(field=>[field,stored[field]]));
  const numbers=Array.isArray(stored.numbers)?stored.numbers:[];
  const normalized=numbers.filter(number=>number?.phoneNumberId).map(number=>({...shared,...number,...(number.accessToken&&stored.accessToken&&number.accessToken!==stored.accessToken&&!Object.hasOwn(number,'tokenExpiresAt')?{tokenExpiresAt:null}:{}),...(!Object.hasOwn(number,'credentialHealth')&&String(number.phoneNumberId)===String(stored.phoneNumberId)&&stored.credentialHealth?.fingerprint===whatsAppCredentialFingerprint({...shared,...number})?{credentialHealth:stored.credentialHealth}:{}),phoneNumberId:String(number.phoneNumberId)}));
  if(stored.phoneNumberId&&!normalized.some(number=>number.phoneNumberId===String(stored.phoneNumberId)))normalized.push({...shared,...(stored.credentialHealth!==undefined?{credentialHealth:stored.credentialHealth}:{}),phoneNumberId:String(stored.phoneNumberId)});
  return normalized;
}

export function metaConfig(companyId = 1, requestedPhoneNumberId = '') {
  const stored = storedMetaConfig(companyId);
  const allowEnvironmentFallback = Number(companyId) === 1;
  const numbers = storedWhatsAppNumbers(stored);
  const activeId = requestedPhoneNumberId || stored.activePhoneNumberId || stored.phoneNumberId || numbers[0]?.phoneNumberId || '';
  if (requestedPhoneNumberId && !numbers.some(item => String(item.phoneNumberId) === String(requestedPhoneNumberId))) return { numbers:[], apiVersion:stored.apiVersion || 'v26.0' };
  const active = numbers.find(item=>String(item.phoneNumberId)===String(activeId)) || numbers[0] || {};
  const perNumber=(field,fallback)=>active[field]!==undefined?active[field]:fallback;
  return {
    accessToken: perNumber('accessToken',stored.accessToken || (allowEnvironmentFallback ? String(process.env.WHATSAPP_ACCESS_TOKEN || '').trim() : '')),
    phoneNumberId: active.phoneNumberId || stored.phoneNumberId || (allowEnvironmentFallback ? String(process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim() : ''),
    businessAccountId: perNumber('businessAccountId',stored.businessAccountId || (allowEnvironmentFallback ? String(process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '').trim() : '')),
    appSecret: perNumber('appSecret',stored.appSecret || (allowEnvironmentFallback ? String(process.env.WHATSAPP_APP_SECRET || '').trim() : '') || String(process.env.META_APP_SECRET || '').trim()),
    verifyToken: active.verifyToken || stored.verifyToken || String(process.env.WHATSAPP_VERIFY_TOKEN || '').trim(),
    apiVersion: active.apiVersion || stored.apiVersion || String(process.env.WHATSAPP_API_VERSION || process.env.META_API_VERSION || 'v26.0').trim(),
    connectedAt: perNumber('connectedAt',stored.connectedAt || null),
    verifiedName: perNumber('verifiedName',stored.verifiedName || null),
    displayPhoneNumber: perNumber('displayPhoneNumber',stored.displayPhoneNumber || null),
    qualityRating: perNumber('qualityRating',stored.qualityRating || null),
    webhooksSubscribed: Boolean(active.webhooksSubscribed ?? stored.webhooksSubscribed),
    tokenExpiresAt: perNumber('tokenExpiresAt',stored.tokenExpiresAt || null),
    credentialHealth: perNumber('credentialHealth',stored.credentialHealth || null),
    lastCheckedAt: stored.lastCheckedAt || null,
    registrationPin: perNumber('registrationPin',stored.registrationPin || null),
    onboardingMethod: active.onboardingMethod || stored.onboardingMethod || null,
    activePhoneNumberId: active.phoneNumberId || '',
    numbers
  };
}

function storedCompanyConfigs() {
  return all("SELECT key,value FROM settings WHERE key LIKE 'integration:meta-whatsapp:%'").map(row=>({companyId:Number(row.key.split(':').at(-1)),config:decrypt(row.value)})).filter(item=>Number.isInteger(item.companyId));
}

export function companyForMetaIdentifiers({phoneNumberId='',businessAccountId=''}={}) {
  const phone=String(phoneNumberId||'');const waba=String(businessAccountId||'');
  const configs=storedCompanyConfigs().filter(item=>item.companyId!==1);
  configs.push({companyId:1,config:metaConfig(1)});
  const matches=configs.filter(({config})=>{
    const numbers=Array.isArray(config.numbers)?config.numbers:[];
    // A WABA may contain numbers for multiple clients. A supplied phone ID must
    // match that exact number; a shared WABA is never a routing fallback.
    if(phone)return String(config.phoneNumberId||'')===phone||numbers.some(n=>String(n.phoneNumberId||'')===phone);
    return waba&&(String(config.businessAccountId||'')===waba||numbers.some(n=>String(n.businessAccountId||'')===waba));
  });
  return matches.length===1?matches[0].companyId:null;
}

function assertWhatsAppNumberAvailable(companyId, phoneNumberId) {
  const conflict=storedCompanyConfigs().some(item=>item.companyId!==Number(companyId)&&
    (String(item.config.phoneNumberId||'')===String(phoneNumberId)||(item.config.numbers||[]).some(number=>String(number.phoneNumberId)===String(phoneNumberId))));
  const primary=metaConfig(1);
  if(conflict||(Number(companyId)!==1&&String(primary.phoneNumberId||'')===String(phoneNumberId)))throw Object.assign(new Error('Este número já está conectado a outro ambiente Atenva. Solicite a transferência ao administrador.'),{statusCode:409});
}

export function companyForMetaWebhook(payload={}) {
  for(const entry of payload.entry||[]){for(const change of entry.changes||[]){const phoneNumberId=change.value?.metadata?.phone_number_id;const companyId=companyForMetaIdentifiers({phoneNumberId,businessAccountId:entry.id});if(companyId)return companyId;}}
  return null;
}

export function acceptsMetaVerifyToken(token) {
  const supplied=String(token||'');if(!supplied)return false;
  if(managedWhatsAppChallenge({'hub.mode':'subscribe','hub.verify_token':supplied,'hub.challenge':'verified'})==='verified')return true;
  const environmentToken=String(process.env.WHATSAPP_VERIFY_TOKEN||'').trim();
  if(environmentToken&&supplied===environmentToken)return true;
  return storedCompanyConfigs().some(item=>item.config.verifyToken&&supplied===item.config.verifyToken)||supplied===metaConfig(1).verifyToken;
}

export function metaIsConfigured(companyId = 1, phoneNumberId = '') {
  const config = metaConfig(companyId,phoneNumberId);
  return Boolean(config.accessToken && config.phoneNumberId && config.businessAccountId && config.appSecret && config.verifyToken && config.connectedAt && config.webhooksSubscribed);
}

function whatsAppCredentialFingerprint(config) {
  return createHash('sha256').update(JSON.stringify([String(config.phoneNumberId||''),String(config.accessToken||'')])).digest('hex');
}

function publicWhatsAppCredentialHealth(config) {
  const health=config.credentialHealth,matching=health?.fingerprint===whatsAppCredentialFingerprint(config);
  const expiry=Date.parse(config.tokenExpiresAt),checked=matching?Date.parse(health.checkedAt):NaN;
  const knownExpired=Number.isFinite(expiry)&&expiry<=Date.now()&&!(matching&&health.state==='validated'&&checked>=expiry);
  const rejected=matching&&health.state==='reauthorization_required';
  return {token_expires_at:Number.isFinite(expiry)?config.tokenExpiresAt:null,token_expired:Boolean(knownExpired||rejected&&health.reason==='expired'),requires_reauthorization:Boolean(knownExpired||rejected)};
}

function updateWhatsAppCredentialHealth(companyId,config,health,checked={}) {
  const stored=storedMetaConfig(companyId),numbers=storedWhatsAppNumbers(stored),active=metaConfig(companyId);
  const current=numbers.find(number=>String(number.phoneNumberId)===String(config.phoneNumberId))||(String(active.phoneNumberId)===String(config.phoneNumberId)?active:null);
  if(!current||whatsAppCredentialFingerprint(current)!==whatsAppCredentialFingerprint(config))return false;
  const update={...checked,credentialHealth:{...health,fingerprint:whatsAppCredentialFingerprint(config)}};
  persistMetaConfig(companyId,{...stored,...(String(active.phoneNumberId)===String(config.phoneNumberId)?update:{}),numbers:numbers.map(number=>String(number.phoneNumberId)===String(config.phoneNumberId)?{...number,...update}:number)});
  return true;
}

function rejectWhatsAppCredentials(companyId,config,payload,fallback) {
  if(Number(payload?.error?.code)!==190)throw Object.assign(new Error(payload?.error?.message||fallback),{statusCode:400});
  const updated=updateWhatsAppCredentialHealth(companyId,config,{state:'reauthorization_required',reason:Number(payload.error.error_subcode)===463?'expired':'invalid',checkedAt:now()});
  if(!updated)throw Object.assign(new Error('A credencial do WhatsApp foi alterada. Atualize esta tela e valide novamente.'),{statusCode:409});
  throw Object.assign(new Error('A Meta solicitou a reautorização do acesso deste número. Peça ao administrador da integração que atualize a credencial e valide a conexão novamente.'),{statusCode:400,code:'WHATSAPP_REAUTHORIZATION_REQUIRED',integrationStatusUpdated:true});
}

export function publicMetaConfig(companyId = 1) {
  const config = metaConfig(companyId),numberNames=whatsappNumberNames(companyId);
  const marketing = metaMarketingConfig(companyId);
  return {
    connected: metaIsConfigured(companyId),
    ...publicWhatsAppCredentialHealth(config),
    oauth_connected: Boolean(marketing.accessToken)&&!clientMetaAppStatus(companyId).token_expired,
    marketing_connected_at: marketing.connectedAt,
    marketing_last_synced_at: marketing.lastSyncedAt,
    marketing_sync_error: marketing.syncError,
    selected_business_id:marketing.selectedBusinessId||null,
    business_scoped:Boolean(marketing.selectedBusinessId),
    ad_accounts_connected: marketing.accounts.length,
    pages_connected: marketing.pages.length,
    lead_pages_subscribed: marketing.pages.filter(page => page.leadWebhookSubscribed).length,
    phone_number_id: config.phoneNumberId ? `••••${config.phoneNumberId.slice(-4)}` : null,
    business_account_id: config.businessAccountId ? `••••${config.businessAccountId.slice(-4)}` : null,
    friendly_name:numberNames[String(config.phoneNumberId)]||null,
    verified_name: config.verifiedName,
    display_phone_number: config.displayPhoneNumber,
    quality_rating: config.qualityRating,
    connected_at: config.connectedAt,
    webhooks_subscribed: config.webhooksSubscribed,
    last_checked_at: config.lastCheckedAt,
    whatsapp_last_synced_at: storedMetaConfig(companyId).lastAnalyticsSyncedAt || null,
    whatsapp_sync_error: storedMetaConfig(companyId).analyticsSyncError || null,
    provider: config.accessToken && config.phoneNumberId ? 'meta_cloud_api' : null,
    onboarding_method: config.onboardingMethod,
    two_step_pin_configured: Boolean(config.registrationPin),
    verify_token_configured: Boolean(config.verifyToken),
    api_version: config.apiVersion,
    coexistence: Boolean(config.numbers.find(number=>String(number.phoneNumberId||'')===String(config.activePhoneNumberId||config.phoneNumberId))?.coexistence),
    history_sync_requested_at: storedMetaConfig(companyId).historySyncRequestedAt || null,
    history_sync_error: storedMetaConfig(companyId).historySyncError || null,
    whatsapp_numbers: config.numbers.map(number=>({
      phone_number_id:String(number.phoneNumberId||''),business_account_id:String(number.businessAccountId||''),
      friendly_name:numberNames[String(number.phoneNumberId)]||null,verified_name:number.verifiedName||null,display_phone_number:number.displayPhoneNumber||null,quality_rating:number.qualityRating||null,
      ...publicWhatsAppCredentialHealth(number),
      connected_at:number.connectedAt||null,active:String(number.phoneNumberId||'')===String(config.activePhoneNumberId||config.phoneNumberId)
    }))
  };
}

function clean(input, max = 1000) {
  return String(input || '').trim().slice(0, max);
}


// A conexão nunca autoriza respostas da IA: a ativação deve ser explícita.
function disableWhatsAppAgent(companyId) {
  transaction(() => {
    run("INSERT INTO company_agent_config(company_id,autonomy_level,followup_rules) VALUES (?,0,'{\"enabled\":false}') ON CONFLICT(company_id) DO UPDATE SET autonomy_level=0,followup_rules=json_set(followup_rules,'$.enabled',json('false')),updated_at=CURRENT_TIMESTAMP",[companyId]);
    run("UPDATE conversations SET mode='human',updated_at=? WHERE contact_id IN (SELECT id FROM contacts WHERE company_id=?)",[now(),companyId]);
    run("UPDATE scheduled_messages SET status='cancelled' WHERE status='scheduled' AND json_extract(payload,'$.automatic')=1 AND conversation_id IN (SELECT c.id FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=?)",[companyId]);
  });
}

export function saveMetaConfig(input, companyId = 1) {
  const current = storedMetaConfig(companyId);
  const currentNumbers=storedWhatsAppNumbers(current);
  const phoneNumberId=clean(input.phone_number_id,40)||current.phoneNumberId||'';
  const previous=currentNumbers.find(number=>number.phoneNumberId===String(phoneNumberId))||{};
  const next = {
    ...current,
    accessToken: clean(input.access_token, 4096) || previous.accessToken || '',
    phoneNumberId,
    businessAccountId: clean(input.business_account_id, 40) || previous.businessAccountId || '',
    appSecret: clean(input.app_secret, 512) || previous.appSecret || process.env.WHATSAPP_APP_SECRET || process.env.META_APP_SECRET || '',
    verifyToken: clean(input.verify_token, 256) || previous.verifyToken || current.verifyToken || process.env.WHATSAPP_VERIFY_TOKEN || randomBytes(24).toString('base64url'),
    apiVersion: /^v\d+\.\d+$/.test(clean(input.api_version, 12)) ? clean(input.api_version, 12) : previous.apiVersion || current.apiVersion || 'v26.0',
    connectedAt: previous.connectedAt || null,
    verifiedName: previous.verifiedName || null,
    displayPhoneNumber: previous.displayPhoneNumber || null,
    qualityRating: previous.qualityRating || null,
    registrationPin: previous.registrationPin || null,
    webhooksSubscribed: Boolean(previous.webhooksSubscribed),
    lastCheckedAt: previous.lastCheckedAt || null,
    onboardingMethod: previous.onboardingMethod || 'manual'
  };
  if (!/^\d+$/.test(next.phoneNumberId)) throw Object.assign(new Error('Phone Number ID inválido'), { statusCode: 400 });
  assertWhatsAppNumberAvailable(companyId,next.phoneNumberId);
  if (next.businessAccountId && !/^\d+$/.test(next.businessAccountId)) throw Object.assign(new Error('Business Account ID inválido'), { statusCode: 400 });
  if (!next.accessToken || !next.appSecret || !next.verifyToken) throw Object.assign(new Error('Preencha token, App Secret e token de verificação'), { statusCode: 400 });
  const sameCredential=whatsAppCredentialFingerprint(next)===whatsAppCredentialFingerprint(previous);
  next.tokenExpiresAt=sameCredential?previous.tokenExpiresAt||null:null;
  next.credentialHealth=sameCredential?previous.credentialHealth||null:null;
  next.activePhoneNumberId=next.phoneNumberId;
  next.numbers=[...currentNumbers.filter(item=>String(item.phoneNumberId)!==String(next.phoneNumberId)),{
    ...previous,
    phoneNumberId:next.phoneNumberId,businessAccountId:next.businessAccountId,accessToken:next.accessToken,
    appSecret:next.appSecret,
    verifiedName:next.verifiedName,displayPhoneNumber:next.displayPhoneNumber,qualityRating:next.qualityRating,
    registrationPin:previous.registrationPin||null,connectedAt:next.connectedAt,
    webhooksSubscribed:next.webhooksSubscribed,verifyToken:next.verifyToken,apiVersion:next.apiVersion,onboardingMethod:next.onboardingMethod,
    tokenExpiresAt:next.tokenExpiresAt,credentialHealth:next.credentialHealth
  }];
  disableWhatsAppAgent(companyId);
  persistMetaConfig(companyId, next);
  return publicMetaConfig(companyId);
}

export function selectWhatsAppNumber(companyId = 1, phoneNumberId = '') {
  const current=storedMetaConfig(companyId);const numbers=storedWhatsAppNumbers(current);
  const selected=numbers.find(item=>String(item.phoneNumberId)===String(phoneNumberId));
  if(!selected)throw Object.assign(new Error('Este número não pertence à empresa ativa.'),{statusCode:404});
  persistMetaConfig(companyId,{...current,...selected,numbers,credentialHealth:selected.credentialHealth||null,activePhoneNumberId:String(selected.phoneNumberId),phoneNumberId:String(selected.phoneNumberId),businessAccountId:String(selected.businessAccountId||''),accessToken:selected.accessToken||current.accessToken||''});
  return publicMetaConfig(companyId);
}

export async function testMetaConnection(companyId = 1) {
  const config = metaConfig(companyId);
  if (!config.accessToken || !config.phoneNumberId || !config.businessAccountId) throw Object.assign(new Error('Informe token, Phone Number ID e WABA ID antes de testar.'), { statusCode: 400 });
  const fields = 'display_phone_number,verified_name,quality_rating';
  const response = await fetch(`https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}?fields=${encodeURIComponent(fields)}`, {
    headers: { Authorization: `Bearer ${config.accessToken}` }
  });
  const payload = await response.json();
  if (!response.ok) rejectWhatsAppCredentials(companyId,config,payload,'A Meta recusou as credenciais');
  let webhooksSubscribed=false;
  if(config.businessAccountId){const subscription=await fetch(`https://graph.facebook.com/${config.apiVersion}/${config.businessAccountId}/subscribed_apps`,{method:'POST',headers:{Authorization:`Bearer ${config.accessToken}`}});const subscriptionPayload=await subscription.json().catch(()=>({}));if(!subscription.ok)rejectWhatsAppCredentials(companyId,config,subscriptionPayload,'O número foi validado, mas a Meta recusou a inscrição do webhook.');webhooksSubscribed=subscriptionPayload.success===true||subscriptionPayload.success==='true';}
  const checked={connectedAt:now(),lastCheckedAt:now(),webhooksSubscribed,verifiedName:payload.verified_name||null,displayPhoneNumber:payload.display_phone_number||null,qualityRating:payload.quality_rating||null};
  if(!updateWhatsAppCredentialHealth(companyId,config,{state:'validated',checkedAt:now()},checked))throw Object.assign(new Error('A credencial do WhatsApp foi alterada. Atualize esta tela e valide novamente.'),{statusCode:409});
  const end=new Date().toISOString().slice(0,10);const startDate=new Date();startDate.setDate(startDate.getDate()-29);
  let initialSync;try{initialSync=await syncMetaAnalytics(startDate.toISOString().slice(0,10),end,companyId);}catch(error){persistMetaConfig(companyId,{...storedMetaConfig(companyId),analyticsSyncError:error.message,lastAnalyticsSyncAttemptAt:now()});initialSync={synced:false,points:0,warning:error.message};}
  return {...publicMetaConfig(companyId),initial_sync:initialSync};
}

export async function syncMetaAnalytics(start, end, companyId = 1) {
  const config = metaConfig(companyId);
  if (!config.accessToken || !config.businessAccountId) throw Object.assign(new Error('Informe também o Business Account ID para sincronizar métricas'), { statusCode: 400 });
  const startUnix = Math.floor(new Date(`${start}T00:00:00Z`).getTime() / 1000);
  const endUnix = Math.floor(new Date(`${end}T23:59:59Z`).getTime() / 1000);
  const analytics = `analytics.start(${startUnix}).end(${endUnix}).granularity(DAY)`;
  const response = await fetch(`https://graph.facebook.com/${config.apiVersion}/${config.businessAccountId}?fields=${encodeURIComponent(analytics)}`, { headers: { Authorization: `Bearer ${config.accessToken}` } });
  const payload = await response.json();
  if (!response.ok) throw Object.assign(new Error(payload?.error?.message || 'Não foi possível obter as métricas da Meta'), { statusCode: 400 });
  for (const point of payload.analytics?.data || []) {
    const date = new Date(Number(point.start || point.start_time || 0) * 1000).toISOString().slice(0, 10);
    const values = point.data_points?.[0] || point;
    run(`INSERT INTO company_meta_metrics_daily (company_id,date,conversations_started,messages_sent,messages_delivered,messages_read,messages_received,spend_cents,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(company_id,date) DO UPDATE SET conversations_started=excluded.conversations_started,messages_sent=excluded.messages_sent,messages_delivered=excluded.messages_delivered,messages_read=excluded.messages_read,messages_received=excluded.messages_received,spend_cents=excluded.spend_cents,updated_at=excluded.updated_at`,
    [companyId,date, Number(values.conversation || values.conversations || 0), Number(values.sent || 0), Number(values.delivered || 0), Number(values.read || 0), Number(values.received || 0), Math.round(Number(values.cost || 0) * 100), now()]);
  }
  persistMetaConfig(companyId,{...storedMetaConfig(companyId),lastAnalyticsSyncedAt:now(),lastAnalyticsSyncAttemptAt:now(),analyticsSyncError:null});
  return { synced: true, points: payload.analytics?.data?.length || 0 };
}

export async function metaAdAccounts(companyId = 1, options = {}) {
  const config = options.config || metaMarketingConfig(companyId);
  if (!config.accessToken) return [];
  if(config.selectedBusinessId)return businessAssets(companyId,config,'accounts');
  const response = await fetch(`https://graph.facebook.com/${config.apiVersion}/me/adaccounts?fields=id,name,account_status,currency,timezone_name&limit=100`, { headers: { Authorization: `Bearer ${config.accessToken}` },signal:AbortSignal.timeout(10000),redirect:'error' });
  const payload = await response.json();
  if (!response.ok) throw Object.assign(new Error(payload?.error?.message || 'Não foi possível listar as contas de anúncio.'), { statusCode: 400 });
  return payload.data || [];
}

export async function metaBusinesses(companyId = 1, options = {}) {
  const config = options.config || metaMarketingConfig(companyId);
  if (!config.accessToken) return [];
  if(config.selectedBusinessId){const selected=await graphJson(`https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(config.selectedBusinessId)}?fields=id,name,verification_status,created_time`,{headers:{Authorization:`Bearer ${config.accessToken}`}},'Não foi possível confirmar a BM vinculada.');if(String(selected.id)!==String(config.selectedBusinessId))throw Object.assign(new Error('A Meta retornou outra BM.'),{statusCode:403});return [{...selected,active:true}];}
  const response = await fetch(`https://graph.facebook.com/${config.apiVersion}/me/businesses?fields=id,name,verification_status,created_time&limit=100`, { headers: { Authorization: `Bearer ${config.accessToken}` },signal:AbortSignal.timeout(10000),redirect:'error' });
  const payload = await response.json();
  if (!response.ok) throw Object.assign(new Error(payload?.error?.message || 'Não foi possível listar os portfólios empresariais.'), { statusCode: 400 });
  return (payload.data || []).map(item => ({ ...item, active: String(item.id) === String(config.selectedBusinessId || '') }));
}

export async function selectMetaBusiness(companyId = 1, businessId = '') {
  const current=metaMarketingConfig(companyId);
  if(current.selectedBusinessId&&String(current.selectedBusinessId)!==String(businessId))throw Object.assign(new Error('Este ambiente está restrito à BM vinculada. Uma nova vinculação exige reconfiguração administrativa.'),{statusCode:403});
  const businesses = await metaBusinesses(companyId);
  const selected = businesses.find(item => String(item.id) === String(businessId));
  if (!selected) throw Object.assign(new Error('Este portfólio empresarial não foi autorizado neste login.'), { statusCode: 404 });
  persistMetaMarketingConfig(companyId, { ...storedMetaMarketingConfig(companyId), selectedBusinessId: String(selected.id),selectedBusinessName:selected.name,accounts:[],pages:[],adSnapshots:[] });
  return { ...selected, active: true };
}

export async function metaAdCampaigns(companyId = 1, accountId, options = {}) {
  const config = options.config || metaMarketingConfig(companyId);
  if (!config.accessToken) return [];
  const normalized=await assertBusinessAccount(companyId,config,accountId);
  return scopedCampaigns(companyId,config,normalized,async()=>{
  const fields = 'id,name,status,effective_status,objective,start_time,stop_time,adsets.limit(25){optimization_goal,destination_type}';
  const response = await fetch(`https://graph.facebook.com/${config.apiVersion}/act_${normalized}/campaigns?fields=${encodeURIComponent(fields)}&limit=200`, { headers: { Authorization: `Bearer ${config.accessToken}` },signal:AbortSignal.timeout(10000),redirect:'error' });
  const payload = await response.json();
  if (!response.ok) throw Object.assign(new Error(payload?.error?.message || 'Não foi possível listar as campanhas.'), { statusCode: 400 });
  return payload.data || [];
  });
}

export async function metaPages(companyId = 1, includeTokens = false, options = {}) {
  const config=options.config || metaMarketingConfig(companyId);if(!config.accessToken)return [];
  const owned=config.selectedBusinessId?new Set((await businessAssets(companyId,config,'pages')).map(item=>String(item.id))):null;
  const response=await fetch(`https://graph.facebook.com/${config.apiVersion}/me/accounts?fields=id,name,category,access_token,instagram_business_account{id,username,name,profile_picture_url}&limit=100`,{headers:{Authorization:`Bearer ${config.accessToken}`},signal:AbortSignal.timeout(10000),redirect:'error'});const payload=await response.json();
  if(!response.ok)throw Object.assign(new Error(payload?.error?.message||'Não foi possível listar as páginas.'),{statusCode:400});
  return (payload.data||[]).filter(page=>!owned||owned.has(String(page.id))).map(page=>({...config.selectedBusinessId?{scope_business_id:config.selectedBusinessId}:{},id:page.id,name:page.name,category:page.category,instagram:page.instagram_business_account||null,...(includeTokens?{access_token:page.access_token}:{})}));
}

export async function metaLeadForms(companyId = 1, pageId, options = {}) {
  const pages=await metaPages(companyId,true,options);const page=pages.find(item=>String(item.id)===String(pageId));if(!page)throw Object.assign(new Error('Página não autorizada.'),{statusCode:404});
  const config=options.config || metaMarketingConfig(companyId);const response=await fetch(`https://graph.facebook.com/${config.apiVersion}/${page.id}/leadgen_forms?fields=id,name,status,created_time,leads_count&limit=100`,{headers:{Authorization:`Bearer ${page.access_token||config.accessToken}`},signal:AbortSignal.timeout(10000),redirect:'error'});const payload=await response.json();
  if(!response.ok)throw Object.assign(new Error(payload?.error?.message||'Não foi possível listar os formulários de lead.'),{statusCode:400});return payload.data||[];
}

export async function metaFormLeadIds(companyId, pageId, formId, after = '') {
  const targetPage=String(pageId||'');const targetForm=String(formId||'');
  if(!/^\d+$/.test(targetPage)||!/^\d+$/.test(targetForm))throw Object.assign(new Error('Página ou formulário inválido.'),{statusCode:400});
  if(companyForMetaPage(targetPage)!==Number(companyId))throw Object.assign(new Error('A página precisa estar vinculada exclusivamente a esta empresa antes de importar leads.'),{statusCode:409});
  const pages=await metaPages(companyId,true);const page=pages.find(item=>String(item.id)===targetPage);
  if(!page)throw Object.assign(new Error('Página não autorizada.'),{statusCode:404});
  const forms=await metaLeadForms(companyId,targetPage);
  if(!forms.some(form=>String(form.id)===targetForm))throw Object.assign(new Error('Formulário não autorizado nesta página.'),{statusCode:404});
  const cursor=String(after||'');if(cursor.length>1024||cursor&&!/^[A-Za-z0-9_=-]+$/.test(cursor))throw Object.assign(new Error('Cursor de importação inválido.'),{statusCode:400});
  const config=metaMarketingConfig(companyId);
  const params=new URLSearchParams({fields:'id',limit:'25',...(cursor?{after:cursor}:{})});
  const payload=await graphJson(`https://graph.facebook.com/${config.apiVersion}/${targetForm}/leads?${params}`,{headers:{Authorization:`Bearer ${page.access_token||config.accessToken}`}},'Não foi possível ler os leads do formulário autorizado.');
  const ids=[...new Set((payload.data||[]).map(lead=>String(lead.id||'')).filter(id=>/^\d+$/.test(id)))];
  return {ids,nextCursor:payload.paging?.next?String(payload.paging?.cursors?.after||''):null};
}

async function metaInsightResponse(url,config){
 const options={headers:{Authorization:`Bearer ${config.accessToken}`},signal:AbortSignal.timeout(10000),redirect:'error'};
 let response=await fetch(url,options);
 if(!response.ok&&String(url).includes('instagram_profile_')){
  const payload=await response.clone().json().catch(()=>({}));
  if(payload.error?.code===100&&/instagram_profile|valid.*field|nonexisting field/i.test(payload.error?.message||'')){
   await response.body?.cancel();const target=new URL(url);target.searchParams.set('fields',target.searchParams.get('fields').split(',').filter(field=>!field.startsWith('instagram_profile_')).join(','));response=await fetch(target,{...options,signal:AbortSignal.timeout(10000)});
  }
 }
 return response;
}

export async function metaAdsInsights(companyId, accountId, start, end, campaignId = '', options = {}) {
  const config = options.config || metaMarketingConfig(companyId);
  if (!config.accessToken) throw Object.assign(new Error('Conecte sua conta da Meta primeiro.'), { statusCode: 400 });
  const normalized=await assertBusinessAccount(companyId,config,accountId);
  const campaignsPromise=metaAdCampaigns(companyId,`act_${normalized}`,options);
  const campaigns=await campaignsPromise;
  if(campaignId&&!campaigns.some(c=>String(c.id)===String(campaignId))){
    if(!options.includeCampaigns)throw Object.assign(new Error('Esta campanha não pertence à conta de anúncio vinculada.'),{statusCode:403});
    campaignId='';
  }
  const optionalProfile=campaignProfile(campaigns,[],campaignId).type==='profile'?',instagram_profile_visits,instagram_profile_follow':'';
  const fields = 'date_start,date_stop,impressions,reach,clicks,inline_link_clicks,spend,cpc,cpm,ctr,actions,action_values,cost_per_action_type'+optionalProfile;
  const params = new URLSearchParams({ fields, time_increment: '1', time_range: JSON.stringify({ since: start, until: end }), limit: '500' });
  if (campaignId) params.set('filtering', JSON.stringify([{ field: 'campaign.id', operator: 'EQUAL', value: String(campaignId) }]));
  const adParams = new URLSearchParams({ fields: 'ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,impressions,reach,clicks,inline_link_clicks,spend,ctr,actions,action_values'+optionalProfile, level: 'ad', time_range: JSON.stringify({ since: start, until: end }), limit: '500' });
  if (campaignId) adParams.set('filtering', JSON.stringify([{ field: 'campaign.id', operator: 'EQUAL', value: String(campaignId) }]));
  const summaryParams=new URLSearchParams(params);summaryParams.delete('time_increment');summaryParams.set('limit','1');
  const pendingSummary=metaInsightResponse(`https://graph.facebook.com/${config.apiVersion}/act_${normalized}/insights?${summaryParams}`,config).then(async response=>response.ok?(await response.json()).data?.[0]||null:null).catch(()=>null);
  const pendingAds=metaInsightResponse(`https://graph.facebook.com/${config.apiVersion}/act_${normalized}/insights?${adParams}`,config).then(async response=>({ok:response.ok,payload:await response.json()})).catch(()=>null);
  const response = await metaInsightResponse(`https://graph.facebook.com/${config.apiVersion}/act_${normalized}/insights?${params}`,config);
  const payload = await response.json();
  if (!response.ok) {
    const cached=config.adSnapshots.find(item=>item.account_id===`act_${normalized}`&&item.range?.start===start&&item.range?.end===end&&String(item.campaign_id||'')===String(campaignId||''));
    if(cached)return {...cached,...(options.includeCampaigns?{campaigns}:{}),cached:true,warning:payload?.error?.message||'Exibindo a última sincronização disponível.'};
    throw Object.assign(new Error(payload?.error?.message || 'Não foi possível carregar as métricas de anúncios.'), { statusCode: 400 });
  }
  const daily=(payload.data||[]).map(metaRowMetrics);
  const summary=await pendingSummary;
  // Reach is not additive across days. Leave it unavailable when Meta omits the aggregate.
  const totals=summary?metaRowMetrics(summary):aggregateMetaRows(daily);
  let ads=[];const adResponse=await pendingAds;
  if(adResponse?.ok)ads=(adResponse.payload.data||[]).map(metaRowMetrics);
  const profile=campaignProfile(campaigns,ads,campaignId);ads=rankCampaignAds(ads,profile);
  const leads=options.leads ?? all(`SELECT c.id,c.name,c.phone,c.email,c.company,c.created_at,c.custom_fields FROM contacts c WHERE c.company_id=? AND c.source='meta_ads' ORDER BY c.created_at DESC LIMIT 200`,[companyId]).map(item=>{let custom={};try{custom=JSON.parse(item.custom_fields||'{}')}catch{}return {id:item.id,name:item.name,phone:item.phone,email:item.email,company:item.company,created_at:item.created_at,campaign_id:custom.meta_campaign_id||null,campaign_name:custom.meta_campaign_name||null,ad_id:custom.meta_ad_id||null,ad_name:custom.meta_ad_name||null,form_id:custom.meta_form_id||null};}).filter(item=>!campaignId||String(item.campaign_id)===String(campaignId));
  const result={ scope_business_id:config.selectedBusinessId||null,account_id: `act_${normalized}`, campaign_id: campaignId || null,campaign_profile:profile,authorized_campaign_ids:campaigns.map(c=>String(c.id)), range: { start, end }, totals, daily, ads, leads, ...(options.includeCampaigns?{campaigns}:{}), best_ad:ads[0]||null, synced_at:now() };
  if(!options.detached){const current=storedMetaMarketingConfig(companyId);const snapshots=(Array.isArray(current.adSnapshots)?current.adSnapshots:[]).filter(item=>item.account_id!==result.account_id);snapshots.push(result);
  persistMetaMarketingConfig(companyId,{...current,adSnapshots:snapshots.slice(-20),lastSyncedAt:now(),syncError:null});}
  return result;
}

export async function syncMetaMarketing(companyId = 1) {
  const accounts=await metaAdAccounts(companyId);const pages=await metaPages(companyId,true);
  const end=new Date().toISOString().slice(0,10);const startDate=new Date();startDate.setDate(startDate.getDate()-29);const start=startDate.toISOString().slice(0,10);
  const reports=await Promise.allSettled(accounts.slice(0,10).map(account=>metaAdsInsights(companyId,account.id,start,end)));
  const current=storedMetaMarketingConfig(companyId);const previousPages=Array.isArray(current.pages)?current.pages:[];
  const mergedPages=pages.map(page=>({...previousPages.find(item=>String(item.id)===String(page.id)),...page}));
  const failures=reports.filter(result=>result.status==='rejected');
  persistMetaMarketingConfig(companyId,{...storedMetaMarketingConfig(companyId),accounts,pages:mergedPages,lastSyncedAt:now(),syncError:failures.length?`${failures.length} conta(s) de anúncio não puderam ser atualizadas.`:null});
  return {synced:true,accounts:accounts.length,pages:pages.length,reports:reports.filter(result=>result.status==='fulfilled').length,warnings:failures.length};
}

export async function saveOwnMetaApplication(input,companyId,{actorId=null}={}){
 const previous=clientMetaApp(companyId),current=metaMarketingConfig(companyId);
 if(current.accessToken&&!previous&&input.replace_connection!==true)throw Object.assign(new Error('Confirme a substituição da conexão Meta deste cliente.'),{statusCode:409});
 const {app,token}=await validateClientMetaApp(companyId,input,previous?current.accessToken:'');
 if(previous&&previous.appId!==app.appId)throw Object.assign(new Error('Desconecte o aplicativo próprio atual antes de trocar o App ID.'),{statusCode:409});
 const headers={Authorization:`Bearer ${token}`};let pages=[],accounts=[];
 if(app.permissions.includes('pages_show_list')){const payload=await graphJson('https://graph.facebook.com/v26.0/me/accounts?fields=id,name,category,access_token,instagram_business_account{id,username,name,profile_picture_url}&limit=100',{headers},'Não foi possível validar as páginas autorizadas.');pages=(payload.data||[]).map(page=>({...page,instagram:page.instagram_business_account||null}));}
 if(app.permissions.includes('ads_read')||app.permissions.includes('ads_management')){const payload=await graphJson('https://graph.facebook.com/v26.0/me/adaccounts?fields=id,name,account_status,currency,timezone_name&limit=100',{headers},'Não foi possível validar as contas de anúncio.');accounts=payload.data||[];}
 for(const page of pages){const owner=companyForMetaPage(page.id);if(owner&&owner!==Number(companyId))throw Object.assign(new Error('Uma página autorizada já está vinculada a outro cliente. Revise os ativos compartilhados com este aplicativo.'),{statusCode:409});}
 transaction(()=>{storeClientMetaApp(companyId,app);persistMetaMarketingConfig(companyId,{accessToken:token,apiVersion:'v26.0',permissions:app.permissions,connectedAt:now(),pages,accounts,adSnapshots:[],lastSyncedAt:null,syncError:null});if(!previous){run('DELETE FROM instagram_connections WHERE company_id=?',[companyId]);run('DELETE FROM settings WHERE key=?',[`integration:instagram-oauth:${companyId}`]);}run("INSERT INTO security_events(user_id,event_type,details) VALUES (?,'client_meta_app_connected',?)",[actorId,JSON.stringify({company_id:Number(companyId),app_id:app.appId})]);});
 return clientMetaAppStatus(companyId);
}
export function disconnectOwnMetaApplication(companyId,{actorId=null}={}){transaction(()=>{removeClientMetaApp(companyId);persistMetaMarketingConfig(companyId,{disconnected:true});run('DELETE FROM settings WHERE key=?',[`integration:instagram-oauth:${companyId}`]);run('DELETE FROM instagram_connections WHERE company_id=?',[companyId]);run("INSERT INTO security_events(user_id,event_type,details) VALUES (?,'client_meta_app_disconnected',?)",[actorId,JSON.stringify({company_id:Number(companyId)})]);});return clientMetaAppStatus(companyId);}

function oauthState(payload) { const encoded=Buffer.from(JSON.stringify(payload)).toString('base64url');const signature=createHmac('sha256',key()).update(encoded).digest('base64url');return `${encoded}.${signature}`; }
function parseOauthState(value) { const [encoded,signature]=String(value||'').split('.');const expected=createHmac('sha256',key()).update(encoded||'').digest();const received=Buffer.from(signature||'','base64url');if(!encoded||received.length!==expected.length||!timingSafeEqual(received,expected))throw Object.assign(new Error('Estado OAuth inválido.'),{statusCode:400});const payload=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'));if(payload.expires<Date.now())throw Object.assign(new Error('Autorização expirada.'),{statusCode:400});return payload; }
function metaOauthConfig(companyId=null){
  const own=companyId?clientMetaApp(companyId):null;
  if(own)return {appId:own.appId,appSecret:own.appSecret,redirectUri:`${String(process.env.PUBLIC_URL||'https://atenva.com.br').replace(/\/+$/,'')}/api/integrations/meta/callback`,apiVersion:'v26.0',leadRetrievalEnabled:own.permissions.includes('leads_retrieval'),techProviderApproved:false,marketingLoginConfigId:'',whatsappEmbeddedSignupConfigId:'',scopes:own.permissions.join(','),own:true};
  const requested=String(process.env.META_OAUTH_SCOPES||'ads_read,business_management,pages_show_list,pages_read_engagement').split(',').map(scope=>scope.trim()).filter(Boolean);
  // A Meta rejeita o diálogo inteiro quando leads_retrieval ainda não foi liberado
  // para o aplicativo. Mantemos a conexão básica funcional e habilitamos leads
  // somente após a aprovação explícita no painel da Meta.
  const allowLeadRetrieval=process.env.META_ENABLE_LEADS_RETRIEVAL==='true';
  const guarded=new Set(['leads_retrieval','pages_manage_metadata','pages_manage_ads']);
  const scopes=[...new Set(requested.filter(scope=>!guarded.has(scope)||allowLeadRetrieval).concat(allowLeadRetrieval?['leads_retrieval','pages_manage_metadata','pages_manage_ads']:[]))].join(',');
  const legacyConfigId=String(process.env.META_BUSINESS_LOGIN_CONFIG_ID||'').trim();
  const publicUrl=String(process.env.PUBLIC_URL||'https://atenva.vercel.app').trim().replace(/\/+$/,'');
  return {
    appId:String(process.env.META_APP_ID||'').trim(),
    appSecret:String(process.env.META_APP_SECRET||process.env.WHATSAPP_APP_SECRET||'').trim(),
    redirectUri:String(process.env.META_REDIRECT_URI||`${publicUrl}/api/integrations/meta/callback`).trim(),
    apiVersion:String(process.env.WHATSAPP_API_VERSION||process.env.META_API_VERSION||'v26.0').trim(),
    // O login de Marketing e o Embedded Signup são configurações diferentes
    // no painel da Meta. Compartilhar um único ID faz o botão do WhatsApp abrir
    // somente ativos de anúncios, sem devolver WABA e número de telefone.
    marketingLoginConfigId:String(process.env.META_MARKETING_LOGIN_CONFIG_ID||legacyConfigId).trim(),
    whatsappEmbeddedSignupConfigId:String(process.env.META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID||'').trim(),
    techProviderApproved:process.env.META_TECH_PROVIDER_APPROVED==='true',
    scopes,
    leadRetrievalEnabled:allowLeadRetrieval
  };
}
function whatsappOauthConfig(){
  const dedicatedAppId=String(process.env.META_WHATSAPP_APP_ID||'').trim();
  const legacy=metaOauthConfig();
  return {
    appId:dedicatedAppId||legacy.appId,
    // A new app must never exchange codes using the Marketing app's secret.
    appSecret:dedicatedAppId?String(process.env.META_WHATSAPP_APP_SECRET||'').trim():legacy.appSecret,
    apiVersion:String(process.env.WHATSAPP_API_VERSION||legacy.apiVersion).trim(),
    whatsappEmbeddedSignupConfigId:String(process.env.META_WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID||'').trim(),
    techProviderApproved:dedicatedAppId?process.env.META_WHATSAPP_TECH_PROVIDER_APPROVED==='true':legacy.techProviderApproved
  };
}
export function metaOauthStatus(companyId=null){const cfg=metaOauthConfig(companyId);const whatsapp=whatsappOauthConfig();return {
  own_app:Boolean(cfg.own),
  configured:Boolean(cfg.appId&&cfg.appSecret),
  redirect_uri:cfg.redirectUri,
  lead_retrieval_enabled:cfg.leadRetrievalEnabled,
  app_id:cfg.appId,
  api_version:cfg.apiVersion,
  marketing_login_config_id:cfg.marketingLoginConfigId,
  whatsapp_app_id:whatsapp.appId,
  whatsapp_api_version:whatsapp.apiVersion,
  whatsapp_embedded_signup_config_id:whatsapp.whatsappEmbeddedSignupConfigId,
  tech_provider_approved:whatsapp.techProviderApproved,
  // Mantém o contrato do cliente web durante a migração.
  business_login_config_id:whatsapp.whatsappEmbeddedSignupConfigId,
  marketing_login_configured:Boolean(cfg.appId&&cfg.appSecret),
  embedded_signup_configured:Boolean(whatsapp.appId&&whatsapp.appSecret&&whatsapp.whatsappEmbeddedSignupConfigId),
  embedded_signup_production_ready:Boolean(whatsapp.appId&&whatsapp.appSecret&&whatsapp.whatsappEmbeddedSignupConfigId&&whatsapp.techProviderApproved),
  embedded_signup_version:'4',
  coexistence_supported:true
};}
export function metaAuthorizationUrl(user,redirectUriOverride='',options={}){
 const cfg=metaOauthConfig(user.companyId);if(cfg.own)throw Object.assign(new Error('Atualize o token pelo formulário Aplicativo próprio deste cliente.'),{statusCode:409});if(!cfg.appId||!cfg.appSecret)throw Object.assign(new Error('O login Meta ainda não foi configurado pelo administrador.'),{statusCode:503});
 const redirectUri=String(redirectUriOverride||cfg.redirectUri).trim();const nonce=randomBytes(24).toString('hex');const expires=Date.now()+10*60_000;
 const payload={userId:user.id,companyId:user.companyId,redirectUri,expires,nonce,...(options.instagram?{kind:'instagram'}:{})};
 const params=new URLSearchParams({client_id:cfg.appId,redirect_uri:redirectUri,response_type:'code',state:oauthState(payload)});
 if(options.instagram){
  const configId=String(process.env.META_INSTAGRAM_LOGIN_CONFIG_ID||(cfg.appId==='1583406703560466'?'989440830871939':''));
  if(!configId)throw Object.assign(new Error('Configure o login unificado do Instagram no aplicativo Meta.'),{statusCode:503});
  params.set('config_id',configId);params.set('override_default_response_type','true');params.set('prompt','login');
  run('DELETE FROM instagram_oauth_states WHERE expires_at<?',[Date.now()]);
  run('INSERT INTO instagram_oauth_states(nonce_hash,company_id,user_id,expires_at) VALUES (?,?,?,?)',[createHash('sha256').update(nonce).digest('hex'),user.companyId,user.id,expires]);
 }else if(cfg.marketingLoginConfigId){params.set('config_id',cfg.marketingLoginConfigId);params.set('override_default_response_type','true');}else params.set('scope',cfg.scopes);
 return `https://www.facebook.com/${cfg.apiVersion}/dialog/oauth?${params}`;
}
export async function completeMetaAuthorization({code,state,user}){const parsed=parseOauthState(state);if(Number(parsed.userId)!==Number(user.id)||Number(parsed.companyId)!==Number(user.companyId))throw Object.assign(new Error('Esta autorização pertence a outro perfil.'),{statusCode:403});if(parsed.kind==='instagram'){const {completeInstagramAuthorization}=await import('./instagram.js');return completeInstagramAuthorization(code,user,parsed);}if(clientMetaApp(user.companyId))throw Object.assign(new Error('A configuração Meta mudou. Atualize as credenciais do aplicativo próprio.'),{statusCode:409});const cfg=metaOauthConfig();const redirectUri=String(parsed.redirectUri||cfg.redirectUri).trim();const params=new URLSearchParams({client_id:cfg.appId,client_secret:cfg.appSecret,redirect_uri:redirectUri,code});const response=await fetch(`https://graph.facebook.com/${cfg.apiVersion}/oauth/access_token?${params}`);const token=await response.json();if(!response.ok)throw Object.assign(new Error(token.error?.message||'A Meta recusou a autorização.'),{statusCode:400});persistMetaMarketingConfig(user.companyId,{...storedMetaMarketingConfig(user.companyId),accessToken:token.access_token,apiVersion:cfg.apiVersion,connectedAt:now()});let leadWarning;if(cfg.leadRetrievalEnabled){try{await activateMetaLeadRetrieval(user.companyId);}catch(error){leadWarning=error.message;}}let initialSync;try{initialSync=await syncMetaMarketing(user.companyId);}catch(error){persistMetaMarketingConfig(user.companyId,{...storedMetaMarketingConfig(user.companyId),syncError:error.message,lastSyncAttemptAt:now()});initialSync={synced:false,accounts:0,pages:0,reports:0,warning:error.message};}if(leadWarning)initialSync={...initialSync,warning:[initialSync.warning,leadWarning].filter(Boolean).join("; ")};return {...publicMetaConfig(user.companyId),initial_sync:initialSync};}

export function verifyMetaLeadSignature(rawBody, signature) {
  const secret=String(process.env.META_APP_SECRET||'').trim();
  if(!secret||!signature?.startsWith('sha256='))return false;
  const expected=createHmac('sha256',secret).update(rawBody).digest();
  const received=Buffer.from(signature.slice(7),'hex');
  return received.length===expected.length&&timingSafeEqual(received,expected);
}

export function verifyMetaLeadChallenge(query={}) {
  const expected=String(process.env.META_LEADS_VERIFY_TOKEN||process.env.WHATSAPP_VERIFY_TOKEN||'').trim();
  return query['hub.mode']==='subscribe'&&expected&&query['hub.verify_token']===expected ? String(query['hub.challenge']||'') : null;
}

export function companyForMetaPage(pageId) {
  const target=String(pageId||'');
  if(!target)return null;
  // A Page may be visible to an agency in several profiles. Its webhook does
  // not identify the destination tenant, so an ambiguous binding must never
  // route personal lead data to whichever profile happened to be stored first.
  const owners=new Set(storedMarketingConfigs()
    .filter(item=>item.config.pages?.some(page=>String(page.id)===target&&scopedAsset(page,item.config.selectedBusinessId)))
    .map(item=>item.companyId));
  return owners.size===1?[...owners][0]:null;
}

export async function activateMetaLeadRetrieval(companyId = 1) {
  const cfg=metaOauthConfig(companyId);
  if(!cfg.leadRetrievalEnabled)throw Object.assign(new Error('A permissão leads_retrieval ainda não foi liberada para este aplicativo na Meta.'),{statusCode:409});
  const marketing=metaMarketingConfig(companyId);
  if(!marketing.accessToken)throw Object.assign(new Error('Conecte a conta Meta antes de ativar os leads.'),{statusCode:400});
  const pages=await metaPages(companyId,true);
  const saved=[];
  for(const page of pages){
    const result=await graphJson(`https://graph.facebook.com/${marketing.apiVersion}/${encodeURIComponent(page.id)}/subscribed_apps?subscribed_fields=leadgen`,{method:'POST',headers:{Authorization:`Bearer ${page.access_token||marketing.accessToken}`}},`Não foi possível ativar leads da página ${page.name}.`);
    saved.push({...page,leadWebhookSubscribed:result.success===true||result.success==='true'});
  }
  persistMetaMarketingConfig(companyId,{...storedMetaMarketingConfig(companyId),accessToken:marketing.accessToken,apiVersion:marketing.apiVersion,connectedAt:marketing.connectedAt||now(),pages:saved,leadsActivatedAt:now()});
  return {active:saved.some(page=>page.leadWebhookSubscribed),pages:saved.map(({access_token,...page})=>page)};
}

export async function fetchMetaLead(companyId,pageId,leadgenId) {
  const marketing=metaMarketingConfig(companyId);
  const page=marketing.pages.find(item=>String(item.id)===String(pageId));
  if(!page?.access_token)throw Object.assign(new Error('A página do lead não está vinculada a esta empresa.'),{statusCode:404});
  const fields='id,created_time,ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,form_id,field_data,platform';
  return graphJson(`https://graph.facebook.com/${marketing.apiVersion}/${encodeURIComponent(String(leadgenId))}?fields=${encodeURIComponent(fields)}`,{headers:{Authorization:`Bearer ${page.access_token}`}},'Não foi possível recuperar os dados deste lead na Meta.');
}

async function graphJson(url, options, fallbackMessage) {
  let response;
  try { response = await fetch(url, { ...options, signal:options?.signal || AbortSignal.timeout(15_000) }); }
  catch { throw Object.assign(new Error('A Meta demorou para responder. Tente novamente; sua conexão anterior foi preservada.'), {statusCode:504}); }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload?.error?.message || fallbackMessage), { statusCode: 400, metaError: payload?.error || null });
  return payload;
}

export async function connectWhatsAppDirect(input, companyId, callbackUrl) {
  const appId=clean(input.app_id,40);
  const accessToken=clean(input.access_token,4096);
  const appSecret=clean(input.app_secret,512);
  const phoneNumberId=clean(input.phone_number_id,40);
  const businessAccountId=clean(input.business_account_id,40);
  if(![appId,phoneNumberId,businessAccountId].every(value=>/^\d+$/.test(value)))throw Object.assign(new Error('Informe App ID, ID do número e ID da conta WhatsApp válidos.'),{statusCode:400});
  if(!accessToken||!appSecret)throw Object.assign(new Error('Informe o token de acesso e a chave secreta do aplicativo da sua empresa.'),{statusCode:400});
  const callback=new URL(callbackUrl);
  if(callback.protocol!=='https:'&&!(process.env.NODE_ENV!=='production'&&['localhost','127.0.0.1'].includes(callback.hostname)))throw Object.assign(new Error('A conexão exige um endereço público HTTPS do Atenva.'),{statusCode:400});
  assertWhatsAppNumberAvailable(companyId,phoneNumberId);
  const apiVersion=metaOauthConfig().apiVersion;
  const base=`https://graph.facebook.com/${apiVersion}`;
  const headers={Authorization:`Bearer ${accessToken}`};
  const appHeaders={Authorization:`Bearer ${appId}|${appSecret}`};
  const tokenUrl=new URL(`${base}/debug_token`);tokenUrl.searchParams.set('input_token',accessToken);
  const [debug,phones,appSubscriptions]=await Promise.all([
    graphJson(tokenUrl.toString(),{headers:appHeaders},'Não foi possível validar o token e o aplicativo da sua empresa.'),
    graphJson(`${base}/${businessAccountId}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating&limit=100`,{headers},'O token não tem acesso à conta WhatsApp informada.'),
    graphJson(`${base}/${appId}/subscriptions`,{headers:appHeaders},'Não foi possível verificar os webhooks do aplicativo informado.')
  ]);
  if(debug.data?.is_valid!==true||String(debug.data.app_id)!==appId)throw Object.assign(new Error('O token é inválido ou pertence a outro aplicativo. Gere o token no aplicativo informado.'),{statusCode:400});
  const missing=['whatsapp_business_management','whatsapp_business_messaging'].filter(scope=>!debug.data.scopes?.includes(scope));
  if(missing.length)throw Object.assign(new Error(`O token precisa das permissões: ${missing.join(', ')}.`),{statusCode:400});
  if(debug.data.expires_at&&Number(debug.data.expires_at)*1000<=Date.now())throw Object.assign(new Error('O token expirou. Gere uma nova credencial na Meta.'),{statusCode:400});
  const phone=(phones.data||[]).find(item=>String(item.id)===phoneNumberId);
  if(!phone)throw Object.assign(new Error('O número não pertence à conta WhatsApp autorizada. Confira os dois IDs.'),{statusCode:403});
  if(!Array.isArray(appSubscriptions.data))throw Object.assign(new Error('A Meta não confirmou a configuração do webhook do aplicativo.'),{statusCode:502});
  const verifyToken=managedWhatsAppVerifyToken(companyId);
  const subscription=appSubscriptions.data.find(item=>item.object==='whatsapp_business_account');
  const fields=(subscription?.fields||[]).map(item=>typeof item==='string'?item:item.name).filter(Boolean);
  const requiredFields=['messages','smb_message_echoes'];
  if(!subscription?.active||requiredFields.some(field=>!fields.includes(field))){
    if(subscription?.active&&subscription.callback_url&&subscription.callback_url!==callback.toString())throw Object.assign(new Error('Esse aplicativo usa outro webhook sem o evento messages. Ative messages na configuração atual da Meta e tente novamente.'),{statusCode:409});
    const result=await graphJson(`${base}/${appId}/subscriptions`,{method:'POST',headers:appHeaders,body:new URLSearchParams({object:'whatsapp_business_account',callback_url:callback.toString(),verify_token:verifyToken,fields:[...new Set([...fields,...requiredFields])].join(',')})},'A Meta não confirmou o webhook do aplicativo. Configure o produto WhatsApp nesse aplicativo e tente novamente.');
    if(result.success!==true&&result.success!=='true')throw Object.assign(new Error('O aplicativo não confirmou a ativação dos eventos de mensagem.'),{statusCode:502});
  }
  // Subscribe first, then set the WABA override for the customer's account.
  for(const body of [null,{override_callback_uri:callback.toString(),verify_token:verifyToken}]){
    const result=await graphJson(`${base}/${businessAccountId}/subscribed_apps`,{method:'POST',headers,...(body?{body:new URLSearchParams(body)}:{})},'A Meta não confirmou o recebimento de mensagens no Atenva. Confira as permissões e a configuração do WhatsApp na Meta.');
    if(result.success!==true&&result.success!=='true')throw Object.assign(new Error('A Meta não confirmou a assinatura do webhook da conta WhatsApp.'),{statusCode:502});
  }
  const current=storedMetaConfig(companyId);
  const connectedAt=now();
  const numbers=storedWhatsAppNumbers(current);
  const number={...numbers.find(item=>String(item.phoneNumberId)===phoneNumberId),accessToken,appId,appSecret,phoneNumberId,businessAccountId,verifyToken,apiVersion,webhooksSubscribed:true,onboardingMethod:'direct_cloud_api',verifiedName:phone.verified_name||null,displayPhoneNumber:phone.display_phone_number||null,qualityRating:phone.quality_rating||null,connectedAt,tokenExpiresAt:debug.data.expires_at?new Date(Number(debug.data.expires_at)*1000).toISOString():null,credentialHealth:null};
  disableWhatsAppAgent(companyId);
  persistMetaConfig(companyId,{...current,...number,verifyToken,apiVersion,activePhoneNumberId:phoneNumberId,webhooksSubscribed:true,lastCheckedAt:connectedAt,onboardingMethod:'direct_cloud_api',numbers:[...numbers.filter(item=>String(item.phoneNumberId)!==phoneNumberId),number]});
  return {...publicMetaConfig(companyId),next_step:'Envie uma mensagem de outro celular para esse número e responda pela aba Conversas.',token_expires_at:number.tokenExpiresAt};
}

async function requestCoexistenceSync({ apiVersion, phoneNumberId, accessToken }) {
  const headers={Authorization:`Bearer ${accessToken}`,'Content-Type':'application/json'};
  const results={};
  for(const syncType of ['smb_app_state_sync','history']){
    try{
      const response=await graphJson(`https://graph.facebook.com/${apiVersion}/${encodeURIComponent(phoneNumberId)}/smb_app_data`,{
        method:'POST',headers,body:JSON.stringify({messaging_product:'whatsapp',sync_type:syncType})
      },`O WhatsApp foi conectado, mas a sincronização ${syncType==='history'?'do histórico':'dos contatos'} não pôde ser iniciada.`);
      results[syncType]={requested:true,request_id:response.request_id||null};
    }catch(error){results[syncType]={requested:false,error:error.message};}
  }
  return results;
}

export async function completeWhatsAppEmbeddedSignup({ code, wabaId, phoneNumberId, onboardingType = 'cloud_api', companyId = 1 }) {
  const cfg = whatsappOauthConfig();
  if (!cfg.appId || !cfg.appSecret || !cfg.whatsappEmbeddedSignupConfigId) throw Object.assign(new Error('O Embedded Signup ainda não foi configurado pela Atenva.'), { statusCode: 503 });
  if (!String(code || '').trim()) throw Object.assign(new Error('A Meta não devolveu o código de autorização.'), { statusCode: 400 });
  if (!/^\d+$/.test(String(wabaId || ''))) throw Object.assign(new Error('A Meta não devolveu uma conta WhatsApp válida.'), { statusCode: 400 });
  if (phoneNumberId && !/^\d+$/.test(String(phoneNumberId))) throw Object.assign(new Error('A Meta devolveu um número de telefone inválido.'), { statusCode: 400 });

  const tokenParams = new URLSearchParams({ client_id: cfg.appId, client_secret: cfg.appSecret, code: String(code) });
  const token = await graphJson(`https://graph.facebook.com/${cfg.apiVersion}/oauth/access_token?${tokenParams}`, {}, 'Não foi possível concluir o login do WhatsApp.');
  if (!token.access_token) throw Object.assign(new Error('A Meta não devolveu uma credencial de acesso.'), { statusCode: 400 });
  const headers = { Authorization: `Bearer ${token.access_token}` };

  await graphJson(`https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(String(wabaId))}?fields=id,name`, { headers }, 'A conta WhatsApp selecionada não está acessível.');
  const phones = await graphJson(`https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(String(wabaId))}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating,is_on_biz_app,platform_type&limit=100`, { headers }, 'Não foi possível consultar os números desta conta WhatsApp.');
  const availablePhones=Array.isArray(phones.data)?phones.data:[];
  const isCoexistence=onboardingType==='coexistence'||!phoneNumberId;
  const phone = phoneNumberId
    ? availablePhones.find(item => String(item.id) === String(phoneNumberId))
    : availablePhones.find(item=>item.is_on_biz_app===true)||(availablePhones.length===1?availablePhones[0]:null);
  if (!phone) throw Object.assign(new Error(phoneNumberId?'O número selecionado não pertence à conta WhatsApp autorizada.':'A conta possui mais de um número. Selecione o número novamente no fluxo da Meta.'), { statusCode: 403 });
  phoneNumberId=String(phone.id);
  assertWhatsAppNumberAvailable(companyId,phoneNumberId);

  const subscription = await graphJson(`https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(String(wabaId))}/subscribed_apps`, { method: 'POST', headers }, 'A Meta recusou a ativação do webhook para esta conta.');
  if (!(subscription.success === true || subscription.success === 'true')) throw Object.assign(new Error('A Meta não confirmou a ativação do webhook.'), { statusCode: 400 });

  const current = storedMetaConfig(companyId);
  const existingNumbers=storedWhatsAppNumbers(current);
  const existingNumber=existingNumbers.find(item=>String(item.phoneNumberId)===String(phoneNumberId));
  const sameRegisteredNumber = isCoexistence||Boolean(existingNumber?.registrationPin)||(String(current.phoneNumberId || '') === String(phoneNumberId) && Boolean(current.registrationPin));
  const registrationPin = existingNumber?.registrationPin || (sameRegisteredNumber ? current.registrationPin : String(randomInt(100000, 1000000)));
  if (!sameRegisteredNumber) await graphJson(`https://graph.facebook.com/${cfg.apiVersion}/${encodeURIComponent(String(phoneNumberId))}/register`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', pin: registrationPin })
  }, 'O número foi autorizado, mas não pôde ser registrado na Cloud API.');

  const coexistenceSync=isCoexistence?await requestCoexistenceSync({apiVersion:cfg.apiVersion,phoneNumberId:String(phoneNumberId),accessToken:token.access_token}):null;
  const connectedNumber={
    ...existingNumber,
    accessToken:token.access_token,appId:cfg.appId,phoneNumberId:String(phoneNumberId),businessAccountId:String(wabaId),
    appSecret:cfg.appSecret,apiVersion:cfg.apiVersion,webhooksSubscribed:true,verifyToken:current.verifyToken||process.env.WHATSAPP_VERIFY_TOKEN||randomBytes(24).toString('base64url'),onboardingMethod:isCoexistence?'embedded_signup_coexistence':'embedded_signup',
    verifiedName:phone.verified_name||null,displayPhoneNumber:phone.display_phone_number||null,qualityRating:phone.quality_rating||null,
    registrationPin:isCoexistence?null:registrationPin,connectedAt:now(),coexistence:isCoexistence,
    platformType:phone.platform_type||null,isOnBizApp:Boolean(phone.is_on_biz_app),tokenExpiresAt:token.expires_in?new Date(Date.now()+Number(token.expires_in)*1000).toISOString():null,credentialHealth:null
  };
  disableWhatsAppAgent(companyId);
  persistMetaConfig(companyId, {
    ...current,
    accessToken: token.access_token,
    phoneNumberId: String(phoneNumberId),
    businessAccountId: String(wabaId),
    appSecret: cfg.appSecret,
    verifyToken: connectedNumber.verifyToken,
    apiVersion: cfg.apiVersion,
    connectedAt: now(),
    lastCheckedAt: now(),
    credentialHealth:null,
    tokenExpiresAt:connectedNumber.tokenExpiresAt,
    webhooksSubscribed: true,
    verifiedName: phone.verified_name || null,
    displayPhoneNumber: phone.display_phone_number || null,
    qualityRating: phone.quality_rating || null,
    registrationPin:isCoexistence?null:registrationPin,
    onboardingMethod: isCoexistence?'embedded_signup_coexistence':'embedded_signup',activePhoneNumberId:String(phoneNumberId),
    historySyncRequestedAt:isCoexistence?now():current.historySyncRequestedAt||null,
    historySyncRequests:coexistenceSync||current.historySyncRequests||null,
    historySyncError:isCoexistence&&Object.values(coexistenceSync||{}).some(item=>!item.requested)?Object.values(coexistenceSync).filter(item=>item.error).map(item=>item.error).join(' · '):null,
    numbers:[...existingNumbers.filter(item=>String(item.phoneNumberId)!==String(phoneNumberId)),connectedNumber]
  });
  const end=new Date().toISOString().slice(0,10);const startDate=new Date();startDate.setDate(startDate.getDate()-29);
  let initialSync;try{initialSync=await syncMetaAnalytics(startDate.toISOString().slice(0,10),end,companyId);}catch(error){persistMetaConfig(companyId,{...storedMetaConfig(companyId),analyticsSyncError:error.message,lastAnalyticsSyncAttemptAt:now()});initialSync={synced:false,points:0,warning:error.message};}
  return {...publicMetaConfig(companyId),initial_sync:initialSync};
}

export async function disconnectWhatsAppOfficial(companyId = 1) {
  const config = metaConfig(companyId);
  if (config.accessToken && config.businessAccountId) {
    await fetch(`https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(config.businessAccountId)}/subscribed_apps`, { method: 'DELETE', headers: { Authorization: `Bearer ${config.accessToken}` } }).catch(() => null);
  }
  persistMetaConfig(companyId, { appSecret: process.env.META_APP_SECRET || process.env.WHATSAPP_APP_SECRET || '', verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || randomBytes(24).toString('base64url'), apiVersion: config.apiVersion });
  return publicMetaConfig(companyId);
}




