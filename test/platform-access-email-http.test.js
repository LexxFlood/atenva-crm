import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const directory=mkdtempSync(join(tmpdir(),'atenva-platform-access-http-'));
for(const key of Object.keys(process.env))if(key.startsWith('ORACLE_')||key.startsWith('SUPABASE_')||key.startsWith('SNAPSHOT_')||key.startsWith('AI_')||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.db'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'platform-access-http-fixture-only-secret',ADMIN_EMAIL:'',ADMIN_PASSWORD:'',PLATFORM_PRIMARY_ADMIN_EMAIL:'owner@access-http.fixture.test',BOOTSTRAP_MASTER_EMAILS:'',TRUST_PROXY:'true',PUBLIC_URL:'https://access-http.fixture.test',RESEND_API_KEY:'synthetic-access-http-fixture-only',EMAIL_FROM:'Atenva Test <access@fixture.test>'});
delete process.env.ADMIN_PASSWORD_B64;
const realFetch=globalThis.fetch,mails=[];let mailMode='sent',mailGate=null,mailEntered=null,remote=null;
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input);
 if(url.origin==='https://api.resend.com'&&url.pathname==='/emails'){
  const mail={options,body:JSON.parse(options.body)};mails.push(mail);mailEntered?.resolve(mail);if(remote)assert.equal(remote.activeLeases,0,'the mail provider must run without the snapshot writer');
  if(mailGate)await mailGate.promise;
  if(mailMode==='failed')return Response.json({message:'private-provider-fixture-error'},{status:503});
  return Response.json(mailMode==='unconfirmed'?{}:{id:'access-http-provider-'+mails.length});
 }
 if(remote&&url.origin==='http://127.0.0.1:43211')return remote.fetch(url,options);
 throw Error('The access-mail HTTP tests must not call any external service');
};
const {default:handler}=await import('../server.js');
const database=await import('../src/db.js');
const {run,get,all}=database;
const {hashPassword,verifyPassword,login}=await import('../src/auth.js');
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;let serial=0,ipSerial=0;
const originalPassword='OriginalAccess!2026';
function fixture({owner=false}={}){
 const n=++serial,companySlug=`access-http-company-${n}`,companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",['HTTP access '+n,companySlug]).lastInsertRowid),email=owner?process.env.PLATFORM_PRIMARY_ADMIN_EMAIL:`person-${n}@access-http.fixture.test`,passwordHash=hashPassword(originalPassword),userId=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,?,1,?,?)',['HTTP person '+n,email,passwordHash,owner?'admin':'agent',Number(owner),owner?null:companyId]).lastInsertRowid);
 if(!owner)run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[companyId,userId]);
 return {companyId,companySlug,email,passwordHash,userId};
}
const owner=fixture({owner:true});
const session=f=>login({email:f.email,password:originalPassword,...(!f.isOwner&&f.userId!==owner.userId?{companySlug:f.companySlug}:{})});
async function request(path,{method='POST',body={},headers={},ip=`192.0.2.${++ipSerial}`}={}){
 const response=await realFetch(base+path,{method,headers:{origin:base,'content-type':'application/json','x-forwarded-for':ip,...headers},...(method==='GET'?{}:{body:JSON.stringify(body)})});return {status:response.status,headers:response.headers,data:await response.json()};
}
const actorHeaders=auth=>({cookie:auth.cookie.split(';')[0],'x-csrf-token':auth.csrfToken});
const resend=(f,auth,key,options={})=>request(`/api/platform/users/${f.userId}/resend-access`,{body:{company_id:f.companyId},...options,headers:{...actorHeaders(auth),'idempotency-key':key,...options.headers}});
function bounded(promise,label){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),2000);})]).finally(()=>clearTimeout(timer));}
function startRemote(){
 database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();let bytes=readFileSync(database.databasePath),etag='"access-mail-snapshot-1"',version=1,activeLeases=0;const events=[];
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'http://127.0.0.1:43211/snapshot',ORACLE_SNAPSHOT_KEY:'access-mail-snapshot-fixture-only-key'});
 return remote={events,get activeLeases(){return activeLeases;},fetch:async(url,options)=>{
  const action=url.searchParams.get('action');if(action==='acquire'){activeLeases++;events.push('acquire');return Response.json({lease:`access-mail-lease-${version}`});}if(action==='release'){activeLeases--;events.push('release');return Response.json({released:true});}
  if(options.method==='PUT'){events.push('persist');bytes=Buffer.from(options.body);etag=`"access-mail-snapshot-${++version}"`;return Response.json({version},{headers:{etag}});}
  events.push('read');const headers={etag,'x-atenva-snapshot-max-bytes':'30000000'};return options.headers?.['If-None-Match']===etag?new Response(null,{status:304,headers}):new Response(bytes,{headers});
 }};
}
function stopRemote(){remote=null;delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;}
after(async()=>{mailGate?.resolve();stopRemote();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));globalThis.fetch=realFetch;database.closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('real HTTP resend requires fresh platform authority and CSRF, confirms only accepted mail, and leaves the current password and sessions valid',async()=>{
 const f=fixture(),auth=session(owner),targetSession=session(f),key=randomUUID(),path=`/api/platform/users/${f.userId}/resend-access`,before={hash:get('SELECT password_hash FROM users WHERE id=?',[f.userId]).password_hash,sessions:all('SELECT * FROM sessions WHERE user_id=?',[f.userId]),invitations:all('SELECT * FROM user_invitations'),recoveries:all('SELECT * FROM password_recoveries')};
 assert.equal((await request(path,{headers:{'idempotency-key':key},body:{company_id:f.companyId}})).status,401);
 assert.equal((await resend(f,auth,key,{headers:{'x-csrf-token':'wrong-fixture-token'}})).status,403);
 assert.equal((await resend(f,auth,key,{headers:{origin:'https://foreign.invalid'}})).status,403);assert.equal(mails.length,0);
 const sent=await resend(f,auth,key);assert.equal(sent.status,200);assert.equal(sent.data.email_sent,true);assert.equal(sent.data.status,'sent');assert.equal(mails.length,1);
 const mail=mails[0];assert.deepEqual(mail.body.to,[f.email]);assert.match(mail.body.text,/senha atual/);assert.match(mail.body.text,new RegExp(f.companySlug));assert.ok(!JSON.stringify(mail.body).includes(originalPassword));assert.ok(!JSON.stringify(mail.body).includes(before.hash));assert.ok(!JSON.stringify(mail.body).includes('?invite='));assert.ok(!JSON.stringify(mail.body).includes('Senha temporária:'));assert.match(mail.options.headers['Idempotency-Key'],/^atenva-access-[a-f0-9]{64}$/);
 assert.equal(get('SELECT password_hash FROM users WHERE id=?',[f.userId]).password_hash,before.hash);assert.deepEqual(all('SELECT * FROM sessions WHERE user_id=?',[f.userId]),before.sessions);assert.deepEqual(all('SELECT * FROM user_invitations'),before.invitations);assert.deepEqual(all('SELECT * FROM password_recoveries'),before.recoveries);
 assert.equal((await resend(f,auth,key)).status,200);assert.equal(mails.length,1);
 const signedIn=await request('/api/auth/login',{body:{email:f.email,password:originalPassword,company_slug:f.companySlug}});assert.equal(signedIn.status,200);assert.equal(signedIn.data.user.id,f.userId);assert.equal(verifyPassword(originalPassword,get('SELECT password_hash FROM users WHERE id=?',[f.userId]).password_hash),true);assert.ok(targetSession.cookie);
 run('UPDATE users SET is_master=0 WHERE id=?',[owner.userId]);assert.ok([401,403].includes((await resend(f,auth,key)).status));assert.equal(mails.length,1);run('UPDATE users SET is_master=1 WHERE id=?',[owner.userId]);
 const unconfirmed=fixture(),failureKey=randomUUID();mailMode='unconfirmed';const failure=await resend(unconfirmed,auth,failureKey);assert.equal(failure.status,502);assert.equal(failure.data.email_sent,false);assert.equal(failure.data.status,'unconfirmed');const stableKey=mails.at(-1).options.headers['Idempotency-Key'];mailMode='sent';const retry=await resend(unconfirmed,auth,failureKey);assert.equal(retry.status,200);assert.equal(retry.data.email_sent,true);assert.equal(mails.at(-1).options.headers['Idempotency-Key'],stableKey);
});

