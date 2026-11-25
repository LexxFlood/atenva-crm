import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-recovery-http-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'test.db'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'password-recovery-http-fixture-only',ADMIN_EMAIL:'recovery-admin@fixture.test',ADMIN_PASSWORD:'RecoveryAdmin!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'recovery-admin@fixture.test',BOOTSTRAP_MASTER_EMAILS:'',TRUST_PROXY:'true',PUBLIC_URL:'https://recovery.atenva-fixture.test',RESEND_API_KEY:'re_password_recovery_fixture_only',EMAIL_FROM:'Atenva Test <recovery@fixture.test>'});
for(const key of ['ADMIN_PASSWORD_B64','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SNAPSHOT_SYNC_KEY','SUPABASE_ANON_KEY'])delete process.env[key];
const realFetch=globalThis.fetch,mails=[];
let mailMode='success',mailGate=null,mailEntered=null,remote=null;
globalThis.fetch=async(input,options={})=>{
 const url=new URL(input);
 if(url.origin==='https://api.resend.com'&&url.pathname==='/emails'){
  const mail={body:JSON.parse(options.body),options};mails.push(mail);mailEntered?.resolve(mail);
  if(remote)assert.equal(remote.activeLeases,0,'mail delivery must run after releasing the database lease');
  if(mailGate)await mailGate.promise;
  if(mailMode==='failure')return Response.json({message:'PRIVATE_PROVIDER_ERROR_DO_NOT_RETURN'},{status:503});
  return Response.json({id:`fixture-recovery-mail-${mails.length}`});
 }
 if(remote&&url.origin==='http://127.0.0.1:43210')return remote.fetch(url,options);
 throw new Error('Password recovery tests must not contact a real provider');
};
const {default:handler}=await import('../server.js');
const database=await import('../src/db.js');
const {run,get,all}=database;
const {hashPassword,verifyPassword,login,authenticate}=await import('../src/auth.js');
const {privateCompanySlug}=await import('../src/private-company.js');
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
let serial=0,ipSerial=0;
const originalPassword='OriginalAccess!2026',newPassword='ChangedAccess!2026';
const generic={accepted:true,message:'Se houver um acesso ativo para este e-mail, você receberá uma senha temporária.'};

