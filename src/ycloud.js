import {assertVoiceNoteFormat} from './voice-note-format.js';
import {validateMediaRange,mediaError} from './media-stream.js';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { all, get, now, run, transaction } from './db.js';
import { companyForMetaIdentifiers } from './integrations.js';

// YCloud TP Lite hosts Meta authorization with YCloud's approved application.
// The provider must enable TP Lite for Atenva; credentials alone are not proof
// that onboarding is enabled. Never expose these account-wide secrets to clients.
const API = 'https://api.ycloud.com/v2';
const settingKey = companyId => `integration:ycloud:${companyId}`;
const fail = (message, statusCode = 400, code = 'YCLOUD_INVALID_REQUEST') => Object.assign(new Error(message), { statusCode, code, retryable: false });
const e164 = value => {
  const digits = String(value || '').replace(/^\+/, '');
  return /^\d{10,15}$/.test(digits) ? `+${digits}` : null;
};
const readable = value => { try { return JSON.parse(value || '{}'); } catch { return {}; } };
function assertCompany(companyId) {
  const id = Number(companyId);
  if (!Number.isSafeInteger(id) || id < 1 || !get("SELECT id FROM company_profiles WHERE id=? AND status IN ('active','trial')", [id])) throw fail('Empresa Atenva inválida ou inativa.', 404);
  return id;
}
function stored(companyId) { return readable(get('SELECT value FROM settings WHERE key=?', [settingKey(companyId)])?.value); }
function persist(companyId, config) {
  run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at', [settingKey(companyId), JSON.stringify(config), now()]);
}
function companyConfigs() {
  // Keep suspended tenants in ownership checks: suspension must never make a
  // customer's number available for assignment to a different tenant.
  return all("SELECT s.key,s.value FROM settings s JOIN company_profiles c ON c.id=CAST(substr(s.key,20) AS INTEGER) WHERE s.key LIKE 'integration:ycloud:%'")
    .map(row => ({ companyId: Number(row.key.split(':').at(-1)), config: readable(row.value) }));
}
function encryptionKey() {
  const secret = process.env.INTEGRATION_ENCRYPTION_KEY || process.env.SESSION_SECRET;
  if (!secret) throw fail('A Atenva precisa configurar a chave de criptografia das integrações.', 503, 'YCLOUD_ENCRYPTION_NOT_CONFIGURED');
  return createHash('sha256').update(secret).digest();
}
function encryptCredentials(companyId, value) {
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(Buffer.from(`ycloud:${companyId}`));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}
function decryptCredentials(companyId, value) {
  if (!value) return null;
  try {
    const [version, iv, tag, payload] = value.split('.'); if (version !== 'v1') return null;
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'));
    decipher.setAAD(Buffer.from(`ycloud:${companyId}`)); decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return JSON.parse(Buffer.concat([decipher.update(Buffer.from(payload, 'base64url')), decipher.final()]).toString('utf8'));
  } catch { return null; }
}
function companyCredentials(companyId) { return decryptCredentials(companyId, stored(companyId).credentials); }
function centralConfigured() {
  return process.env.YCLOUD_ENABLED === 'true' && Boolean(process.env.YCLOUD_API_KEY?.trim() && process.env.YCLOUD_WEBHOOK_SECRET?.trim());
}
export function ycloudConfigured(companyId) {
  if (companyId != null) {
    const config = stored(companyId);
    // A broken/revoked tenant credential can never fall back to Atenva's key.
    if (config.credentials) { const credentials = companyCredentials(companyId); return Boolean(credentials?.apiKey && credentials?.webhookSecret); }
    return centralConfigured();
  }
  return centralConfigured() || companyConfigs().some(item => {
    const credentials = decryptCredentials(item.companyId, item.config.credentials);
    return Boolean(credentials?.apiKey && credentials?.webhookSecret);
  });
}
function assertConfigured(companyId) {
  if (!(companyId == null ? centralConfigured() : ycloudConfigured(companyId))) throw fail('A conexão simplificada do WhatsApp ainda precisa ser ativada pela Atenva junto ao provedor.', 503, 'YCLOUD_NOT_CONFIGURED');
}
function saveReadiness(available) {
  run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at', ['integration:ycloud:readiness', JSON.stringify({ available, checkedAt: now() }), now()]);
}
function onboardingAvailable() {
  const readiness = readable(get('SELECT value FROM settings WHERE key=?', ['integration:ycloud:readiness'])?.value);
  return centralConfigured() && (typeof readiness.available === 'boolean' ? readiness.available : process.env.YCLOUD_ONBOARDING_ENABLED === 'true');
}
export function ycloudStatus(companyId) {
  const config = stored(assertCompany(companyId));
  const numbers = (config.wabas || []).flatMap(waba => (waba.numbers || []).map(number => ({ ...number, businessAccountId: waba.id, paymentMethodAttached: waba.paymentMethodAttached === true })));
  const configured = ycloudConfigured(companyId);
  const connected = configured && numbers.some(number => number.status === 'CONNECTED');
  return { provider: 'ycloud', configured, enabled: Boolean(config.credentials) || process.env.YCLOUD_ENABLED === 'true', onboarding_available: !config.credentials && onboardingAvailable(), connected, connection_method: config.credentials ? 'ycloud_account' : 'partner_direct_link',
    connected_at: config.connectedAt || null, last_synced_at: config.lastSyncedAt || null, active_phone_number_id: config.activePhoneNumberId || '', numbers,
    pending: Boolean((config.customerId || config.credentials) && !numbers.length), activation_required: !configured, account_connected: Boolean(config.credentials && configured), webhooks_subscribed: Boolean(config.credentials && companyCredentials(companyId)?.webhookSecret) };
}
async function request(path, { method = 'GET', body, form, delivery = false, companyId, apiKey } = {}) {
  if (!apiKey) assertConfigured(companyId);
  const config = !apiKey&&companyId != null ? stored(companyId) : {};
  const token = apiKey || (config.credentials ? companyCredentials(companyId)?.apiKey : process.env.YCLOUD_API_KEY?.trim());
  if (!token) throw fail('A chave da integração WhatsApp está indisponível.', 503, 'YCLOUD_NOT_CONFIGURED');
  let response;
  try {
    response = await fetch(`${API}${path}`, { method, headers: { 'X-API-Key': token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : form ? { body: form } : {}), signal: AbortSignal.timeout(20_000), redirect: 'error' });
  } catch (error) {
    throw fail(delivery ? 'O provedor não confirmou o envio. Confira o histórico antes de reenviar.' : 'Não foi possível consultar o provedor do WhatsApp. Tente novamente.', 502, delivery ? 'DELIVERY_UNKNOWN' : 'YCLOUD_UNAVAILABLE');
  }
  let result;
  try { result = await response.json(); } catch { throw fail('O provedor retornou uma resposta inválida.', 502, delivery ? 'DELIVERY_UNKNOWN' : 'YCLOUD_INVALID_RESPONSE'); }
  if (!response.ok) {
    const error = fail(response.status === 401 || response.status === 403
      ? path.startsWith('/partner/') ? 'A conta Atenva precisa de credenciais válidas e da ativação Partner Direct Link (TP Lite) no provedor.' : 'A chave YCloud não tem acesso aos recursos necessários. Confira a conta e as permissões da chave.'
      : response.status === 429 ? 'O provedor está limitando as solicitações. Aguarde e tente novamente.' : 'O provedor não conseguiu concluir a operação do WhatsApp.',
    response.status === 429 ? 429 : 502, 'YCLOUD_PROVIDER_ERROR');
    error.upstreamStatus = response.status;
    error.upstreamCode = result?.error?.code || null;
    throw error;
  }
  return result;
}

