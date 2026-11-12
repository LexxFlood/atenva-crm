import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync,readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHmac } from 'node:crypto';

const directory = mkdtempSync(join(tmpdir(), 'atenva-ycloud-'));
process.env.DATABASE_PATH = join(directory, 'test.db');
process.env.YCLOUD_ENABLED = 'true';
process.env.YCLOUD_API_KEY = 'test-account-key';
process.env.YCLOUD_WEBHOOK_SECRET = 'test-endpoint-signing-secret';
process.env.INTEGRATION_ENCRYPTION_KEY = 'test-storage-secret-at-least-32-characters';
const originalFetch = globalThis.fetch;
const { db, run, get } = await import('../src/db.js');
const provider = await import('../src/ycloud.js');
const { extractWebhookEvents } = await import('../src/whatsapp.js');
const company = label => Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')", [label, label.toLowerCase().replace(/ /g, '-')]).lastInsertRowid);
const first = company('YCloud First');
const second = company('YCloud Second');
const waba = '90000000000001';
const phoneId = '80000000000001';
const businessPhone = '+5561999990001';
const contactPhone = '5561988880001';
const numbersResponse = (id = phoneId, account = waba, phoneNumber = businessPhone, status = 'CONNECTED') => ({ items: [{ id, wabaId: account, phoneNumber, status, verifiedName: 'Empresa' }], length: 1, limit: 100 });
const json = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
const sign = (event, timestamp = Math.floor(Date.now() / 1000)) => {
  const raw = JSON.stringify(event);
  return [raw, `t=${timestamp},s=${createHmac('sha256', process.env.YCLOUD_WEBHOOK_SECRET).update(`${timestamp}.${raw}`).digest('hex')}`];
};
const customerId = id => JSON.parse(get('SELECT value FROM settings WHERE key=?', [`integration:ycloud:${id}`]).value).customerId;
const binding = (id, eventId, account = waba) => ({ id: eventId, type: 'whatsapp.business_account.updated', whatsappBusinessAccount: { id: account, partnerCustomerId: customerId(id), updateEvent: 'PARTNER_ADDED', paymentMethodAttached: true } });

after(() => { globalThis.fetch = originalFetch; db.close(); rmSync(directory, { recursive: true, force: true }); });

test('TP Lite stays unavailable until platform credentials and explicit activation are configured', async () => {
  process.env.YCLOUD_ENABLED = 'false';
  globalThis.fetch = async () => assert.fail('Disabled integration must not call provider');
  assert.equal(provider.ycloudStatus(first).connected, false);
  await assert.rejects(provider.createYCloudOnboardingLink(first), { code: 'YCLOUD_NOT_CONFIGURED' });
  process.env.YCLOUD_ENABLED = 'true';
});

test('onboarding uses an opaque stable tenant ID, fixed official host, and never persists temporary tokens', async () => {
  const seen = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.ycloud.com/v2/partner/embeddedSignup/links');
    assert.equal(options.headers['X-API-Key'], 'test-account-key');
    seen.push(JSON.parse(options.body));
    return json({ onboardingUrl: 'https://connect.ycloud.com/open/whatsapp/onboard#token=test-private-token', expiresAt: Date.now() + 7200000 });
  };
  await provider.createYCloudOnboardingLink(first);
  await provider.createYCloudOnboardingLink(first, { onboardingType: 'WHATSAPP_BUSINESS_APP' });
  await provider.createYCloudOnboardingLink(second);
  assert.match(seen[0].partnerCustomerId, /^atenva_[a-f0-9-]{36}$/);
  assert.equal(seen[0].partnerCustomerId, seen[1].partnerCustomerId);
  assert.notEqual(seen[0].partnerCustomerId, seen[2].partnerCustomerId);
  assert.equal(seen[1].locale, 'pt_BR');
  assert.equal(seen[1].onboardingType, 'WHATSAPP_BUSINESS_APP');
  assert.equal(get('SELECT value FROM settings WHERE key=?', [`integration:ycloud:${first}`]).value.includes('test-private-token'), false);
  globalThis.fetch = async () => json({ onboardingUrl: 'https://evil.example/onboard#token=x', expiresAt: Date.now() + 10000 });
  await assert.rejects(provider.createYCloudOnboardingLink(first), /inesperado/);
  assert.equal(provider.ycloudStatus(first).connected, false);
});

