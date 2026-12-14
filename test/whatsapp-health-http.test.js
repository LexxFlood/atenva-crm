import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

const folder=mkdtempSync(join(tmpdir(),'atenva-whatsapp-health-http-'));
for(const name of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|META_|WHATSAPP_)/.test(name))delete process.env[name];
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'whatsapp-health-session-fixture-only',INTEGRATION_ENCRYPTION_KEY:'whatsapp-health-encryption-fixture-only',ADMIN_EMAIL:'health-admin@fixture.test',ADMIN_PASSWORD:'HealthAdmin!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'health-admin@fixture.test',BOOTSTRAP_MASTER_EMAILS:'',TRUST_PROXY:'true'});
delete process.env.ADMIN_PASSWORD_B64;
const realFetch=globalThis.fetch;
let graphMode='expired',graphCalls=[],remote=null;
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input);
 if(url.origin==='https://graph.facebook.com'){
  graphCalls.push({path:url.pathname,method:options.method||'GET',authorization:new Headers(options.headers).get('authorization')});
  if(graphMode==='network')throw new Error('Synthetic network failure');
  if(graphMode==='ordinary')return Response.json({error:{code:100,message:'Synthetic invalid fields'}},{status:400});
  if(graphMode==='transient')return Response.json({error:{code:2,message:'Synthetic temporary provider error'}},{status:500});
  if(graphMode==='subscription'&&!url.pathname.endsWith('/subscribed_apps'))return Response.json({display_phone_number:'+55 61 99990-0001',verified_name:'Fixture WhatsApp',quality_rating:'GREEN'});
  return Response.json({error:{code:190,error_subcode:463,message:'PRIVATE_PROVIDER_TOKEN_DETAILS_MUST_NOT_LEAK'}},{status:401});
 }
 if(remote&&url.origin==='http://127.0.0.1:43210')return remote.fetch(url,options);
 throw new Error('WhatsApp health tests must never contact a real provider');
};
const {default:handler}=await import('../server.js');
const database=await import('../src/db.js');
const {run,get}=database;
const {hashPassword,login}=await import('../src/auth.js');
const {metaConfig,publicMetaConfig}=await import('../src/integrations.js');
const encryptionKey=createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY).digest();
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
let serial=0,requestSerial=0,copySerial=0,remoteSerial=0;
const setting=companyId=>`integration:meta-whatsapp:${companyId}`;
const encrypted=companyId=>get('SELECT value FROM settings WHERE key=?',[setting(companyId)]).value;
function decode(value){const [version,iv,tag,body]=value.split('.');assert.equal(version,'v1');const decipher=createDecipheriv('aes-256-gcm',encryptionKey,Buffer.from(iv,'base64url'));decipher.setAuthTag(Buffer.from(tag,'base64url'));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(body,'base64url')),decipher.final()]).toString());}
function fixture(){
 const index=++serial,slug=`whatsapp-health-${index}`,companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`WhatsApp health ${index}`,slug]).lastInsertRowid),phone=`761000${index}`,second=`762000${index}`,waba=`771000${index}`,token=`fixture-health-token-${index}`;
 const userId=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,'admin',1,1,?)",[`Health owner ${index}`,`health-owner-${index}@fixture.test`,hashPassword('HealthAccess!2026'),companyId]).lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'owner',1)",[companyId,userId]);
 const number=(phoneNumberId,accessToken)=>({phoneNumberId,businessAccountId:waba,accessToken,appSecret:`fixture-health-app-${index}`,verifyToken:`fixture-health-verify-${index}`,apiVersion:'v26.0',connectedAt:'2026-01-02T00:00:00Z',webhooksSubscribed:true,verifiedName:`Fixture ${index}`,displayPhoneNumber:'+55 61 99990-0001',tokenExpiresAt:null}),first=number(phone,token),other=number(second,`fixture-secondary-token-${index}`),stored={...first,activePhoneNumberId:phone,numbers:[first,other]},iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryptionKey,iv),ciphertext=Buffer.concat([cipher.update(JSON.stringify(stored)),cipher.final()]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[setting(companyId),['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),ciphertext.toString('base64url')].join('.')]);
 const auth=login({email:`health-owner-${index}@fixture.test`,password:'HealthAccess!2026',companySlug:slug});
 return {companyId,slug,userId,phone,second,waba,token,appSecret:first.appSecret,auth};
}
async function request(f,{method='POST',path='/api/meta/test',body={},headers={},authenticated=true}={}){
 const response=await realFetch(base+path,{method,headers:{origin:base,'content-type':'application/json','x-forwarded-for':`192.0.2.${++requestSerial}`,...(authenticated?{cookie:f.auth.cookie.split(';')[0],'x-csrf-token':f.auth.csrfToken,'x-atenva-company':f.slug}:{}),...headers},...(method==='GET'?{}:{body:JSON.stringify(body)})});
 return {status:response.status,headers:response.headers,data:await response.json()};
}
function startRemote({failPut=false,gate=null,entered=null}={}){
 database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();const instance=++remoteSerial;let bytes=readFileSync(database.databasePath),version=1,etag=`"health-fixture-${instance}-1"`;const events=[];
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'http://127.0.0.1:43210/snapshot',ORACLE_SNAPSHOT_KEY:'health-http-snapshot-fixture-key-only'});
 const value={events,get bytes(){return bytes;},fetch:async(url,options)=>{
  const action=url.searchParams.get('action');
  if(action==='acquire'){events.push('acquire');return Response.json({lease:'health-fixture-lease'});}
  if(action==='release'){events.push('release');return Response.json({released:true});}
  if(options.method==='PUT'){
   events.push('persist-start');entered?.resolve();if(gate)await gate.promise;
   if(failPut)return Response.json({error:'Synthetic storage failure'},{status:400});
   bytes=Buffer.from(options.body);etag=`"health-fixture-${instance}-${++version}"`;events.push('persist-done');return Response.json({version},{headers:{etag}});
  }
  events.push('read');const headers={etag,'x-atenva-snapshot-max-bytes':'30000000'};return options.headers?.['If-None-Match']===etag?new Response(null,{status:304,headers}):new Response(bytes,{headers});
 }};remote=value;return value;
}
function stopRemote(){remote=null;delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;}
function storedInSnapshot(bytes,companyId){const path=join(folder,`snapshot-inspection-${++copySerial}.sqlite`);writeFileSync(path,bytes);const copy=new DatabaseSync(path,{readOnly:true});try{return decode(copy.prepare('SELECT value FROM settings WHERE key=?').get(setting(companyId)).value);}finally{copy.close();rmSync(path,{force:true});}}
const health=(config,phone)=>config.numbers.find(number=>number.phoneNumberId===phone).credentialHealth;
async function bounded(promise,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),2000);})]);}finally{clearTimeout(timer);}}
function assertSafe(result,f){const payload=JSON.stringify(result.data);for(const secret of [f.token,f.appSecret,'PRIVATE_PROVIDER_TOKEN_DETAILS_MUST_NOT_LEAK','fingerprint','integrationStatusUpdated'])assert.ok(!payload.includes(secret));}
after(async()=>{stopRemote();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));globalThis.fetch=realFetch;database.closeDatabase();rmSync(folder,{recursive:true,force:true});});

