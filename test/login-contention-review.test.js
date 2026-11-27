import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'login-webhook-contention-'));
for(const key of ['ATENVA_SNAPSHOT_PROVIDER','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_DELTA_URL','SNAPSHOT_SYNC_KEY','SUPABASE_ANON_KEY'])process.env[key]='';
Object.assign(process.env,{DATABASE_PATH:join(directory,'app.sqlite'),VERCEL:'1',NODE_ENV:'test',ADMIN_EMAIL:'local-admin@fixture.test',ADMIN_PASSWORD:'LocalAdminFixture!2026',ADMIN_PASSWORD_B64:'',SESSION_SECRET:'synthetic-session-secret-for-local-tests-only',WHATSAPP_SIMULATE:'false'});
const originalFetch=globalThis.fetch;
const {default:handler}=await import('../server.js');
const {db,run,get,closeDatabase}=await import('../src/db.js');
const {login,hashPassword}=await import('../src/auth.js');
const {saveMetaConfig}=await import('../src/integrations.js');
const email='parceiro@fixture.test',password='LocalPartnerFixture!2026',slug='parceiros-fixture';
run('UPDATE company_profiles SET slug=?,name=? WHERE id=1',[slug,'Parceiros de teste local']);
const partnerId=Number(run("INSERT INTO users(name,email,password_hash,role,avatar,status,is_active,is_master,active_company_id) VALUES(?,?,?,'agent','PF','online',1,0,1)",['Parceiro Fixture',email,hashPassword(password)]).lastInsertRowid);
run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(1,?,'agent',1)",[partnerId]);
run('UPDATE company_agent_config SET enabled=0,autonomy_level=0');
saveMetaConfig({phone_number_id:'7654321',business_account_id:'1234567',access_token:'fixture-only-status-token',app_secret:'fixture-only-status-secret',verify_token:'fixture-only-verify'});
const conversationId=get('SELECT MIN(id) AS id FROM conversations').id;
for(let index=0;index<4;index++)run("INSERT INTO messages(conversation_id,whatsapp_message_id,direction,sender_type,type,content,status) VALUES(?,?,'outbound','human','text',?,'sent')",[conversationId,`wamid.login-queue.${index}`,'Synthetic delivered-status fixture']);
const bootstrap=login({email,password,companySlug:slug,ip:'bootstrap-fixture',userAgent:'local-fixture'});
assert.equal(bootstrap.user.id,partnerId);
db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
let durableBytes=readFileSync(process.env.DATABASE_PATH),version=1,lease=null,acquires=0,puts=0,releases=0,providerAttempts=0;
const events=[],acquireEntered=Promise.withResolvers(),acquireGate=Promise.withResolvers(),putEntered=[Promise.withResolvers(),Promise.withResolvers()],putGates=[Promise.withResolvers(),Promise.withResolvers()],releaseEntered=Promise.withResolvers(),releaseGate=Promise.withResolvers();
let rejectNextPut=false;
Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'http://127.0.0.1:43210/synthetic-snapshot',ORACLE_SNAPSHOT_KEY:'synthetic-local-snapshot-key-long-enough'});
globalThis.fetch=async(input,options={})=>{
  const url=new URL(input);
  if(url.origin!=='http://127.0.0.1:43210'||url.pathname!=='/synthetic-snapshot'){providerAttempts++;throw Error('External provider access blocked by independent login fixture');}
  if(options.method==='POST'){
    const index=++acquires;events.push({kind:'acquire',index});
    if(index===1){acquireEntered.resolve();await acquireGate.promise;}
    assert.equal(lease,null,'the real scheduler must never overlap write reservations');
    lease=`fixture-lease-${index}`;return Response.json({lease});
  }
  if(options.method==='DELETE'){
    const index=++releases;events.push({kind:'release',index});
    assert.equal(options.headers['x-atenva-snapshot-lease'],lease);
    if(index===1){releaseEntered.resolve();await releaseGate.promise;}
    lease=null;return Response.json({released:true});
  }
  if(options.method==='PUT'){
    const index=++puts;events.push({kind:'put-start',index});
    assert.equal(options.headers['x-atenva-snapshot-lease'],lease);
    if(rejectNextPut){rejectNextPut=false;return Response.json({error:'synthetic storage refusal'},{status:400});}
    if(index<=2){putEntered[index-1].resolve();await putGates[index-1].promise;}
    durableBytes=Buffer.from(options.body);version++;events.push({kind:'put-confirmed',index});
    return Response.json({saved:true,version},{headers:{etag:`"fixture-${version}"`}});
  }
  events.push({kind:'read',version});return new Response(durableBytes,{headers:{etag:`"fixture-${version}"`}});
};
const operations=new Set();
const server=http.createServer((request,response)=>{
  const task=Promise.resolve(handler(request,response));operations.add(task);
  void task.catch(error=>{if(!response.headersSent){response.writeHead(500);response.end(JSON.stringify({error:String(error.code||'fixture-handler-error')}));}}).finally(()=>operations.delete(task));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const headers={'content-type':'application/json',origin};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function bounded(promise){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('login contention fixture did not settle')),5000);})]);}finally{clearTimeout(timer);}}