test('provider webhooks require exact-body HMAC, a fresh timestamp, and a configured endpoint', async () => {
  const [raw, signature] = sign({ id: 'signature', type: 'whatsapp.message.updated' });
  assert.equal(provider.verifyYCloudSignature(raw, signature), true);
  assert.equal(provider.verifyYCloudSignature(`${raw} `, signature), false);
  const [oldRaw, oldSig] = sign({ id: 'old', type: 'x' }, Math.floor(Date.now() / 1000) - 301);
  assert.equal(provider.verifyYCloudSignature(oldRaw, oldSig), false);
  assert.equal(provider.verifyYCloudSignature(raw, `${signature},t=1234567890`), false);
  assert.equal(provider.verifyYCloudSignature(raw, 't=1234567890,s=00'), false);
  await assert.rejects(provider.processYCloudWebhook(raw, 'invalid'), { statusCode: 401 });
});

test('only signed server-known customer bindings provision owned WABA and phone, duplicates are idempotent', async () => {
  let calls = 0;
  globalThis.fetch = async url => { calls++; assert.ok(url.includes(`filter.wabaId=${waba}`)); return json(numbersResponse()); };
  const event = binding(first, 'bind-first');
  const result = await provider.processYCloudWebhook(...sign(event));
  assert.equal(result.companyId, first);
  assert.equal(provider.ycloudStatus(first).connected, true);
  assert.equal(provider.ycloudStatus(second).connected, false);
  assert.equal(provider.companyForYCloudIdentifiers({ phoneNumberId: phoneId }), first);
  assert.equal(provider.companyForYCloudIdentifiers({ phoneNumberId: 'unknown', wabaId: waba }), null);
  const duplicate = await provider.processYCloudWebhook(...sign(event));
  assert.equal(duplicate.duplicate, true);
  assert.equal(calls, 1);
  const unknown = { ...binding(first, 'bind-unknown'), whatsappBusinessAccount: { ...event.whatsappBusinessAccount, partnerCustomerId: 'attacker-supplied-company-id' } };
  await assert.rejects(provider.processYCloudWebhook(...sign(unknown)), { code: 'YCLOUD_UNKNOWN_CUSTOMER' });
  await assert.rejects(provider.processYCloudWebhook(...sign(binding(second, 'bind-cross-company'))), { code: 'YCLOUD_TENANT_CONFLICT' });
  assert.equal(provider.ycloudStatus(second).connected, false);
});

test('a provider response containing another WABA is rejected before association', async () => {
  globalThis.fetch = async () => json(numbersResponse('80000000000002', 'another-waba', '+5561999990002'));
  await assert.rejects(provider.processYCloudWebhook(...sign(binding(second, 'bad-upstream', '90000000000002'))), /outra conta/);
  assert.equal(provider.ycloudStatus(second).connected, false);
});

test('inbound messages and delivery receipts normalize into the existing inbox contract without trusting WABA alone', async () => {
  const event = { id: 'in-1', type: 'whatsapp.inbound_message.received', whatsappInboundMessage: { id: 'ycloud-internal', wamid: 'wamid.inbound', wabaId: waba, from: `+${contactPhone}`, to: businessPhone, sendTime: '2026-11-06T12:00:00.000Z', customerProfile: { name: 'Maria' }, type: 'text', text: { body: 'Quero saber mais' } } };
  const result = await provider.processYCloudWebhook(...sign(event));
  const parsed = extractWebhookEvents(result.payload)[0];
  assert.equal(result.companyId, first);
  assert.equal(parsed.externalId, 'wamid.inbound');
  assert.equal(parsed.from, contactPhone);
  assert.equal(parsed.contactName, 'Maria');
  assert.equal(parsed.phoneNumberId, phoneId);
  assert.equal(parsed.content, 'Quero saber mais');
  const wrong = { ...event, id: 'in-wrong', whatsappInboundMessage: { ...event.whatsappInboundMessage, to: '+5561999999999' } };
  await assert.rejects(provider.processYCloudWebhook(...sign(wrong)), { code: 'YCLOUD_UNKNOWN_NUMBER' });
  const receipt = { id: 'receipt', type: 'whatsapp.message.updated', whatsappMessage: { id: 'internal', wamid: 'wamid.sent', wabaId: waba, from: businessPhone, to: `+${contactPhone}`, status: 'read', readTime: '2026-11-06T12:00:02.000Z' } };
  const receiptResult = await provider.processYCloudWebhook(...sign(receipt));
  assert.equal(extractWebhookEvents(receiptResult.payload)[0].status, 'read');
  assert.equal(extractWebhookEvents(receiptResult.payload)[0].externalId, 'wamid.sent');
});