function fixture({active=1,membership=1,companyStatus='active',expired=false,deleted=false,master=false,passwordless=false,slug=null}={}){
 const index=++serial,companySlug=slug||`recovery-company-${index}`,companyId=Number(run('INSERT INTO company_profiles(name,slug,status,trial_ends_at,deleted_at) VALUES(?,?,?,?,?)',[`Recovery company ${index}`,companySlug,companyStatus,expired?'2001-01-01T00:00:00Z':null,deleted?'2001-01-01T00:00:00Z':null]).lastInsertRowid),email=`recovery-person-${index}@fixture.test`,passwordHash=passwordless?null:hashPassword(originalPassword);
 const userId=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,? ,?,?,?)",[`Recovery person ${index}`,email,passwordHash,master?'admin':'agent',active,master?1:0,companyId]).lastInsertRowid);
 if(membership!==null)run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',?)",[companyId,userId,membership]);
 return {companyId,companySlug,userId,email,passwordHash};
}
async function request(path,{method='POST',body={},headers={},ip=`192.0.2.${++ipSerial}`}={}){
 const response=await realFetch(base+path,{method,headers:{origin:base,'content-type':'application/json','x-forwarded-for':ip,...headers},...(method==='GET'?{}:{body:JSON.stringify(body)})});
 return {status:response.status,headers:response.headers,data:await response.json()};
}
const forgot=(f,options={})=>request('/api/auth/forgot-password',{body:{email:f.email,company_slug:f.companySlug},...options});
const reset=(f,password,temporary,options={})=>request('/api/auth/reset-password',{body:{email:f.email,company_slug:f.companySlug,password,temporary_password:temporary},...options});
const sessionCount=f=>get('SELECT COUNT(*) AS n FROM sessions WHERE user_id=?',[f.userId]).n;
function temporaryFrom(mail){const match=mail.body.text.match(/Senha temporária:\s*(ATV-[A-Za-z0-9_-]{32})/);assert.ok(match,'the actual mail must contain a valid generated temporary password');return match[1];}
async function issue(f){const before=mails.length,result=await forgot(f);assert.equal(result.status,200);assert.deepEqual(result.data,generic);assert.equal(result.headers.get('set-cookie'),null);assert.equal(mails.length,before+1);const mail=mails.at(-1);assert.deepEqual(mail.body.to,[f.email]);return {result,mail,temporary:temporaryFrom(mail)};}
async function bounded(promise,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),2000);})]);}finally{clearTimeout(timer);}}
function startRemote(){
 database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();let bytes=readFileSync(database.databasePath),etag='"recovery-snapshot-1"',version=1,activeLeases=0;const events=[];
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'http://127.0.0.1:43210/snapshot',ORACLE_SNAPSHOT_KEY:'password-recovery-snapshot-fixture-only-key'});
 const value={events,get activeLeases(){return activeLeases;},fetch:async(url,options)=>{
  const action=url.searchParams.get('action');
  if(action==='acquire'){activeLeases++;events.push('acquire');return Response.json({lease:`recovery-lease-${version}`});}
  if(action==='release'){activeLeases--;events.push('release');return Response.json({released:true});}
  if(options.method==='PUT'){events.push('persist');bytes=Buffer.from(options.body);etag=`"recovery-snapshot-${++version}"`;return Response.json({version},{headers:{etag}});}
  events.push('read');const headers={etag,'x-atenva-snapshot-max-bytes':'30000000'};
  return options.headers?.['If-None-Match']===etag?new Response(null,{status:304,headers}):new Response(bytes,{headers});
 }};remote=value;return value;
}
function stopRemote(){remote=null;delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;}
after(async()=>{mailGate?.resolve();stopRemote();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));globalThis.fetch=realFetch;database.closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('unconfigured recovery reports one global readiness failure without identifying an account',async()=>{
 const f=fixture(),before=mails.length;delete process.env.RESEND_API_KEY;
 try{
  const active=await forgot(f),unknown=await request('/api/auth/forgot-password',{body:{email:'missing-account@fixture.test'}});assert.equal(active.status,503);assert.equal(unknown.status,503);assert.deepEqual(active.data,unknown.data);assert.equal(active.headers.get('set-cookie'),null);assert.equal(mails.length,before);assert.equal(get('SELECT COUNT(*) AS n FROM password_recoveries WHERE user_id=?',[f.userId]).n,0);assert.equal(get('SELECT password_hash FROM users WHERE id=?',[f.userId]).password_hash,f.passwordHash);
 }finally{process.env.RESEND_API_KEY='re_password_recovery_fixture_only';}
});

test('only existing active access can request recovery and all ineligible addresses receive the same unauthenticated response',async()=>{
 const inactive=[fixture({active:0}),fixture({membership:0}),fixture({membership:null}),fixture({companyStatus:'suspended'}),fixture({companyStatus:'trial',expired:true}),fixture({deleted:true}),fixture({passwordless:true}),fixture({slug:privateCompanySlug})],before=mails.length;
 for(const f of [...inactive,{email:'unknown-access@fixture.test',companySlug:''}]){const result=await forgot(f);assert.equal(result.status,200);assert.deepEqual(result.data,generic);assert.equal(result.headers.get('set-cookie'),null);}
 assert.equal(mails.length,before);assert.equal(get('SELECT COUNT(*) AS n FROM password_recoveries').n,0);
 for(const f of inactive)assert.equal(get('SELECT password_hash FROM users WHERE id=?',[f.userId]).password_hash,f.passwordHash);
 const normal=fixture(),master=fixture({master:true,membership:null});await issue(normal);await issue(master);assert.equal(mails.length,before+2);
});