test('a permanent Graph rejection returns 400 only after its exact-number health marker is durable and reloadable',async()=>{
 const f=fixture(),foreign=fixture(),foreignBefore=encrypted(foreign.companyId),otherBefore=decode(encrypted(f.companyId)).numbers.find(number=>number.phoneNumberId===f.second),gate=Promise.withResolvers(),entered=Promise.withResolvers(),store=startRemote({gate,entered});graphMode='expired';graphCalls=[];
 let settled=false;const pending=request(f,{body:{company_id:foreign.companyId,phone_number_id:foreign.phone}});pending.finally(()=>{settled=true;}).catch(()=>{});
 try{
  await bounded(entered.promise,'the health marker did not reach persistence');assert.equal(settled,false);assert.ok(!store.events.includes('persist-done'));assert.equal(health(storedInSnapshot(store.bytes,f.companyId),f.phone),undefined);
  assert.equal(metaConfig(f.companyId).credentialHealth.state,'reauthorization_required');gate.resolve();const result=await bounded(pending,'the durable health validation did not finish');
  assert.equal(result.status,400);assert.equal(result.data.code,'WHATSAPP_REAUTHORIZATION_REQUIRED');assert.equal(result.data.requires_reauthorization,true);assertSafe(result,f);assert.ok(store.events.includes('persist-done'));
  const durable=storedInSnapshot(store.bytes,f.companyId),marker=health(durable,f.phone);assert.equal(marker.state,'reauthorization_required');assert.equal(marker.reason,'expired');assert.equal(marker.fingerprint,createHash('sha256').update(JSON.stringify([f.phone,f.token])).digest('hex'));assert.ok(Number.isFinite(Date.parse(marker.checkedAt)));assert.equal(health(durable,f.second),undefined);
  assert.deepEqual(decode(encrypted(f.companyId)).numbers.find(number=>number.phoneNumberId===f.second),otherBefore);assert.equal(encrypted(foreign.companyId),foreignBefore);assert.deepEqual(graphCalls.map(call=>call.path),[`/v26.0/${f.phone}`]);assert.equal(graphCalls[0].authorization,`Bearer ${f.token}`);
  const reloaded=await request(f,{method:'GET',path:'/api/meta/status'});assert.equal(reloaded.status,200);assert.equal(reloaded.data.requires_reauthorization,true);assert.equal(reloaded.data.token_expired,true);assertSafe(reloaded,f);assert.equal(reloaded.data.whatsapp_numbers.find(number=>number.phone_number_id===f.second).requires_reauthorization,false);
 }finally{gate.resolve();await pending;stopRemote();}
});