let conversationId;
test('sending chooses only the tenant source number, checks customer window and returns actual provider message ID', async () => {
  const contactId = Number(run("INSERT INTO contacts(company_id,phone,whatsapp_id,name) VALUES (?,?,?,'Maria')", [first, `+${contactPhone}`, contactPhone]).lastInsertRowid);
  conversationId = Number(run("INSERT INTO conversations(contact_id,status,customer_window_until) VALUES (?,'open',?)", [contactId, new Date(Date.now() + 3600000).toISOString()]).lastInsertRowid);
  globalThis.fetch = async (url, options) => {
    assert.equal(url, 'https://api.ycloud.com/v2/whatsapp/messages/sendDirectly');
    const data = JSON.parse(options.body);
    assert.equal(data.from, businessPhone);
    assert.equal(data.to, `+${contactPhone}`);
    assert.equal(data.text.body, 'Olá, Maria!');
    return json({ id: 'provider-message', wamid: 'wamid.confirmed', status: 'sent' });
  };
  const result = await provider.sendYCloudText(contactPhone, 'Olá, Maria!', first, { conversationId });
  assert.equal(result.id, 'wamid.confirmed'); assert.equal(result.simulated, false);
  globalThis.fetch=async(url,options)=>{const data=JSON.parse(options.body);assert.equal(data.context.message_id,'wamid.reply-source');return json({id:'reply',wamid:'wamid.reply',status:'sent'});};
  await provider.sendYCloudText(contactPhone,'Resposta',first,{conversationId,replyTo:'wamid.reply-source'});
  globalThis.fetch=async(url,options)=>{const data=JSON.parse(options.body);assert.equal(data.type,'reaction');assert.deepEqual(data.reaction,{message_id:'wamid.reply-source',emoji:'👍'});assert.equal(data.from,businessPhone);return json({id:'reaction',wamid:'wamid.reaction',status:'sent'});};
  await provider.sendYCloudReaction(contactPhone,'wamid.reply-source','👍',first,{conversationId});
  await assert.rejects(provider.sendYCloudText(contactPhone, 'Olá', first, { phoneNumberId: 'foreign' }), { code: 'WHATSAPP_NOT_CONNECTED' });
  await assert.rejects(provider.sendYCloudText(contactPhone, 'Olá', second), { code: 'WHATSAPP_NOT_CONNECTED' });
  run("UPDATE conversations SET customer_window_until='2020-01-01T00:00:00Z' WHERE id=?", [conversationId]);
  await assert.rejects(provider.sendYCloudText(contactPhone, 'Olá', first, { conversationId }), { code: 'WHATSAPP_WINDOW_CLOSED' });
  run('UPDATE conversations SET customer_window_until=? WHERE id=?', [new Date(Date.now() + 3600000).toISOString(), conversationId]);
});

test('templates are sent outside the customer window but revoked consent blocks every send', async () => {
  globalThis.fetch = async (url, options) => {
    const data = JSON.parse(options.body);
    assert.equal(data.type, 'template');
    assert.deepEqual(data.template.components[0].parameters, [{ type: 'text', text: 'Maria' }]);
    return json({ id: 'provider-template', wamid: 'wamid.template', status: 'sent' });
  };
  await provider.sendYCloudTemplate(contactPhone, { name: 'lembrete', variables: ['Maria'] }, first);
  run("UPDATE contacts SET consent_status='revoked' WHERE company_id=? AND whatsapp_id=?", [first, contactPhone]);
  await assert.rejects(provider.sendYCloudTemplate(contactPhone, { name: 'lembrete' }, first), /recusou/);
  run("UPDATE contacts SET consent_status='unknown' WHERE company_id=? AND whatsapp_id=?", [first, contactPhone]);
});

