import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-wa-number-credentials-'));
// These tests must never inherit a deployed integration or snapshot credential.
for(const name of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_)/.test(name))delete process.env[name];
process.env.DATABASE_PATH=join(directory,'fixture.db');
process.env.INTEGRATION_ENCRYPTION_KEY='isolated-whatsapp-number-credential-fixture';
process.env.SESSION_SECRET='isolated-whatsapp-number-session-fixture';
const {closeDatabase,get,run}=await import('../src/db.js');
const {connectWhatsAppDirect,metaConfig,saveMetaConfig,selectWhatsAppNumber,testMetaConnection}=await import('../src/integrations.js');
const {prepareMetaRead,validateMetaRead}=await import('../src/meta-read.js');
after(()=>{closeDatabase();rmSync(directory,{recursive:true,force:true});});

const encryptionKey=createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest();
let sequence=0;
function tenant(){const index=++sequence;return Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[`Fixture number credentials ${index}`,`fixture-number-credentials-${index}`]).lastInsertRowid);}
const settingKey=companyId=>`integration:meta-whatsapp:${companyId}`;
const ciphertext=companyId=>get('SELECT value FROM settings WHERE key=?',[settingKey(companyId)]).value;
function seedLegacy(companyId,config){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryptionKey,iv);
 const encrypted=Buffer.concat([cipher.update(JSON.stringify(config),'utf8'),cipher.final()]);
 const value=['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),encrypted.toString('base64url')].join('.');
 run('INSERT INTO settings(key,value) VALUES (?,?)',[settingKey(companyId),value]);
}
function stored(companyId){
 const [version,iv,tag,encrypted]=ciphertext(companyId).split('.');assert.equal(version,'v1');
 const decipher=createDecipheriv('aes-256-gcm',encryptionKey,Buffer.from(iv,'base64url'));
 decipher.setAuthTag(Buffer.from(tag,'base64url'));
 return JSON.parse(Buffer.concat([decipher.update(Buffer.from(encrypted,'base64url')),decipher.final()]).toString('utf8'));
}
const legacyA=(suffix='1')=>({
 phoneNumberId:`71100${suffix}`,businessAccountId:`72100${suffix}`,appId:`73100${suffix}`,
 accessToken:`fixture-token-a-${suffix}`,appSecret:`fixture-secret-a-${suffix}`,verifyToken:`fixture-verify-a-${suffix}`,apiVersion:'v22.0',
 verifiedName:'Original company A',displayPhoneNumber:'+55 61 99990-0001',qualityRating:'GREEN',registrationPin:'123456',
 connectedAt:'2026-01-02T03:04:05.000Z',webhooksSubscribed:true,onboardingMethod:'direct_cloud_api',coexistence:true,tokenExpiresAt:'2027-01-02T03:04:05.000Z'
});
const inputB=(suffix='1')=>({
 phone_number_id:`81100${suffix}`,business_account_id:`82100${suffix}`,app_id:`83100${suffix}`,
 access_token:`fixture-token-b-${suffix}`,app_secret:`fixture-secret-b-${suffix}`,verify_token:`fixture-verify-b-${suffix}`,api_version:'v26.0'
});
const number=(companyId,phoneNumberId)=>stored(companyId).numbers.find(value=>value.phoneNumberId===phoneNumberId);
function assertCredential(config,expected){
 assert.equal(config.phoneNumberId,expected.phoneNumberId);
 for(const key of ['accessToken','appSecret','businessAccountId','apiVersion'])assert.equal(config[key],expected[key],key);
}
function directTransport(context,input){
 const calls=[];
 context.mock.method(globalThis,'fetch',async(address,options={})=>{
  const url=new URL(address);assert.equal(url.origin,'https://graph.facebook.com');assert.ok(url.pathname.startsWith('/v26.0/'));
  const method=options.method||'GET',authorization=new Headers(options.headers).get('authorization');
  const path=url.pathname.slice('/v26.0'.length);calls.push({path,method,authorization});
  if(path==='/debug_token'){
   assert.equal(url.searchParams.get('input_token'),input.access_token);assert.equal(authorization,`Bearer ${input.app_id}|${input.app_secret}`);
   return Response.json({data:{is_valid:true,app_id:input.app_id,scopes:['whatsapp_business_management','whatsapp_business_messaging'],expires_at:0}});
  }
  if(path===`/${input.business_account_id}/phone_numbers`){
   assert.equal(authorization,`Bearer ${input.access_token}`);
   return Response.json({data:[{id:input.phone_number_id,verified_name:'Connected company B',display_phone_number:'+55 61 99990-0002',quality_rating:'YELLOW'}]});
  }
  if(path===`/${input.app_id}/subscriptions`&&method==='GET'){
   assert.equal(authorization,`Bearer ${input.app_id}|${input.app_secret}`);
   return Response.json({data:[{object:'whatsapp_business_account',active:true,fields:['messages','smb_message_echoes']}]});
  }
  if(path===`/${input.business_account_id}/subscribed_apps`&&method==='POST'){
   assert.equal(authorization,`Bearer ${input.access_token}`);return Response.json({success:true});
  }
  throw Error(`Unexpected fixture Graph request: ${method} ${path}`);
 });
 return calls;
}
function validationTransport(context,config,label){
 const calls=[];
 context.mock.method(globalThis,'fetch',async(address,options={})=>{
  const url=new URL(address);assert.equal(url.origin,'https://graph.facebook.com');
  assert.equal(new Headers(options.headers).get('authorization'),`Bearer ${config.accessToken}`);
  const method=options.method||'GET';calls.push({path:url.pathname,method});
  if(url.pathname===`/${config.apiVersion}/${config.phoneNumberId}`&&method==='GET')return Response.json({verified_name:label,display_phone_number:'+55 61 99990-0999',quality_rating:'RED'});
  if(url.pathname===`/${config.apiVersion}/${config.businessAccountId}/subscribed_apps`&&method==='POST')return Response.json({success:true});
  if(url.pathname===`/${config.apiVersion}/${config.businessAccountId}`&&method==='GET'){
   assert.match(url.searchParams.get('fields'),/^analytics\.start\(/);return Response.json({analytics:{data:[]}});
  }
  throw Error(`Unexpected fixture Graph request: ${method} ${url.pathname}`);
 });
 return calls;
}

test('saving number B materializes legacy number A with its own credentials, version and metadata',context=>{
 context.mock.method(globalThis,'fetch',()=>{throw Error('Saving encrypted fixture credentials must not access a provider');});
 const companyId=tenant(),foreignCompany=tenant(),a={...legacyA('1'),apiVersion:'v25.0'},b=inputB('1'),foreign=legacyA('9');
 seedLegacy(companyId,a);seedLegacy(foreignCompany,foreign);const foreignBefore=ciphertext(foreignCompany);
 assert.equal(stored(companyId).numbers,undefined,'fixture exercises the original single-number format');
 const result=saveMetaConfig(b,companyId);
 assert.equal(result.connected,false,'saving new credentials alone does not validate the connection');assert.equal(metaConfig(companyId).phoneNumberId,b.phone_number_id);
 assert.deepEqual(number(companyId,a.phoneNumberId),a,'the inactive original number keeps all of its original fields');
 assertCredential(metaConfig(companyId,a.phoneNumberId),a);
 assertCredential(metaConfig(companyId,b.phone_number_id),{phoneNumberId:b.phone_number_id,accessToken:b.access_token,appSecret:b.app_secret,businessAccountId:b.business_account_id,apiVersion:b.api_version});
 const bBefore=metaConfig(companyId,b.phone_number_id).numbers.find(value=>value.phoneNumberId===b.phone_number_id);
 saveMetaConfig({phone_number_id:a.phoneNumberId},companyId);
 const editedA=metaConfig(companyId,a.phoneNumberId);
 assert.equal(metaConfig(companyId).phoneNumberId,a.phoneNumberId);assertCredential(editedA,a);
 assert.equal(editedA.apiVersion,'v25.0','editing A without api_version must not inherit active B’s v26.0');
 assert.equal(editedA.verifyToken,a.verifyToken,'editing A without verify_token must retain A’s own verification token');
 assert.deepEqual(number(companyId,b.phone_number_id),bBefore,'saving A leaves B’s effective per-number credentials and metadata unchanged');
 assert.equal(ciphertext(foreignCompany),foreignBefore);assert.deepEqual(stored(foreignCompany),foreign);
 assert.equal(metaConfig(foreignCompany,a.phoneNumberId).accessToken,undefined);assert.deepEqual(metaConfig(foreignCompany,a.phoneNumberId).numbers,[]);
 const before=ciphertext(foreignCompany);
 assert.throws(()=>saveMetaConfig({...b,phone_number_id:a.phoneNumberId},foreignCompany),error=>error.statusCode===409);
 assert.equal(ciphertext(foreignCompany),before);
 for(const secret of [a.accessToken,a.appSecret,b.access_token,b.app_secret])assert.ok(!ciphertext(companyId).includes(secret));
 const publicResult=JSON.stringify(result);for(const secret of [a.accessToken,a.appSecret,b.access_token,b.app_secret])assert.ok(!publicResult.includes(secret));
});

test('direct connection of B preserves legacy A and only commits credentials in the selected company',async context=>{
 const companyId=tenant(),foreignCompany=tenant(),a=legacyA('2'),b=inputB('2');
 seedLegacy(companyId,a);seedLegacy(foreignCompany,legacyA('8'));const foreignBefore=ciphertext(foreignCompany);
 const calls=directTransport(context,b);
 const result=await connectWhatsAppDirect(b,companyId,'https://atenva-fixture.test/api/webhooks/whatsapp');
 assert.equal(result.connected,true);assert.equal(result.onboarding_method,'direct_cloud_api');
 assert.equal(metaConfig(companyId).phoneNumberId,b.phone_number_id);assert.deepEqual(number(companyId,a.phoneNumberId),a);
 assertCredential(metaConfig(companyId,a.phoneNumberId),a);
 assertCredential(metaConfig(companyId,b.phone_number_id),{phoneNumberId:b.phone_number_id,accessToken:b.access_token,appSecret:b.app_secret,businessAccountId:b.business_account_id,apiVersion:'v26.0'});
 assert.equal(number(companyId,b.phone_number_id).appId,b.app_id);assert.equal(ciphertext(foreignCompany),foreignBefore);
 assert.equal(calls.filter(call=>call.path===`/${b.business_account_id}/subscribed_apps`&&call.method==='POST').length,2);
 assert.ok(calls.every(call=>!call.path.includes(a.phoneNumberId)&&!call.path.includes(a.businessAccountId)));
 await assert.rejects(()=>connectWhatsAppDirect(b,foreignCompany,'https://atenva-fixture.test/api/webhooks/whatsapp'),error=>error.statusCode===409);
 assert.equal(calls.length,5,'a foreign company is rejected before any Graph request');assert.equal(ciphertext(foreignCompany),foreignBefore);
});

test('revalidating the active number updates only its metadata and uses each number’s own token and API version',async context=>{
 const companyId=tenant(),foreignCompany=tenant(),a=legacyA('3'),b=inputB('3');
 seedLegacy(companyId,a);seedLegacy(foreignCompany,legacyA('7'));saveMetaConfig(b,companyId);
 const foreignBefore=ciphertext(foreignCompany),originalA=number(companyId,a.phoneNumberId),activeB=metaConfig(companyId,b.phone_number_id);
 const bCalls=validationTransport(context,activeB,'Revalidated company B');
 const result=await testMetaConnection(companyId);
 assert.equal(result.initial_sync.synced,true);assert.equal(result.verified_name,'Revalidated company B');assert.equal(bCalls.length,3);
 assert.deepEqual(number(companyId,a.phoneNumberId),originalA,'testing active B cannot overwrite A’s identity, quality, registration or connection metadata');
 assertCredential(metaConfig(companyId,a.phoneNumberId),a);assertCredential(metaConfig(companyId,b.phone_number_id),activeB);
 const checkedB=number(companyId,b.phone_number_id);assert.equal(checkedB.verifiedName,'Revalidated company B');assert.equal(checkedB.qualityRating,'RED');assert.equal(checkedB.webhooksSubscribed,true);
 assert.notEqual(checkedB.connectedAt,null);assert.equal(ciphertext(foreignCompany),foreignBefore);
 selectWhatsAppNumber(companyId,a.phoneNumberId);
 const aCalls=validationTransport(context,metaConfig(companyId,a.phoneNumberId),'Revalidated company A');
 const testedA=await testMetaConnection(companyId);
 assert.equal(testedA.initial_sync.synced,true);assert.equal(testedA.verified_name,'Revalidated company A');assert.equal(aCalls.length,3);
 assert.ok(aCalls.every(call=>call.path.startsWith('/v22.0/')));assert.ok(bCalls.every(call=>call.path.startsWith('/v26.0/')));
 assert.deepEqual(number(companyId,b.phone_number_id),checkedB,'testing A after switching back must preserve B’s checked metadata and credentials');
 assertCredential(metaConfig(companyId,a.phoneNumberId),a);assertCredential(metaConfig(companyId,b.phone_number_id),activeB);
 assert.equal(ciphertext(foreignCompany),foreignBefore);
});

test('delivery diagnostics read only the active company number and redact subscribed apps',async context=>{
 const companyId=tenant(),a=legacyA('99'),other=legacyA('98'),url=new URL('https://fixture/api/meta/whatsapp/diagnostics');
 seedLegacy(companyId,{...a,numbers:[a,other]});
 const before=ciphertext(companyId),requests=[];
 assert.throws(()=>prepareMetaRead(companyId,url,{isMaster:false}),{statusCode:403});
 assert.throws(()=>prepareMetaRead(null,url,{isMaster:true}),{statusCode:403});
 const read=prepareMetaRead(companyId,url,{isMaster:true});
 context.mock.method(globalThis,'fetch',async(address,options)=>{
  const target=new URL(address);requests.push(target.pathname);
  assert.equal(target.hostname,'graph.facebook.com');
  assert.equal(options.method,undefined);
  assert.equal(options.headers.Authorization,`Bearer ${a.accessToken}`);
  if(target.pathname===`/${a.apiVersion}/${a.phoneNumberId}`)
   return Response.json({id:a.phoneNumberId,platform_type:'CLOUD_API',is_on_biz_app:true});
  assert.equal(target.pathname,`/${a.apiVersion}/${a.businessAccountId}/subscribed_apps`);
  return Response.json({data:[{whatsapp_business_api_data:{id:a.appId}},{id:other.appId}]});
 });
 assert.deepEqual(await read.execute(),{phone_confirmed:true,cloud_api:true,business_app:true,app_subscribed:true});
 assert.equal(requests.length,2);
 assert.equal(ciphertext(companyId),before);
 validateMetaRead(read);
 selectWhatsAppNumber(companyId,other.phoneNumberId);
 assert.throws(()=>validateMetaRead(read),{statusCode:409});
});