export async function createYCloudOnboardingLink(companyId, { onboardingType = 'WHATSAPP_BUSINESS_PLATFORM' } = {}) {
  assertConfigured();
  const id = assertCompany(companyId);
  if (stored(id).credentials) throw fail('Adicione novos números na conta YCloud já conectada e clique em sincronizar na Atenva.', 409, 'YCLOUD_ACCOUNT_ALREADY_CONNECTED');
  if (!['WHATSAPP_BUSINESS_PLATFORM', 'WHATSAPP_BUSINESS_APP'].includes(onboardingType)) throw fail('Tipo de conexão do WhatsApp inválido.');
  const customerId = transaction(() => {
    const config = stored(id);
    if (!config.customerId) { config.customerId = `atenva_${randomUUID()}`; persist(id, config); }
    return config.customerId;
  });
  let result;
  try { result = await request('/partner/embeddedSignup/links', { method: 'POST', body: { partnerCustomerId: customerId, onboardingType, locale: 'pt_BR' } }); }
  catch (error) { if ([401, 403].includes(error.upstreamStatus)) saveReadiness(false); throw error; }
  let url;
  try { url = new URL(result.onboardingUrl); } catch { throw fail('O provedor não retornou um link de conexão válido.', 502); }
  if (url.protocol !== 'https:' || url.hostname !== 'connect.ycloud.com' || url.username || url.password || url.port || url.pathname !== '/open/whatsapp/onboard' || !url.hash.startsWith('#token=')) throw fail('O provedor retornou um endereço de conexão inesperado.', 502);
  const expiresAt = Number(result.expiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) throw fail('O link de conexão do WhatsApp expirou. Tente novamente.', 502);
  saveReadiness(true);
  // The temporary URL is intentionally never saved to settings, logs or metrics.
  return { onboardingUrl: url.href, expiresAt, provider: 'ycloud' };
}