test('audio uploads to the owned number before sending and media cannot leak the platform key to arbitrary hosts', async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(url);
    if (url.includes('/upload')) { assert.ok(options.body instanceof FormData); return json({ id: 'media-123' }); }
    assert.equal(JSON.parse(options.body).audio.id, 'media-123');
    return json({ id: 'audio-message', status: 'sent' });
  };
  await provider.sendYCloudAudio(contactPhone, Buffer.from('audio-bytes').toString('base64'), first, 'audio/ogg', { conversationId });
  assert.equal(calls[0], `https://api.ycloud.com/v2/whatsapp/media/${encodeURIComponent(businessPhone)}/upload`);
  const nativeBytes=readFileSync(new URL('./fixtures/voice.ogg',import.meta.url));let voiceUploads=0;
  globalThis.fetch=async(url,options)=>{if(url.includes('/upload')){voiceUploads++;const file=options.body.get('file');assert.equal(file.type,'audio/ogg');assert.equal(file.name,'audio.ogg');assert.deepEqual(Buffer.from(await file.arrayBuffer()),nativeBytes);return json({id:'native-media'});}const message=JSON.parse(options.body);assert.deepEqual(message.audio,{id:'native-media',voice:true});assert.equal(message.from,businessPhone);return json({id:'native-voice',status:'sent'});};
  await provider.sendYCloudAudio(contactPhone,nativeBytes.toString('base64'),first,'audio/ogg',{conversationId,voiceNote:true});assert.equal(voiceUploads,1);
  await assert.rejects(()=>provider.sendYCloudAudio(contactPhone,Buffer.from('ID3 MP3').toString('base64'),first,'audio/mpeg',{conversationId,voiceNote:true}),error=>error.code==='INVALID_WHATSAPP_VOICE_NOTE');assert.equal(voiceUploads,1);

  await assert.rejects(provider.downloadYCloudMedia({ link: 'https://evil.example/private' }, first, phoneId), /Endereço/);
  await assert.rejects(provider.downloadYCloudMedia({ link: 'https://api.ycloud.com/v2/whatsapp/media/download/123' }, second, phoneId), { statusCode: 403 });
  globalThis.fetch = async (url, options) => { assert.equal(options.redirect, 'error'); return new Response('media', { headers: { 'content-type': 'audio/ogg' } }); };
  const media = await provider.downloadYCloudMedia({ link: 'https://api.ycloud.com/v2/whatsapp/media/download/123?sig=test' }, first, phoneId);
  assert.equal(media.base64, Buffer.from('media').toString('base64'));
});

test('number deletion immediately removes routing and stops outbound sends', async () => {
  await provider.processYCloudWebhook(...sign({ id: 'delete-phone', type: 'whatsapp.phone_number.deleted', whatsappPhoneNumber: { wabaId: waba, phoneNumber: businessPhone } }));
  assert.equal(provider.ycloudStatus(first).connected, false);
  assert.equal(provider.companyForYCloudIdentifiers({ phoneNumberId: phoneId }), null);
  await assert.rejects(provider.sendYCloudText(contactPhone, 'Olá', first), { code: 'WHATSAPP_NOT_CONNECTED' });
});

test('onboarding readiness follows actual link permission, independently of messaging credentials', async () => {
  process.env.YCLOUD_ONBOARDING_ENABLED = 'true';
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 'FORBIDDEN', message: 'Only Tech Provider partners can create onboarding links.' } }), { status: 403 });
  await assert.rejects(provider.createYCloudOnboardingLink(first), { upstreamStatus: 403 });
  assert.equal(provider.ycloudStatus(first).configured, true);
  assert.equal(provider.ycloudStatus(first).onboarding_available, false);
  globalThis.fetch = async () => json({ onboardingUrl: 'https://connect.ycloud.com/open/whatsapp/onboard#token=approved', expiresAt: Date.now() + 10000 });
  await provider.createYCloudOnboardingLink(first);
  assert.equal(provider.ycloudStatus(first).onboarding_available, true);
});