test('temporary login checks issue no session, and completing recovery revokes every old session without changing access or role',async()=>{
 const f=fixture(),one=login({email:f.email,password:originalPassword,companySlug:f.companySlug}),two=login({email:f.email,password:originalPassword,companySlug:f.companySlug});assert.equal(sessionCount(f),2);
 const {temporary,mail}=await issue(f);assert.ok(mail.options.signal);assert.match(mail.options.headers['Idempotency-Key'],/^atenva-password-recovery-/);assert.ok(mail.body.text.includes(`https://recovery.atenva-fixture.test/${f.companySlug}`));assert.equal(sessionCount(f),2);
 const checking=await request('/api/auth/login',{body:{email:f.email,password:temporary,company_slug:f.companySlug}});assert.equal(checking.status,200);assert.deepEqual(checking.data,{passwordResetRequired:true});assert.equal(checking.headers.get('set-cookie'),null);assert.equal(sessionCount(f),2);assert.equal(get('SELECT password_hash FROM users WHERE id=?',[f.userId]).password_hash,f.passwordHash);
 assert.equal(authenticate({headers:{cookie:one.cookie.split(';')[0]}}).user.id,f.userId);
 const completed=await reset(f,newPassword,temporary);assert.equal(completed.status,200);assert.deepEqual(completed.data,{completed:true});assert.match(completed.headers.get('set-cookie'),/Max-Age=0/);assert.equal(sessionCount(f),0);assert.equal(authenticate({headers:{cookie:two.cookie.split(';')[0]}}),null);
 const user=get('SELECT password_hash,is_active,is_master,role,failed_login_count,locked_until FROM users WHERE id=?',[f.userId]);assert.equal(verifyPassword(newPassword,user.password_hash),true);assert.equal(user.is_active,1);assert.equal(user.is_master,0);assert.equal(user.role,'agent');assert.equal(user.failed_login_count,0);assert.equal(user.locked_until,null);assert.equal(get('SELECT is_active FROM user_company_memberships WHERE user_id=? AND company_id=?',[f.userId,f.companyId]).is_active,1);
 const replay=await reset(f,'AnotherAccess!2026',temporary);assert.equal(replay.status,400);assert.equal(verifyPassword(newPassword,get('SELECT password_hash FROM users WHERE id=?',[f.userId]).password_hash),true);assert.equal((await request('/api/auth/login',{body:{email:f.email,password:originalPassword,company_slug:f.companySlug}})).status,401);
 const fresh=await request('/api/auth/login',{body:{email:f.email,password:newPassword,company_slug:f.companySlug}});assert.equal(fresh.status,200);assert.ok(fresh.headers.get('set-cookie'));assert.equal(fresh.data.user.id,f.userId);assert.equal(sessionCount(f),1);
});

test('cross-origin and oversized recovery requests are rejected and both public routes enforce their IP limits',async()=>{
 const f=fixture(),before=mails.length;
 assert.equal((await forgot(f,{headers:{origin:'https://foreign-origin.invalid'}})).status,403);assert.equal((await reset(f,newPassword,'ATV-'+'a'.repeat(32),{headers:{origin:'https://foreign-origin.invalid'}})).status,403);assert.equal(mails.length,before);
 for(let index=0;index<5;index++)assert.equal((await request('/api/auth/forgot-password',{body:{email:'rate-unknown@fixture.test'},ip:'198.51.100.200'})).status,200);
 const blocked=await request('/api/auth/forgot-password',{body:{email:'rate-unknown@fixture.test'},ip:'198.51.100.200'});assert.equal(blocked.status,429);assert.equal(blocked.headers.get('retry-after'),'900');
 for(let index=0;index<8;index++)assert.equal((await request('/api/auth/reset-password',{body:{email:'rate-unknown@fixture.test',password:newPassword,temporary_password:'ATV-'+'b'.repeat(32)},ip:'198.51.100.201'})).status,400);
 assert.equal((await request('/api/auth/reset-password',{body:{email:'rate-unknown@fixture.test',password:newPassword,temporary_password:'ATV-'+'b'.repeat(32)},ip:'198.51.100.201'})).status,429);assert.equal(mails.length,before);
 // The shared body reader may close the socket immediately to stop an
 // oversized stream. Both that denial and an HTTP 413 must precede any write.
 const oversized=await request('/api/auth/forgot-password',{body:{email:f.email,padding:'x'.repeat(5000)}}).then(response=>({response}),error=>({error}));
 if(oversized.error)assert.equal(oversized.error.cause?.code,'UND_ERR_SOCKET');else assert.equal(oversized.response.status,413);
 assert.equal(mails.length,before);assert.equal(get('SELECT COUNT(*) AS n FROM password_recoveries WHERE user_id=?',[f.userId]).n,0);
});