function signedWith(rawBody, signatureHeader, secret, at) {
  if (!secret || typeof signatureHeader !== 'string') return false;
  const parts = signatureHeader.split(',').map(part => part.trim().split('='));
  if (parts.filter(([key]) => key === 't').length !== 1 || !parts.some(([key]) => key === 's')) return false;
  const timestamp = parts.find(([key]) => key === 't')?.[1];
  if (!/^\d{10,11}$/.test(timestamp || '') || Math.abs(at / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest();
  return parts.filter(([key]) => key === 's').some(([, signature]) => /^[a-f0-9]{64}$/i.test(signature || '') && timingSafeEqual(Buffer.from(signature, 'hex'), expected));
}
function signatureScope(rawBody, header, at, receiverId = '') {
  const candidates = [];
  if (!receiverId && centralConfigured()) candidates.push({ companyId: null, secret: process.env.YCLOUD_WEBHOOK_SECRET.trim() });
  for (const item of companyConfigs()) {
    if (receiverId && item.config.hookToken !== receiverId) continue;
    const credentials = decryptCredentials(item.companyId, item.config.credentials);
    if (credentials?.webhookSecret) candidates.push({ companyId: item.companyId, secret: credentials.webhookSecret });
  }
  const matches = candidates.filter(candidate => signedWith(rawBody, header, candidate.secret, at));
  return matches.length === 1 ? { companyId: matches[0].companyId } : null;
}
export function verifyYCloudSignature(rawBody, signatureHeader, at = Date.now(), receiverId = '') {
  return Boolean(signatureScope(rawBody, signatureHeader, at, receiverId));
}
function assertWebhookScope(scope, companyId) {
  if ((scope.companyId != null && scope.companyId !== companyId) || (scope.companyId == null && stored(companyId).credentials)) throw fail('O webhook não pertence à conta YCloud desta empresa.', 403, 'YCLOUD_WEBHOOK_TENANT_MISMATCH');
}

function wabaOwner(wabaId) {
  const matches = companyConfigs().filter(({ config }) => (config.wabas || []).some(waba => waba.id === String(wabaId)));
  return matches.length === 1 ? matches[0].companyId : null;
}
export function companyForYCloudIdentifiers({ phoneNumberId = '', phoneNumber = '', businessAccountId = '', wabaId = businessAccountId } = {}) {
  const phone = phoneNumber ? e164(phoneNumber) : null;
  if (!phoneNumberId && !phone) return null;
  const matches = companyConfigs().filter(({ config }) => (config.wabas || []).some(waba => (!wabaId || waba.id === String(wabaId)) && (waba.numbers || []).some(number =>
    (!phoneNumberId || number.phoneNumberId === String(phoneNumberId)) && (!phone || number.phoneNumber === phone))));
  return matches.length === 1 ? matches[0].companyId : null;
}
function assertNumberAvailable(companyId, wabaId, number) {
  const foreign = companyConfigs().some(item => item.companyId !== companyId && (item.config.wabas || []).some(waba => waba.id === wabaId || (waba.numbers || []).some(phone => phone.phoneNumberId === number.phoneNumberId || phone.phoneNumber === number.phoneNumber)));
  const metaOwner = companyForMetaIdentifiers({ phoneNumberId: number.phoneNumberId });
  if (foreign || (metaOwner && metaOwner !== companyId)) throw fail('Este número já está conectado a outra empresa Atenva.', 409, 'YCLOUD_TENANT_CONFLICT');
}
async function listNumbers(wabaId, credentials = {}) {
  const numbers = [];
  for (let page = 1; page <= 100; page++) {
    const result = await request(`/whatsapp/phoneNumbers?filter.wabaId=${encodeURIComponent(wabaId)}&limit=100&page=${page}`, credentials);
    if (!Array.isArray(result.items)) throw fail('O provedor não retornou a lista de números.', 502);
    for (const item of result.items) {
      const phone = e164(item.phoneNumber);
      if (String(item.wabaId) !== String(wabaId) || !/^\d+$/.test(String(item.id || '')) || !phone) throw fail('O provedor retornou um número de outra conta WhatsApp ou dados inválidos.', 502);
      numbers.push({ phoneNumberId: String(item.id), phoneNumber: phone, displayPhoneNumber: String(item.displayPhoneNumber || phone).slice(0, 80), verifiedName: String(item.verifiedName || '').slice(0, 160), status: String(item.status || 'UNKNOWN'), qualityRating: item.qualityRating || null });
    }
    if (result.items.length < 100) return numbers;
  }
  throw fail('A lista de números excede o limite de sincronização.', 502);
}
async function listAccounts(apiKey) {
  const accounts = [];
  for (let page = 1; page <= 100; page++) {
    const result = await request(`/whatsapp/businessAccounts?limit=100&page=${page}`, { apiKey });
    if (!Array.isArray(result.items)) throw fail('O provedor não retornou as contas WhatsApp.', 502);
    for (const item of result.items) {
      if (!/^\d+$/.test(String(item.id || ''))) throw fail('O provedor retornou uma conta WhatsApp inválida.', 502);
      accounts.push({ id: String(item.id), paymentMethodAttached: item.paymentMethodAttached === true, numbers: await listNumbers(String(item.id), { apiKey }) });
    }
    if (result.items.length < 100) return accounts;
  }
  throw fail('A lista de contas excede o limite de sincronização.', 502);
}
function assertWabasAvailable(companyId, accounts) {
  for (const account of accounts) {
    if (companyConfigs().some(item => item.companyId !== companyId && (item.config.wabas || []).some(waba => waba.id === account.id))) throw fail('Esta conta WhatsApp já pertence a outra empresa Atenva.', 409, 'YCLOUD_TENANT_CONFLICT');
    for (const number of account.numbers) assertNumberAvailable(companyId, account.id, number);
  }
}
const accountEvents = [
  'whatsapp.inbound_message.received', 'whatsapp.message.updated',
  'whatsapp.business_account.updated', 'whatsapp.business_account.deleted',
  'whatsapp.phone_number.deleted', 'whatsapp.phone_number.name_updated',
  'whatsapp.phone_number.quality_updated', 'whatsapp.phone_number.business_username_updated'
];

// Alternative available before TP Lite approval: each customer connects their
// own YCloud account with one key, after Meta signup in the provider dashboard.
// Atenva configures webhooks and discovers all numbers without any Meta app/IDs.
export async function connectYCloudAccount(companyId, { apiKey } = {}, publicBase) {
  const id = assertCompany(companyId);
  const token = String(apiKey || '').trim();
  if (!/^[^\s]{10,1024}$/.test(token)) throw fail('Informe uma chave de API YCloud válida.');
  const fingerprint = createHash('sha256').update(token).digest('hex');
  if (companyConfigs().some(item => item.companyId !== id && item.config.keyFingerprint === fingerprint)) throw fail('Esta conta YCloud já está associada a outra empresa Atenva.', 409, 'YCLOUD_TENANT_CONFLICT');
  encryptionKey(); // Refuse before any external mutation if secrets cannot be stored.
  let origin;
  try { origin = new URL(publicBase); } catch { throw fail('Endereço público Atenva inválido.', 503); }
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.port || /^(localhost|127\.|\[|0\.0\.0\.0)/i.test(origin.hostname)) throw fail('A integração exige um endereço público HTTPS da Atenva.', 503);
  const accounts = await listAccounts(token);
  if (!accounts.some(account => account.numbers.some(number => number.status === 'CONNECTED'))) throw fail('A conta YCloud ainda não tem um número WhatsApp conectado. Conclua o cadastro do número no provedor e tente novamente.', 409, 'WHATSAPP_NOT_CONNECTED');
  assertWabasAvailable(id, accounts);
  const previous = stored(id);
  const previousCredentials = companyCredentials(id);
  const reuse = previousCredentials?.apiKey === token && previous.hookToken && previousCredentials.webhookId;
  const hookToken = reuse ? previous.hookToken : randomUUID();
  const webhookUrl = new URL(`/api/webhooks/ycloud/${hookToken}`, origin.origin).href;
  let endpoint;
  if (reuse) {
    endpoint = await request(`/webhookEndpoints/${encodeURIComponent(previousCredentials.webhookId)}`, { apiKey: token });
    if (endpoint.url !== webhookUrl || endpoint.status !== 'active' || !accountEvents.every(event => endpoint.enabledEvents?.includes(event))) throw fail('O webhook YCloud existente foi alterado ou desativado. Restaure-o no provedor antes de reconectar.', 409);
    endpoint.secret ||= previousCredentials.webhookSecret;
  } else {
    endpoint = await request('/webhookEndpoints', { apiKey: token, method: 'POST', body: { url: webhookUrl, description: 'Atenva CRM — mensagens e contas WhatsApp', enabledEvents: accountEvents, status: 'active' } });
  }
  if (!endpoint.id || !endpoint.secret || endpoint.status !== 'active' || endpoint.url !== webhookUrl) {
    if (!reuse && endpoint.id) try { await request(`/webhookEndpoints/${encodeURIComponent(endpoint.id)}`, { apiKey: token, method: 'DELETE' }); } catch {}
    throw fail('O provedor não confirmou a ativação segura do webhook.', 502);
  }
  try {
    transaction(() => {
      assertWabasAvailable(id, accounts);
      const config = stored(id);
      if (companyConfigs().some(item => item.companyId !== id && item.config.keyFingerprint === fingerprint)) throw fail('Esta conta YCloud já está associada a outra empresa Atenva.', 409, 'YCLOUD_TENANT_CONFLICT');
      const hasExisting = (config.wabas || []).length > 0;
      config.credentials = encryptCredentials(id, { apiKey: token, webhookSecret: endpoint.secret, webhookId: endpoint.id });
      config.keyFingerprint = fingerprint;
      config.hookToken = hookToken;
      config.wabas = accounts.map(account => ({ ...account, connectedAt: now() }));
      config.connectedAt ||= now(); config.lastSyncedAt = now();
      const numbers = accounts.flatMap(account => account.numbers);
      if (!numbers.some(number => number.phoneNumberId === config.activePhoneNumberId)) config.activePhoneNumberId = numbers.find(number => number.status === 'CONNECTED')?.phoneNumberId || numbers[0]?.phoneNumberId || '';
      persist(id, config);
      if (!hasExisting) run("INSERT INTO company_agent_config(company_id,autonomy_level,followup_rules) VALUES (?,0,'{\"enabled\":false}') ON CONFLICT(company_id) DO UPDATE SET autonomy_level=0,followup_rules=json_set(followup_rules,'$.enabled',json('false')),updated_at=CURRENT_TIMESTAMP", [id]);
      run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at', [`whatsapp:provider:${id}`, 'ycloud', now()]);
    });
  } catch (error) {
    // Only remove an endpoint created by this failed attempt; never touch an
    // existing customer's endpoint or swallow the original association error.
    if (!reuse) try { await request(`/webhookEndpoints/${encodeURIComponent(endpoint.id)}`, { apiKey: token, method: 'DELETE' }); } catch {}
    throw error;
  }
  return ycloudStatus(id);
}

export async function syncYCloudNumbers(companyId) {
  const id = assertCompany(companyId);
  const config = stored(id);
  if (config.credentials) {
    const credentials = companyCredentials(id);
    if (!credentials?.apiKey || !credentials.webhookSecret) throw fail('Não foi possível acessar as credenciais desta empresa. Reconecte a conta YCloud.', 503);
    const accounts = await listAccounts(credentials.apiKey);
    transaction(() => {
      assertWabasAvailable(id, accounts);
      const latest = stored(id);
      latest.wabas = accounts.map(account => ({ ...account, connectedAt: (latest.wabas || []).find(previous => previous.id === account.id)?.connectedAt || now() }));
      latest.lastSyncedAt = now();
      const numbers = accounts.flatMap(account => account.numbers);
      if (!numbers.some(number => number.phoneNumberId === latest.activePhoneNumberId)) latest.activePhoneNumberId = numbers.find(number => number.status === 'CONNECTED')?.phoneNumberId || numbers[0]?.phoneNumberId || '';
      persist(id, latest);
    });
    return ycloudStatus(id);
  }
  for (const waba of config.wabas || []) {
    const numbers = await listNumbers(waba.id, { companyId: id });
    transaction(() => {
      const latest = stored(id);
      const bound = (latest.wabas || []).find(item => item.id === waba.id);
      if (!bound) return;
      for (const number of numbers) assertNumberAvailable(id, waba.id, number);
      bound.numbers = numbers;
      latest.lastSyncedAt = now();
      const available = latest.wabas.flatMap(item => item.numbers || []);
      if (!available.some(number => number.phoneNumberId === latest.activePhoneNumberId)) latest.activePhoneNumberId = available.find(number => number.status === 'CONNECTED')?.phoneNumberId || available[0]?.phoneNumberId || '';
      persist(id, latest);
    });
  }
  return ycloudStatus(id);
}

function envelope(wabaId, number, value) {
  return { object: 'whatsapp_business_account', entry: [{ id: String(wabaId), changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: number.phoneNumberId, display_phone_number: number.phoneNumber, provider: 'ycloud' }, ...value } }] }] };
}
function ownedNumber(companyId, wabaId, phone) {
  return stored(companyId).wabas?.find(waba => waba.id === String(wabaId))?.numbers?.find(number => number.phoneNumber === e164(phone));
}
const seconds = value => {
  const parsed = Date.parse(value || '');
  return String(Math.floor((Number.isFinite(parsed) ? parsed : Date.now()) / 1000));
};