test('a failed durable save returns a retryable 503 and never presents an uncommitted reauthorization as saved',async()=>{
 const f=fixture(),foreign=fixture(),before=encrypted(f.companyId),foreignBefore=encrypted(foreign.companyId),store=startRemote({failPut:true});graphMode='expired';graphCalls=[];
 try{
  const result=await request(f);assert.equal(result.status,503);assert.equal(result.data.retryable,true);assert.equal(result.data.code,undefined);assert.equal(result.data.requires_reauthorization,undefined);assertSafe(result,f);assert.ok(store.events.includes('persist-start'));assert.ok(!store.events.includes('persist-done'));
  const durable=storedInSnapshot(store.bytes,f.companyId);assert.equal(health(durable,f.phone),undefined);
  const reloaded=await request(f,{method:'GET',path:'/api/meta/status'});assert.equal(reloaded.status,200);assert.equal(reloaded.data.requires_reauthorization,false);assert.equal(encrypted(f.companyId),before);assert.equal(encrypted(foreign.companyId),foreignBefore);
 }finally{stopRemote();}
});

test('ordinary provider validation errors and transient failures do not mark or persist expired credentials',async()=>{
 for(const [mode,status] of [['ordinary',400],['transient',400],['network',500]]){
  const f=fixture(),foreign=fixture(),before=encrypted(f.companyId),foreignBefore=encrypted(foreign.companyId),store=startRemote();graphMode=mode;graphCalls=[];
  try{
   const result=await request(f);assert.equal(result.status,status,mode);assert.equal(result.data.requires_reauthorization,undefined);assert.equal(result.data.code,undefined);assert.equal(metaConfig(f.companyId).credentialHealth,null);assert.equal(publicMetaConfig(f.companyId).requires_reauthorization,false);assert.equal(encrypted(f.companyId),before);assert.equal(encrypted(foreign.companyId),foreignBefore);assert.ok(!store.events.includes('persist-start'));assert.equal(health(storedInSnapshot(store.bytes,f.companyId),f.phone),undefined);assert.equal(graphCalls.length,1);
  }finally{stopRemote();}
 }
});

test('missing authentication, invalid CSRF and a foreign origin never reach Graph or change connection health',async()=>{
 const f=fixture(),before=encrypted(f.companyId);graphMode='expired';graphCalls=[];
 assert.equal((await request(f,{authenticated:false})).status,401);assert.equal((await request(f,{headers:{'x-csrf-token':'incorrect-fixture-token'}})).status,403);assert.equal((await request(f,{headers:{origin:'https://foreign-origin.invalid'}})).status,403);assert.equal(graphCalls.length,0);assert.equal(encrypted(f.companyId),before);assert.equal(publicMetaConfig(f.companyId).requires_reauthorization,false);
});

test('a permanent rejection from webhook subscription is also durably marked before returning the validation error',async()=>{
 const f=fixture(),foreign=fixture(),foreignBefore=encrypted(foreign.companyId),store=startRemote();graphMode='subscription';graphCalls=[];
 try{
  const result=await request(f);assert.equal(result.status,400);assert.equal(result.data.code,'WHATSAPP_REAUTHORIZATION_REQUIRED');assert.equal(result.data.requires_reauthorization,true);assertSafe(result,f);assert.deepEqual(graphCalls.map(call=>[call.method,call.path]),[['GET',`/v26.0/${f.phone}`],['POST',`/v26.0/${f.waba}/subscribed_apps`]]);assert.equal(health(storedInSnapshot(store.bytes,f.companyId),f.phone).state,'reauthorization_required');assert.ok(store.events.includes('persist-done'));assert.equal(encrypted(foreign.companyId),foreignBefore);
 }finally{stopRemote();}
});