test('a pending provider request holds no snapshot writer and a duplicate click sends one email while another authenticated write completes',async()=>{
 const f=fixture(),auth=session(owner),other=session(f),key=randomUUID(),store=startRemote(),before=mails.length;mailGate=Promise.withResolvers();mailEntered=Promise.withResolvers();
 const pending=resend(f,auth,key);let settled=false;pending.finally(()=>{settled=true;}).catch(()=>{});
 try{
  await bounded(mailEntered.promise,'the isolated mail provider did not start');assert.equal(store.activeLeases,0);assert.equal(settled,false);
  const duplicate=await bounded(resend(f,auth,key),'a duplicate access request blocked behind provider latency');assert.equal(duplicate.status,409);assert.equal(mails.length,before+1);assert.equal(settled,false);
  const write=await bounded(request('/api/user/preferences/theme',{method:'PUT',body:{theme:'dark'},headers:actorHeaders(other)}),'mail delivery blocked another authenticated write');assert.equal(write.status,200);assert.equal(store.activeLeases,0);assert.equal(settled,false);
  mailGate.resolve();const result=await bounded(pending,'the mail confirmation was not durably persisted');assert.equal(result.status,200);assert.equal(result.data.email_sent,true);assert.equal(mails.length,before+1);assert.equal(store.activeLeases,0);assert.ok(store.events.filter(event=>event==='persist').length>=3);assert.equal(get('SELECT password_hash FROM users WHERE id=?',[f.userId]).password_hash,f.passwordHash);
  const replay=await resend(f,auth,key);assert.equal(replay.status,200);assert.equal(mails.length,before+1);
 }finally{mailGate.resolve();await pending;mailGate=null;mailEntered=null;stopRemote();}
});