let directCompany;
let directHookToken;
const directKey = 'own-customer-api-key';
const directSecret = 'own-customer-webhook-secret';
const directWaba = '90000000000009';
const directPhoneId = '80000000000009';
const directPhone = '+5561999990009';
const ownSignature = (event, secret = directSecret) => {
  const raw = JSON.stringify(event), timestamp = Math.floor(Date.now() / 1000);
  return [raw, `t=${timestamp},s=${createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex')}`];
};
const directInbound = (id = 'own-inbound') => ({ id, type: 'whatsapp.inbound_message.received', whatsappInboundMessage: { id, wamid: `wamid.${id}`, wabaId: directWaba, from: `+${contactPhone}`, to: directPhone, type: 'text', text: { body: 'Bom dia' } } });

test('one customer API key connects a trial tenant without TP Lite, automatically provisioning signed webhooks and encrypting secrets', async () => {
  directCompany = company('Own Customer'); run("UPDATE company_profiles SET status='trial' WHERE id=?", [directCompany]);
  process.env.YCLOUD_ENABLED = 'false';
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(url);
    assert.equal(options.headers['X-API-Key'], directKey);
    if (url.includes('/whatsapp/businessAccounts?')) return json({ items: [{ id: directWaba, paymentMethodAttached: true }] });
    if (url.includes('/whatsapp/phoneNumbers?')) return json(numbersResponse(directPhoneId, directWaba, directPhone));
    if (url.endsWith('/webhookEndpoints')) {
      const body = JSON.parse(options.body);
      assert.equal(body.status, 'active'); assert.equal(body.enabledEvents.length, 8);
      assert.match(body.url, /^https:\/\/atenva.com.br\/api\/webhooks\/ycloud\/[a-f0-9-]{36}$/);
      directHookToken = new URL(body.url).pathname.split('/').at(-1);
      return json({ id: 'wep-own', secret: directSecret, ...body });
    }
    assert.fail(`Unexpected request ${url}`);
  };
  const status = await provider.connectYCloudAccount(directCompany, { apiKey: directKey }, 'https://atenva.com.br');
  assert.equal(status.connected, true);
  assert.equal(status.onboarding_available, false);
  assert.equal(status.account_connected, true);
  assert.equal(status.webhooks_subscribed, true);
  assert.equal(provider.ycloudConfigured(directCompany), true);
  assert.equal(provider.ycloudConfigured(), true);
  assert.equal(calls.length, 3);
  const storage = get('SELECT value FROM settings WHERE key=?', [`integration:ycloud:${directCompany}`]).value;
  assert.equal(storage.includes(directKey), false); assert.equal(storage.includes(directSecret), false);
  assert.equal(JSON.stringify(status).includes('credentials'), false);
});

test('BYOK webhooks use their receiver secret and cannot forge another tenant, even with a valid platform signature', async () => {
  const signed = ownSignature(directInbound());
  assert.equal(provider.verifyYCloudSignature(...signed, Date.now(), directHookToken), true);
  assert.equal(provider.verifyYCloudSignature(...signed, Date.now(), 'unknown-receiver'), false);
  const event = await provider.processYCloudWebhook(...signed, directHookToken);
  assert.equal(event.companyId, directCompany);
  assert.equal(extractWebhookEvents(event.payload)[0].content, 'Bom dia');
  process.env.YCLOUD_ENABLED = 'true';
  await assert.rejects(provider.processYCloudWebhook(...sign(directInbound('platform-forgery'))), { code: 'YCLOUD_WEBHOOK_TENANT_MISMATCH' });
  const foreign = { id: 'own-forgery', type: 'whatsapp.business_account.deleted', whatsappBusinessAccount: { id: waba } };
  await assert.rejects(provider.processYCloudWebhook(...ownSignature(foreign), directHookToken), { code: 'YCLOUD_WEBHOOK_TENANT_MISMATCH' });
});