// The returned Meta-shaped envelope reuses Atenva's existing inbox, routing,
// deduplication and SDR logic. Only pass it to that pipeline after this function
// verifies the raw provider signature; never accept a frontend success callback.
export async function processYCloudWebhook(rawBody, signatureHeader, receiverId = '') {
  const scope = signatureScope(rawBody, signatureHeader, Date.now(), receiverId);
  if (!scope) throw fail('Assinatura do webhook YCloud inválida ou expirada.', 401, 'YCLOUD_INVALID_SIGNATURE');
  let event;
  try { event = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody)); } catch { throw fail('Webhook YCloud inválido.'); }
  if (!event || typeof event.id !== 'string' || event.id.length > 180 || typeof event.type !== 'string') throw fail('Identificador do webhook YCloud inválido.');
  const base = { eventId: event.id, type: event.type };
  if (event.type === 'whatsapp.business_account.updated' && event.whatsappBusinessAccount?.updateEvent === 'PARTNER_ADDED') {
    if (scope.companyId != null) return { ...base, companyId: scope.companyId, binding: true, status: await syncYCloudNumbers(scope.companyId) };
    const seen = get('SELECT value FROM settings WHERE key=?', [`ycloud:binding-event:${event.id}`]);
    if (seen) { assertWebhookScope(scope, Number(seen.value)); return { ...base, companyId: Number(seen.value), binding: true, duplicate: true }; }
    const account = event.whatsappBusinessAccount;
    if (!/^\d+$/.test(String(account.id || '')) || typeof account.partnerCustomerId !== 'string') throw fail('Vínculo WhatsApp incompleto.');
    const matches = companyConfigs().filter(({ config }) => config.customerId === account.partnerCustomerId);
    if (matches.length !== 1) throw fail('A empresa do vínculo WhatsApp não foi encontrada.', 400, 'YCLOUD_UNKNOWN_CUSTOMER');
    const companyId = matches[0].companyId;
    assertWebhookScope(scope, companyId);
    const numbers = await listNumbers(String(account.id));
    transaction(() => {
      const config = stored(companyId);
      if (config.customerId !== account.partnerCustomerId) throw fail('A associação de cliente mudou durante o cadastro.', 409);
      const conflict = companyConfigs().some(item => item.companyId !== companyId && (item.config.wabas || []).some(waba => waba.id === String(account.id)));
      if (conflict) throw fail('Esta conta WhatsApp já pertence a outra empresa Atenva.', 409, 'YCLOUD_TENANT_CONFLICT');
      for (const number of numbers) assertNumberAvailable(companyId, String(account.id), number);
      const existing = (config.wabas || []).find(waba => waba.id === String(account.id));
      const waba = { ...existing, id: String(account.id), paymentMethodAttached: account.paymentMethodAttached === true, numbers, connectedAt: existing?.connectedAt || now() };
      config.wabas = [...(config.wabas || []).filter(item => item.id !== waba.id), waba];
      config.connectedAt ||= now(); config.lastSyncedAt = now();
      config.activePhoneNumberId ||= numbers.find(number => number.status === 'CONNECTED')?.phoneNumberId || numbers[0]?.phoneNumberId || '';
      persist(companyId, config);
      run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,?)', [`ycloud:binding-event:${event.id}`, String(companyId), now()]);
      // New channels start with autonomous outreach off until an admin enables it.
      if (!existing) run("INSERT INTO company_agent_config(company_id,autonomy_level,followup_rules) VALUES (?,0,'{\"enabled\":false}') ON CONFLICT(company_id) DO UPDATE SET autonomy_level=0,followup_rules=json_set(followup_rules,'$.enabled',json('false')),updated_at=CURRENT_TIMESTAMP", [companyId]);
    });
    return { ...base, companyId, binding: true, status: ycloudStatus(companyId) };
  }
  if (event.type === 'whatsapp.business_account.deleted') {
    const companyId = wabaOwner(event.whatsappBusinessAccount?.id);
    if (!companyId) return { ...base, ignored: true };
    assertWebhookScope(scope, companyId);
    const config = stored(companyId);
    config.wabas = config.wabas.filter(waba => waba.id !== String(event.whatsappBusinessAccount.id));
    config.activePhoneNumberId = ''; persist(companyId, config);
    return { ...base, companyId, disconnected: true };
  }
  if (event.type.startsWith('whatsapp.phone_number.')) {
    const phone = event.whatsappPhoneNumber || {};
    const companyId = companyForYCloudIdentifiers({ wabaId: phone.wabaId, phoneNumber: phone.phoneNumber });
    if (!companyId) return { ...base, ignored: true };
    assertWebhookScope(scope, companyId);
    if (event.type === 'whatsapp.phone_number.deleted') {
      const config = stored(companyId);
      for (const waba of config.wabas) waba.numbers = (waba.numbers || []).filter(number => number.phoneNumber !== e164(phone.phoneNumber));
      config.activePhoneNumberId = ''; persist(companyId, config);
    } else await syncYCloudNumbers(companyId);
    return { ...base, companyId, synchronized: true };
  }
  const inbound = event.type === 'whatsapp.inbound_message.received';
  const outbound = event.type === 'whatsapp.message.updated';
  if (!inbound && !outbound) return { ...base, ignored: true };
  const message = (inbound ? event.whatsappInboundMessage : event.whatsappMessage) || {};
  if (message.groupId) return { ...base, ignored: true, reason: 'groups_not_supported' };
  const senderNumber = inbound ? message.to : message.from;
  let companyId = companyForYCloudIdentifiers({ wabaId: message.wabaId, phoneNumber: senderNumber });
  if (!companyId && scope.companyId != null) {
    await syncYCloudNumbers(scope.companyId);
    companyId = companyForYCloudIdentifiers({ wabaId: message.wabaId, phoneNumber: senderNumber });
  }
  if (!companyId) throw fail('Número WhatsApp não vinculado a uma empresa Atenva.', 400, 'YCLOUD_UNKNOWN_NUMBER');
  assertWebhookScope(scope, companyId);
  const number = ownedNumber(companyId, message.wabaId, senderNumber);
  const id = String(message.wamid || message.id || '');
  if (!id) throw fail('Mensagem WhatsApp sem identificador.');
  if (outbound) {
    if (!['sent', 'delivered', 'read', 'failed'].includes(message.status)) return { ...base, companyId, ignored: true };
    return { ...base, companyId, payload: envelope(message.wabaId, number, { statuses: [{ id, status: message.status, timestamp: seconds(message.readTime || message.deliverTime || message.sendTime || message.updateTime), recipient_id: e164(message.to)?.slice(1), errors: message.errorCode ? [{ code: message.errorCode, title: message.errorMessage || 'Falha no envio' }] : undefined }] }) };
  }
  const from = e164(message.from)?.slice(1);
  if (!from) return { ...base, companyId, ignored: true, reason: 'recipient_phone_unavailable' };
  const normalized = { ...message, id, from, timestamp: seconds(message.sendTime), provider: 'ycloud' };
  return { ...base, companyId, payload: envelope(message.wabaId, number, { contacts: [{ wa_id: from, profile: { name: String(message.customerProfile?.name || 'Novo contato').slice(0, 200), profile_picture_url:message.customerProfile?.profile_picture_url||message.customerProfile?.profilePictureUrl||message.customerProfile?.picture_url } }], messages: [normalized] }) };
}

