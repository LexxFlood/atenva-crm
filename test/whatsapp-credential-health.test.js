import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const directory=mkdtempSync(join(tmpdir(),'atenva-whatsapp-health-'));
for(const name of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_)/.test(name))delete process.env[name];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',INTEGRATION_ENCRYPTION_KEY:'synthetic-health-key',SESSION_SECRET:'synthetic-health-session'});
const {run,get,closeDatabase}=await import('../src/db.js');
const {metaConfig,metaIsConfigured,publicMetaConfig,testMetaConnection,saveMetaConfig,selectWhatsAppNumber}=await import('../src/integrations.js');
const {whatsAppAuthorizationNotice}=await import('../public/assets/integrations-workspace.js');
const originalFetch=globalThis.fetch;
globalThis.fetch=async()=>assert.fail('No real provider request is permitted');
after(()=>{globalThis.fetch=originalFetch;closeDatabase();rmSync(directory,{recursive:true,force:true});});
const encryptionKey=createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest();
let serial=0;
const setting=company=>`integration:meta-whatsapp:${company}`;
function store(company,config){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryptionKey,iv),encrypted=Buffer.concat([cipher.update(JSON.stringify(config)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[setting(company),['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.')]);
}
const ciphertext=company=>get('SELECT value FROM settings WHERE key=?',[setting(company)]).value;
function stored(company){const [version,iv,tag,value]=ciphertext(company).split('.');assert.equal(version,'v1');const decipher=createDecipheriv('aes-256-gcm',encryptionKey,Buffer.from(iv,'base64url'));decipher.setAuthTag(Buffer.from(tag,'base64url'));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(value,'base64url')),decipher.final()]).toString());}
function fixture(){
 const n=++serial,company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Synthetic WhatsApp health ${n}`,`synthetic-whatsapp-health-${n}`]).lastInsertRowid);
 const number=suffix=>({phoneNumberId:`9000${n}00${suffix}`,businessAccountId:`9100${n}00${suffix}`,accessToken:`fixture-access-${n}-${suffix}`,appSecret:`fixture-secret-${n}-${suffix}`,verifyToken:`fixture-verify-${n}-${suffix}`,apiVersion:'v26.0',connectedAt:'2026-01-01T00:00:00Z',webhooksSubscribed:true,verifiedName:`Synthetic ${suffix}`,displayPhoneNumber:null,qualityRating:null,registrationPin:null,onboardingMethod:'manual',tokenExpiresAt:null});
 const a=number('1'),b=number('2');store(company,{...a,activePhoneNumberId:a.phoneNumberId,numbers:[a,b]});return {company,a,b};
}
const graphFailure=(code=190,subcode=463,status=400,message='Synthetic provider error')=>Response.json({error:{code,error_subcode:subcode,message}},{status});
async function failValidation(context,f,{code=190,subcode=463,status=400,subscription=false}={}){
 let calls=0;context.mock.method(globalThis,'fetch',async()=>++calls===1&&subscription?Response.json({verified_name:'Synthetic verified'}):graphFailure(code,subcode,status,`${f.a.accessToken} PRIVATE_PROVIDER_DETAIL`));
 await assert.rejects(()=>testMetaConnection(f.company),error=>{assert.equal(error.statusCode,400);assert.equal(error.code,'WHATSAPP_REAUTHORIZATION_REQUIRED');assert.equal(error.integrationStatusUpdated,true);assert.ok(!error.message.includes(f.a.accessToken));assert.ok(!error.message.includes('PRIVATE_PROVIDER_DETAIL'));return true;});
 assert.equal(calls,subscription?2:1);
}

test('known expiry is visible without removing the configured number, webhook or another number’s credentials',()=>{
 const f=fixture();store(f.company,{...f.a,tokenExpiresAt:new Date(Date.now()-60_000).toISOString(),activePhoneNumberId:f.a.phoneNumberId,numbers:[{...f.a,tokenExpiresAt:new Date(Date.now()-60_000).toISOString()},{...f.b,tokenExpiresAt:new Date(Date.now()+60_000).toISOString()}]});
 const status=publicMetaConfig(f.company);assert.equal(status.connected,true);assert.equal(metaIsConfigured(f.company),true);assert.equal(status.webhooks_subscribed,true);assert.equal(status.provider,'meta_cloud_api');assert.equal(status.token_expired,true);assert.equal(status.requires_reauthorization,true);assert.ok(metaConfig(f.company).accessToken);assert.equal(status.whatsapp_numbers[0].requires_reauthorization,true);assert.equal(status.whatsapp_numbers[1].requires_reauthorization,false);
 selectWhatsAppNumber(f.company,f.b.phoneNumberId);assert.equal(publicMetaConfig(f.company).requires_reauthorization,false);assert.equal(publicMetaConfig(f.company).whatsapp_numbers[0].requires_reauthorization,true);
});

test('Graph190/463 persists only sanitized health for the exact number and preserves other companies and credential presence',async context=>{
 const f=fixture(),other=fixture(),otherBefore=ciphertext(other.company),before=metaConfig(f.company,f.a.phoneNumberId),bBefore=stored(f.company).numbers[1];
 await failValidation(context,f);const status=publicMetaConfig(f.company),record=stored(f.company).numbers[0];
 assert.equal(status.requires_reauthorization,true);assert.equal(status.token_expired,true);assert.equal(status.connected,true);assert.equal(status.webhooks_subscribed,true);assert.deepEqual(metaConfig(f.company,f.a.phoneNumberId).accessToken,before.accessToken);assert.deepEqual(stored(f.company).numbers[1],bBefore);assert.equal(ciphertext(other.company),otherBefore);assert.equal(publicMetaConfig(other.company).requires_reauthorization,false);
 assert.equal(record.credentialHealth.state,'reauthorization_required');assert.equal(record.credentialHealth.reason,'expired');assert.match(record.credentialHealth.fingerprint,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(record.credentialHealth).includes(f.a.accessToken));assert.ok(!JSON.stringify(status).includes(f.a.accessToken));assert.ok(!JSON.stringify(status).includes('fingerprint'));assert.ok(!JSON.stringify(status).includes('PRIVATE_PROVIDER_DETAIL'));
 selectWhatsAppNumber(f.company,f.b.phoneNumberId);assert.equal(publicMetaConfig(f.company).requires_reauthorization,false);assert.equal(publicMetaConfig(f.company).whatsapp_numbers.find(number=>number.phone_number_id===f.a.phoneNumberId).requires_reauthorization,true);saveMetaConfig({phone_number_id:f.b.phoneNumberId},f.company);assert.equal(stored(f.company).numbers.find(number=>number.phoneNumberId===f.b.phoneNumberId).credentialHealth,null);
});

test('Graph190 from subscription and non-expiry subcodes request reauthorization without inventing an expiration',async context=>{
 const f=fixture();await failValidation(context,f,{subcode:458,subscription:true});const status=publicMetaConfig(f.company);assert.equal(status.requires_reauthorization,true);assert.equal(status.token_expired,false);assert.equal(status.token_expires_at,null);
});

test('ordinary400, permissions, transient provider failures and transport errors never create an auth marker',async context=>{
 for(const [code,status] of [[100,400],[200,403],[2,500],[4,429]]){
  const f=fixture(),before=ciphertext(f.company);context.mock.method(globalThis,'fetch',async()=>graphFailure(code,undefined,status));await assert.rejects(()=>testMetaConnection(f.company),error=>{assert.equal(error.integrationStatusUpdated,undefined);assert.notEqual(error.code,'WHATSAPP_REAUTHORIZATION_REQUIRED');return true;});assert.equal(ciphertext(f.company),before);assert.equal(publicMetaConfig(f.company).requires_reauthorization,false);
 }
 const f=fixture(),before=ciphertext(f.company);context.mock.method(globalThis,'fetch',async()=>{throw Error('Synthetic network timeout');});await assert.rejects(()=>testMetaConnection(f.company),/Synthetic network timeout/);assert.equal(ciphertext(f.company),before);assert.equal(publicMetaConfig(f.company).requires_reauthorization,false);
});

test('new credentials discard prior failure and old expiry while an unchanged credential keeps its required authorization',async context=>{
 const f=fixture();await failValidation(context,f);const bBefore=stored(f.company).numbers[1];
 saveMetaConfig({phone_number_id:f.a.phoneNumberId},f.company);assert.equal(publicMetaConfig(f.company).requires_reauthorization,true);
 saveMetaConfig({phone_number_id:f.a.phoneNumberId,access_token:'fixture-replacement-credential'},f.company);assert.equal(publicMetaConfig(f.company).requires_reauthorization,false);assert.equal(publicMetaConfig(f.company).token_expires_at,null);assert.equal(stored(f.company).numbers.find(number=>number.phoneNumberId===f.a.phoneNumberId).credentialHealth,null);assert.deepEqual(stored(f.company).numbers.find(number=>number.phoneNumberId===f.b.phoneNumberId),bBefore);
});

test('successful revalidation clears a prior rejection and supersedes a stale known expiry without disabling validation',async context=>{
 const f=fixture(),past=new Date(Date.now()-60_000).toISOString();store(f.company,{...f.a,tokenExpiresAt:past,activePhoneNumberId:f.a.phoneNumberId,numbers:[{...f.a,tokenExpiresAt:past},f.b]});await failValidation(context,f);
 let calls=0;context.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json(calls===1?{verified_name:'Verified again',display_phone_number:'+55 00 0000-0000'}:calls===2?{success:true}:{analytics:{data:[]}});});
 const result=await testMetaConnection(f.company);assert.equal(calls,3);assert.equal(result.initial_sync.synced,true);assert.equal(result.requires_reauthorization,false);assert.equal(result.token_expired,false);assert.equal(result.token_expires_at,past);assert.equal(result.connected,true);assert.equal(result.verified_name,'Verified again');assert.equal(stored(f.company).numbers[0].credentialHealth.state,'validated');assert.deepEqual(stored(f.company).numbers[1],f.b);assert.equal(metaConfig(f.company).accessToken,f.a.accessToken);
});

test('a delayed failure for a replaced credential cannot poison the current connection',async context=>{
 const f=fixture(),pending=Promise.withResolvers();context.mock.method(globalThis,'fetch',()=>pending.promise);const validation=testMetaConnection(f.company);
 saveMetaConfig({phone_number_id:f.a.phoneNumberId,access_token:'fixture-newer-credential'},f.company);const before=ciphertext(f.company);pending.resolve(graphFailure());
 await assert.rejects(()=>validation,error=>error.statusCode===409&&error.integrationStatusUpdated===undefined);assert.equal(ciphertext(f.company),before);assert.equal(publicMetaConfig(f.company).requires_reauthorization,false);
});

test('legacy per-number credentials do not inherit a different token’s expiry and notices do not add reconnection side effects',()=>{
 const f=fixture(),legacyB={...f.b};delete legacyB.tokenExpiresAt;store(f.company,{...f.a,tokenExpiresAt:new Date(Date.now()-60_000).toISOString(),activePhoneNumberId:f.b.phoneNumberId,numbers:[f.a,legacyB]});assert.equal(publicMetaConfig(f.company).requires_reauthorization,false);
 assert.equal(whatsAppAuthorizationNotice({connected:true}), '');for(const expired of [true,false]){const notice=whatsAppAuthorizationNotice({requires_reauthorization:true,token_expired:expired});assert.match(notice,/Reautorização necessária/);assert.match(notice,/Solicite a reautorização ao administrador/);assert.match(notice,/número e o webhook continuam cadastrados/);assert.match(notice,/não confirma uma falha no recebimento/);assert.doesNotMatch(notice,/<button|<input|href=|onclick=|PRIVATE/);if(expired)assert.match(notice,/expirou/);else assert.doesNotMatch(notice,/expirou/);}
});