test('provider failures retain the generic response and never make an unconfirmed temporary password usable',async()=>{
 const f=fixture(),session=login({email:f.email,password:originalPassword,companySlug:f.companySlug});mailMode='failure';const logged=[],originalError=console.error;console.error=(...args)=>logged.push(args.join(' '));
 try{
  const {temporary,result}=await issue(f),unknown=await request('/api/auth/forgot-password',{body:{email:'provider-unknown@fixture.test'}});assert.deepEqual(result.data,unknown.data);assert.equal(unknown.status,200);assert.equal(sessionCount(f),1);assert.equal(authenticate({headers:{cookie:session.cookie.split(';')[0]}}).user.id,f.userId);
  assert.notEqual((await request('/api/auth/login',{body:{email:f.email,password:temporary,company_slug:f.companySlug}})).status,200);assert.equal((await reset(f,newPassword,temporary)).status,400);assert.equal(get('SELECT status FROM password_recoveries WHERE user_id=?',[f.userId]).status,'failed');assert.equal(get('SELECT password_hash FROM users WHERE id=?',[f.userId]).password_hash,f.passwordHash);assert.ok(!logged.join(' ').includes('PRIVATE_PROVIDER_ERROR_DO_NOT_RETURN'));assert.ok(!logged.join(' ').includes(temporary));assert.ok(!logged.join(' ').includes(f.email));
 }finally{console.error=originalError;mailMode='success';}
});

test('a sent temporary password cannot restore an access disabled or changed after the email was issued',async()=>{
 for(const change of ['user','membership','company','email']){
  const f=fixture(),{temporary}=await issue(f);
  if(change==='user')run('UPDATE users SET is_active=0 WHERE id=?',[f.userId]);if(change==='membership')run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=? AND company_id=?',[f.userId,f.companyId]);if(change==='company')run("UPDATE company_profiles SET status='suspended' WHERE id=?",[f.companyId]);if(change==='email')run('UPDATE users SET email=? WHERE id=?',[`changed-${f.email}`,f.userId]);
  assert.equal((await reset(f,newPassword,temporary)).status,400,change);assert.equal(get('SELECT password_hash FROM users WHERE id=?',[f.userId]).password_hash,f.passwordHash);assert.equal(sessionCount(f),0);
 }
});

test('mail network latency holds no database lease and cannot block another authenticated read or write',async()=>{
 const f=fixture(),session=login({email:f.email,password:originalPassword,companySlug:f.companySlug}),store=startRemote();mailGate=Promise.withResolvers();mailEntered=Promise.withResolvers();
 const pending=forgot(f);let settled=false;pending.finally(()=>{settled=true;}).catch(()=>{});
 try{
  const mail=await bounded(mailEntered.promise,'the isolated mail provider was not called');assert.equal(store.activeLeases,0);assert.equal(settled,false);
  const recovery=get('SELECT status,temporary_hash FROM password_recoveries WHERE user_id=?',[f.userId]);assert.equal(recovery.status,'pending');assert.ok(!recovery.temporary_hash.includes(temporaryFrom(mail)));assert.equal(sessionCount(f),1);
  const read=await bounded(request('/api/user/preferences/theme',{method:'GET',headers:{cookie:session.cookie.split(';')[0]}}),'mail delivery blocked an authenticated read');assert.equal(read.status,200);
  const write=await bounded(request('/api/user/preferences/theme',{method:'PUT',body:{theme:'dark'},headers:{cookie:session.cookie.split(';')[0],'x-csrf-token':session.csrfToken}}),'mail delivery blocked a different write');assert.equal(write.status,200);assert.equal(store.activeLeases,0);assert.equal(settled,false);
  mailGate.resolve();const sent=await bounded(pending,'mail result was not durably finished');assert.equal(sent.status,200);assert.deepEqual(sent.data,generic);assert.equal(get('SELECT status FROM password_recoveries WHERE user_id=?',[f.userId]).status,'sent');assert.ok(store.events.filter(event=>event==='persist').length>=3);assert.equal(store.activeLeases,0);assert.equal(sessionCount(f),1);
 }finally{mailGate.resolve();await pending;mailGate=null;mailEntered=null;stopRemote();}
});