function sender(companyId, options = {}) {
  assertConfigured(companyId);
  const id = assertCompany(companyId);
  let requested = options.phoneNumberId || '';
  if (!requested && options.conversationId) requested = get(`SELECT json_extract(m.metadata,'$.phone_number_id') AS phone FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=? AND ct.company_id=? AND m.direction='inbound' AND json_extract(m.metadata,'$.phone_number_id') IS NOT NULL ORDER BY m.id DESC LIMIT 1`, [options.conversationId, id])?.phone || '';
  const config = stored(id);
  const numbers = (config.wabas || []).flatMap(waba => waba.numbers || []);
  const number = numbers.find(item => item.phoneNumberId === (requested || config.activePhoneNumberId)) || (!requested ? numbers.find(item => item.status === 'CONNECTED') : null);
  if (!number || number.status !== 'CONNECTED') throw fail('O número WhatsApp está desconectado ou ainda está em ativação.', 503, 'WHATSAPP_NOT_CONNECTED');
  if (companyForYCloudIdentifiers({ phoneNumberId: number.phoneNumberId, phoneNumber: number.phoneNumber }) !== id) throw fail('O número WhatsApp não pertence a esta empresa.', 409);
  return number;
}
function recipient(to, companyId, options = {}, template = false) {
  const phone = e164(to);
  if (!phone) throw fail('Telefone de destino inválido.');
  const contact = get("SELECT id,consent_status FROM contacts WHERE company_id=? AND (whatsapp_id=? OR replace(replace(replace(replace(replace(phone,'+',''),' ',''),'-',''),'(',''),')','')=?)", [companyId, phone.slice(1), phone.slice(1)]);
  if (contact?.consent_status === 'revoked') throw fail('Contato recusou o recebimento de mensagens.');
  if (!template) {
    const conversation = contact && (options.conversationId ? get('SELECT customer_window_until FROM conversations WHERE id=? AND contact_id=?', [options.conversationId, contact.id]) : get('SELECT customer_window_until FROM conversations WHERE contact_id=? ORDER BY id DESC LIMIT 1', [contact.id]));
    const until = conversation?.customer_window_until || '';
    const expiry = Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(until) ? until : until.replace(' ', 'T') + 'Z');
    if (!Number.isFinite(expiry) || expiry <= Date.now()) throw fail('Janela de atendimento encerrada. Use um modelo aprovado pela Meta para retomar o contato.', 400, 'WHATSAPP_WINDOW_CLOSED');
  }
  return phone;
}
async function send(to, companyId, options, message, template = false) {
  const from = sender(companyId, options).phoneNumber;
  const destination = recipient(to, companyId, options, template);
  const result = await request('/whatsapp/messages/sendDirectly', { companyId, method: 'POST', body: { from, to: destination, ...message }, delivery: true });
  if (!result.id && !result.wamid) throw fail('O provedor não retornou o identificador da mensagem. Confira o histórico antes de reenviar.', 502, 'DELIVERY_UNKNOWN');
  return { simulated: false, provider: 'ycloud', id: result.wamid || result.id, status: result.status === 'sent' ? 'sent' : 'queued', raw: result };
}
export function prepareYCloudTextDelivery(to,body,companyId,options={}){
  const text=String(body||'').trim();
  if(!text||text.length>4096)throw fail('A mensagem deve conter entre 1 e 4.096 caracteres.');
  const from=sender(companyId,options).phoneNumber,destination=recipient(to,companyId,options),config=stored(companyId);
  const apiKey=config.credentials?companyCredentials(companyId)?.apiKey:process.env.YCLOUD_API_KEY?.trim();
  if(!apiKey)throw fail('A chave da integração WhatsApp está indisponível.',503,'YCLOUD_NOT_CONFIGURED');
  const payload={from,to:destination,type:'text',text:{body:text,preview_url:false},...(options.replyTo?{context:{message_id:options.replyTo}}:{})};
  return async()=>{
    const result=await request('/whatsapp/messages/sendDirectly',{apiKey,companyId,method:'POST',body:payload,delivery:true});
    if(!result.id&&!result.wamid)throw fail('O provedor não retornou o identificador da mensagem. Confira o histórico antes de reenviar.',502,'DELIVERY_UNKNOWN');
    return {simulated:false,provider:'ycloud',id:result.wamid||result.id,status:result.status==='sent'?'sent':'queued',raw:result};
  };
}
export async function sendYCloudText(to,body,companyId,options={}){return prepareYCloudTextDelivery(to,body,companyId,options)();}
export async function sendYCloudTemplate(to, template, companyId, options = {}) {
  if (!/^[a-z0-9_]+$/.test(template?.name || '')) throw fail('Nome de modelo WhatsApp inválido.');
  const payload = { name: template.name, language: { code: template.language || 'pt_BR' } };
  const variables = Array.isArray(template.variables) ? template.variables.filter(value => value != null).map(value => String(value)) : [];
  if (variables.length) payload.components = [{ type: 'body', parameters: variables.map(text => ({ type: 'text', text })) }];
  return send(to, companyId, options, { type: 'template', template: payload }, true);
}
export async function sendYCloudReaction(to,messageId,emoji,companyId,options={}){
 return send(to,companyId,options,{type:'reaction',reaction:{message_id:messageId,emoji}});
}
export async function sendYCloudMedia(to,media,companyId,options={}){
 const number=sender(companyId,options);recipient(to,companyId,options);
 const form=new FormData();form.set('file',new Blob([media.bytes],{type:media.mime}),media.filename);
 const uploaded=await request(`/whatsapp/media/${encodeURIComponent(number.phoneNumber)}/upload`,{companyId,method:'POST',form,delivery:true});
 if(!uploaded.id)throw fail('O provedor não confirmou o upload.',502);
 return send(to,companyId,options,{type:media.type,[media.type]:{id:uploaded.id,...(media.caption?{caption:media.caption}:{}),...(media.type==='document'?{filename:media.filename}:{})}});
}
export function prepareYCloudAudioDelivery(to,companyId,options={}){
  const number={...sender(companyId,options)},destination=recipient(to,companyId,options),config=stored(companyId);
  const apiKey=config.credentials?companyCredentials(companyId)?.apiKey:process.env.YCLOUD_API_KEY?.trim();
  if(!apiKey)throw fail('A chave da integração WhatsApp está indisponível.',503,'YCLOUD_NOT_CONFIGURED');
  return async(audioBase64,mimeType='audio/ogg')=>{
    const type=String(mimeType).split(';')[0],extensions={'audio/ogg':'ogg','audio/mp4':'m4a','audio/aac':'aac','audio/mpeg':'mp3','audio/amr':'amr'};
    if(!extensions[type])throw fail('Formato de áudio não suportado pelo WhatsApp.');
    const bytes=Buffer.from(String(audioBase64||'').replace(/^data:[^,]+;base64,/,''),'base64');
    if(!bytes.length||bytes.length>16*1024*1024)throw fail('O áudio deve ter até 16 MB e não pode estar vazio.');
    if(options.voiceNote===true)assertVoiceNoteFormat(bytes,type);
    const form=new FormData();form.set('file',new Blob([bytes],{type}),`audio.${extensions[type]}`);
    const uploaded=await request(`/whatsapp/media/${encodeURIComponent(number.phoneNumber)}/upload`,{companyId,apiKey,method:'POST',form,delivery:true});
    if(!uploaded.id)throw fail('O provedor não confirmou o upload do áudio.',502);
    const result=await request('/whatsapp/messages/sendDirectly',{companyId,apiKey,method:'POST',delivery:true,body:{from:number.phoneNumber,to:destination,type:'audio',audio:{id:uploaded.id,...(options.voiceNote===true?{voice:true}:{})}}});
    if(!result.id&&!result.wamid)throw fail('O provedor não confirmou o identificador do envio. Confira o histórico antes de reenviar.',502,'DELIVERY_UNKNOWN');
    return {simulated:false,provider:'ycloud',id:result.wamid||result.id,status:result.status==='sent'?'sent':'queued',provider_media_id:String(uploaded.id),provider_phone_number_id:number.phoneNumberId};
  };
}
export async function sendYCloudAudio(to,audioBase64,companyId,mimeType='audio/ogg',options={}){return prepareYCloudAudioDelivery(to,companyId,options)(audioBase64,mimeType);}