test('sending and media for a BYOK tenant never use platform credentials', async () => {
  const contact = Number(run("INSERT INTO contacts(company_id,phone,whatsapp_id,name) VALUES (?,?,?,'Cliente')", [directCompany, `+${contactPhone}`, contactPhone]).lastInsertRowid);
  const conversation = Number(run("INSERT INTO conversations(contact_id,status,customer_window_until) VALUES (?,'open',?)", [contact, new Date(Date.now() + 3600000).toISOString()]).lastInsertRowid);
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers['X-API-Key'], directKey);
    if (String(url).includes('/media/download/')) return new Response('own-media');
    assert.equal(JSON.parse(options.body).from, directPhone);
    return json({ id: 'own-message', status: 'sent' });
  };
  const result = await provider.sendYCloudText(contactPhone, 'Olá', directCompany, { conversationId: conversation });
  assert.equal(result.id, 'own-message');
  await provider.downloadYCloudMedia({ link: 'https://api.ycloud.com/v2/whatsapp/media/download/999?sig=own' }, directCompany, directPhoneId);
  const damaged = company('Damaged Credentials');
  const saved = JSON.parse(get('SELECT value FROM settings WHERE key=?', [`integration:ycloud:${directCompany}`]).value);
  run('INSERT INTO settings(key,value) VALUES(?,?)', [`integration:ycloud:${damaged}`, JSON.stringify({ credentials: saved.credentials, wabas: saved.wabas })]);
  assert.equal(provider.ycloudConfigured(damaged), false, 'AES authentication binds encrypted credentials to the owning tenant');
  await assert.rejects(provider.sendYCloudText(contactPhone, 'Olá', damaged), { code: 'YCLOUD_NOT_CONFIGURED' });
  run('DELETE FROM settings WHERE key=?', [`integration:ycloud:${damaged}`]);
});

test('existing API keys and suspended tenant numbers cannot be re-bound to another customer', async () => {
  const third = company('Forbidden Duplicate');
  globalThis.fetch = async () => assert.fail('Duplicate API key must be refused before HTTP');
  await assert.rejects(provider.connectYCloudAccount(third, { apiKey: directKey }, 'https://atenva.com.br'), { code: 'YCLOUD_TENANT_CONFLICT' });
  run("UPDATE company_profiles SET status='suspended' WHERE id=?", [directCompany]);
  globalThis.fetch = async url => url.includes('/businessAccounts?') ? json({ items: [{ id: directWaba }] }) : json(numbersResponse(directPhoneId, directWaba, directPhone));
  await assert.rejects(provider.connectYCloudAccount(third, { apiKey: 'another-valid-key' }, 'https://atenva.com.br'), { code: 'YCLOUD_TENANT_CONFLICT' });
  run("UPDATE company_profiles SET status='trial' WHERE id=?", [directCompany]);
});

test('reconnecting reuses the existing webhook instead of creating duplicate subscriptions', async () => {
  let webhookReads = 0;
  globalThis.fetch = async (url, options) => {
    assert.equal(options.method, 'GET');
    if (url.includes('/businessAccounts?')) return json({ items: [{ id: directWaba }] });
    if (url.includes('/phoneNumbers?')) return json(numbersResponse(directPhoneId, directWaba, directPhone));
    assert.equal(url, 'https://api.ycloud.com/v2/webhookEndpoints/wep-own'); webhookReads++;
    return json({ id: 'wep-own', url: `https://atenva.com.br/api/webhooks/ycloud/${directHookToken}`, status: 'active', enabledEvents: ['whatsapp.inbound_message.received', 'whatsapp.message.updated', 'whatsapp.business_account.updated', 'whatsapp.business_account.deleted', 'whatsapp.phone_number.deleted', 'whatsapp.phone_number.name_updated', 'whatsapp.phone_number.quality_updated', 'whatsapp.phone_number.business_username_updated'] });
  };
  const result = await provider.connectYCloudAccount(directCompany, { apiKey: directKey }, 'https://atenva.com.br');
  assert.equal(result.connected, true); assert.equal(webhookReads, 1);
});