async function until(predicate){const limit=Date.now()+5000;while(!predicate()){if(Date.now()>limit)throw Error('login contention observation did not appear');await tick();}}
function durableCounts(){const file=join(directory,'durable-check.sqlite');writeFileSync(file,durableBytes);const snapshot=new DatabaseSync(file,{readOnly:true});try{return {sessions:snapshot.prepare('SELECT count(*) AS n FROM sessions WHERE user_id=?').get(partnerId).n,delivered:snapshot.prepare("SELECT count(*) AS n FROM messages WHERE whatsapp_message_id LIKE 'wamid.login-queue.%' AND status='delivered'").get().n};}finally{snapshot.close();}}
after(async()=>{
  acquireGate.resolve();for(const gate of putGates)gate.resolve();releaseGate.resolve();
  await Promise.allSettled([...operations]);
  await new Promise(resolve=>server.close(resolve));
  globalThis.fetch=originalFetch;closeDatabase();rmSync(directory,{recursive:true,force:true});
});

test('a valid tenant login stays durable and usable while signed webhooks compete for the snapshot writer',async()=>{
  let webhookAcks=0,loginSettled=false;
  const webhooks=Array.from({length:4},(_,index)=>{
    const body=JSON.stringify({object:'whatsapp_business_account',entry:[{id:'1234567',changes:[{field:'messages',value:{metadata:{phone_number_id:'7654321'},statuses:[{id:`wamid.login-queue.${index}`,status:'delivered',timestamp:String(Math.floor(Date.now()/1000))}]}}]}]});
    return originalFetch(origin+'/api/webhooks/whatsapp',{method:'POST',headers:{...headers,'x-hub-signature-256':'sha256='+createHmac('sha256','fixture-only-status-secret').update(body).digest('hex')},body}).then(async response=>{webhookAcks++;assert.equal(response.status,200);return response.json();});
  });
  await bounded(acquireEntered.promise);
  const cookie=bootstrap.cookie.split(';')[0];
  const me=await bounded(originalFetch(origin+'/api/auth/me',{headers:{cookie}}));
  assert.equal(me.status,200,'a distributed reservation waiting on webhooks must not block committed reads');
  assert.equal((await me.json()).user.id,partnerId);
  const readsBefore=events.filter(event=>event.kind==='read').length;
  const signingIn=originalFetch(origin+'/api/auth/login',{method:'POST',headers,body:JSON.stringify({email,password,company_slug:slug})}).then(response=>{loginSettled=true;return response;});
  await until(()=>events.filter(event=>event.kind==='read').length>readsBefore);
  assert.equal(acquires,1);assert.equal(loginSettled,false);assert.equal(webhookAcks,0);
  acquireGate.resolve();await bounded(putEntered[0].promise);
  assert.equal(loginSettled,false);assert.equal(webhookAcks,0,'webhooks must not ACK uncommitted status changes');
  assert.deepEqual(durableCounts(),{sessions:1,delivered:0});
  putGates[0].resolve();await bounded(releaseEntered.promise);
  await bounded(Promise.all(webhooks));
  assert.equal(loginSettled,false,'the waiting login cannot bypass another writer cleanup');
  assert.deepEqual(durableCounts(),{sessions:1,delivered:4});
  releaseGate.resolve();await bounded(putEntered[1].promise);
  assert.equal(loginSettled,false,'a correct password must not receive a cookie before its own session is persisted');
  assert.equal(durableCounts().sessions,1);
  putGates[1].resolve();const response=await bounded(signingIn);
  assert.equal(response.status,200);const body=await response.json();assert.equal(body.user.id,partnerId);assert.equal(body.user.companySlug,slug);assert.ok(body.csrfToken);
  const newCookie=response.headers.get('set-cookie');assert.ok(newCookie?.includes('verde_session='));
  assert.doesNotMatch(JSON.stringify(body),/password_hash|token_hash|passwordMatches|normalizedEmail/);
  await bounded(Promise.allSettled([...operations]));
  assert.deepEqual(durableCounts(),{sessions:2,delivered:4});assert.equal(lease,null);assert.equal(acquires,2);assert.equal(releases,2);
  const authenticated=await originalFetch(origin+'/api/auth/me',{headers:{cookie:newCookie.split(';')[0]}});
  assert.equal(authenticated.status,200);assert.equal((await authenticated.json()).user.id,partnerId);
  const priorAcquires=acquires;
  const denied=await originalFetch(origin+'/api/auth/login',{method:'POST',headers,body:JSON.stringify({email,password,company_slug:'foreign-tenant-fixture'})});
  assert.equal(denied.status,403);assert.equal(denied.headers.get('set-cookie'),null);assert.equal(acquires,priorAcquires);
  assert.equal(providerAttempts,0);
});

test('a valid login with refused durable storage receives no cookie and cannot replace its committed session state',async()=>{
  rejectNextPut=true;
  const response=await originalFetch(origin+'/api/auth/login',{method:'POST',headers,body:JSON.stringify({email,password,company_slug:slug})});
  assert.equal(response.status,503);assert.equal(response.headers.get('set-cookie'),null);
  assert.equal((await response.json()).retryable,true);assert.equal(durableCounts().sessions,2);
  await bounded(Promise.allSettled([...operations]));assert.equal(lease,null);assert.equal(providerAttempts,0);
  const me=await originalFetch(origin+'/api/auth/me',{headers:{cookie:bootstrap.cookie.split(';')[0]}});
  assert.equal(me.status,200);assert.equal((await me.json()).user.id,partnerId);assert.equal(get('SELECT count(*) AS n FROM sessions WHERE user_id=?',[partnerId]).n,2);
});