// Limited rollout requested by Daniel: only the previously validated personal channel.
export function ycloudRichInboxEnabled(companyId){
 return (stored(companyId).wabas||[]).some(waba=>(waba.numbers||[]).some(number=>number.status==='CONNECTED'));
}

export function prepareYCloudMedia(media, companyId, phoneNumberId, {maxBytes=16*1024*1024}={}) {
  if (!phoneNumberId || companyForYCloudIdentifiers({ phoneNumberId }) !== assertCompany(companyId)) throw fail('Mídia de outra empresa ou número inválido.', 403);
  assertConfigured(companyId);
  let url;
  try { url = new URL(media?.link); } catch { throw fail('Link de mídia WhatsApp indisponível.'); }
  if (url.protocol !== 'https:' || url.hostname !== 'api.ycloud.com' || url.username || url.password || url.port || !/^\/v2\/whatsapp\/media\/download\/\d+$/.test(url.pathname)) throw fail('Endereço de mídia WhatsApp inválido.');
  const config = stored(companyId);
  const token = config.credentials ? companyCredentials(companyId)?.apiKey : process.env.YCLOUD_API_KEY?.trim();
  if (!token) throw fail('A chave da integração WhatsApp está indisponível.', 503);
  return async()=>{
  const response = await fetch(url, { headers: { 'X-API-Key': token }, redirect: 'error', signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw fail('Não foi possível baixar a mídia recebida.', 502);
  const max = maxBytes;
  if (Number(response.headers.get('content-length')) > max) throw fail('A mídia excede o limite de visualização. Abra no WhatsApp.', 413);
  const chunks = []; let size = 0;
  for await (const chunk of response.body) { size += chunk.length; if (size > max) { throw fail('A mídia excede o limite de visualização. Abra no WhatsApp.', 413); } chunks.push(Buffer.from(chunk)); }
  return { base64: Buffer.concat(chunks).toString('base64'), mimeType: response.headers.get('content-type') || media.mime_type || 'application/octet-stream', sha256: media.sha256 || null, fileSize: size };
  };
}
export async function downloadYCloudMedia(media,companyId,phoneNumberId,options){return prepareYCloudMedia(media,companyId,phoneNumberId,options)();}

export function prepareYCloudMediaStream(media,companyId,phoneNumberId){
 if(!phoneNumberId||companyForYCloudIdentifiers({phoneNumberId})!==assertCompany(companyId))throw mediaError('Mídia de outra empresa ou número inválido.',403);
 assertConfigured(companyId);let url;try{url=new URL(media?.link);}catch{}
 if(!url||url.protocol!=='https:'||url.hostname!=='api.ycloud.com'||url.username||url.password||url.port||!/^\/v2\/whatsapp\/media\/download\/\d+$/.test(url.pathname))throw mediaError('Endereço de mídia WhatsApp inválido.',400);
 const cfg=stored(companyId),token=cfg.credentials?companyCredentials(companyId)?.apiKey:process.env.YCLOUD_API_KEY?.trim();
 if(!token)throw mediaError('Credencial WhatsApp indisponível.',503);
 return async({range='',signal}={})=>{validateMediaRange(range);return fetch(url,{headers:{'X-API-Key':token,...(range?{Range:range}:{})},redirect:'error',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(90_000)]):AbortSignal.timeout(90_000)});};
}

export { createYCloudOnboardingLink as createOnboardingLink };
// Server-side consumers use the same tenant credential selection and error handling.
export { request as ycloudRequest };


