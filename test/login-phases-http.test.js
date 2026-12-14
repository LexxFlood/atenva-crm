import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-login-http-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'test.db'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'login-http-synthetic-secret-only',ADMIN_EMAIL:'login-http-admin@fixture.test',ADMIN_PASSWORD:'LoginHttpFixture!2026',BOOTSTRAP_MASTER_EMAILS:'',TRUST_PROXY:'true',RESEND_API_KEY:'synthetic-recovery-never-sent'});
for(const key of ['ADMIN_PASSWORD_B64','ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SNAPSHOT_SYNC_KEY','SUPABASE_ANON_KEY'])delete process.env[key];
const realFetch=globalThis.fetch;let store=null;
globalThis.fetch=(input,options={})=>{
 const url=new URL(input);if(store&&url.origin==='http://127.0.0.1:43211')return store.fetch(url,options);
 throw Error('Login tests cannot contact a provider or production');
};
const {default:handler}=await import('../server.js');
const database=await import('../src/db.js');
const {run,get}=database;
const {hashPassword,authenticate}=await import('../src/auth.js');
const {preparePasswordRecovery,finishPasswordRecovery}=await import('../src/password-recovery.js');
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`,password='SyntheticHttp!2026';let serial=0,ipSerial=0,snapshotSerial=0;
const deferred=()=>Promise.withResolvers();
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function bounded(promise,label){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label)),2000);})]);}finally{clearTimeout(timer);}}
function fixture(){
 const index=++serial,companySlug=`login-http-${index}`,email=`login-http-${index}@fixture.test`;
 const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Login HTTP ${index}`,companySlug]).lastInsertRowid);
 const userId=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES(?,?,?,'agent',1,?)",[`Login HTTP ${index}`,email,hashPassword(password),companyId]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[companyId,userId]);
 return {userId,companyId,companySlug,email};
}
async function request(f,{password:secret=password,companySlug=f.companySlug,ip=`192.0.2.${++ipSerial}`,raw}={}){
 const response=await realFetch(`${base}/api/auth/login`,{method:'POST',headers:{origin:base,'content-type':'application/json','x-forwarded-for':ip},body:raw??JSON.stringify({email:f.email,password:secret,company_slug:companySlug})});
 return {status:response.status,headers:response.headers,data:await response.json()};
}
function startRemote(){
 database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();let bytes=readFileSync(database.databasePath),version=++snapshotSerial*100,lease=false;const events=[];
 Object.assign(process.env,{ORACLE_SNAPSHOT_URL:'http://127.0.0.1:43211/snapshot',ORACLE_SNAPSHOT_KEY:'synthetic-login-snapshot-key-only-long-enough'});
 const value={events,acquireGate:null,putGate:null,releaseGate:null,onAcquire:null,failPut:false,acquired:deferred(),putEntered:deferred(),released:deferred(),get activeLease(){return lease;},
  read(sql,params=[]){const path=join(directory,'snapshot-inspect.db');writeFileSync(path,bytes);const copy=new DatabaseSync(path);try{return copy.prepare(sql).get(...params);}finally{copy.close();rmSync(path,{force:true});}},
  mutate(sql,params=[]){const path=join(directory,'snapshot-change.db');writeFileSync(path,bytes);const copy=new DatabaseSync(path);try{copy.prepare(sql).run(...params);}finally{copy.close();}bytes=readFileSync(path);rmSync(path,{force:true});version++;},
  async fetch(url,options){
   const action=url.searchParams.get('action');
   if(action==='acquire'){events.push('acquire');value.acquired.resolve();if(value.acquireGate)await value.acquireGate.promise;if(value.onAcquire){const callback=value.onAcquire;value.onAcquire=null;callback();}assert.equal(lease,false);lease=true;return Response.json({lease:`synthetic-login-lease-${version}`});}
   if(action==='release'){events.push('release');if(value.releaseGate)await value.releaseGate.promise;lease=false;value.released.resolve();return Response.json({released:true});}
   if(options.method==='PUT'){events.push('put-start');value.putEntered.resolve();if(value.putGate)await value.putGate.promise;if(value.failPut)return Response.json({error:'synthetic unconfirmed write'},{status:403});bytes=Buffer.from(options.body);version++;events.push('put-confirmed');return Response.json({version},{headers:{etag:`"login-${version}"`}});}
   events.push('read');const etag=`"login-${version}"`,headers={etag,'x-atenva-snapshot-max-bytes':'30000000'};
   return options.headers?.['If-None-Match']===etag?new Response(null,{status:304,headers}):new Response(bytes,{headers});
  }
 };store=value;return value;
}
function stopRemote(){store=null;delete process.env.ORACLE_SNAPSHOT_URL;delete process.env.ORACLE_SNAPSHOT_KEY;}
after(async()=>{store?.acquireGate?.resolve();store?.putGate?.resolve();store?.releaseGate?.resolve();stopRemote();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));globalThis.fetch=realFetch;database.closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('real HTTP login confirms the stored session before cookie and responds without waiting for lease cleanup',async()=>{
 const f=fixture(),remote=startRemote();remote.putGate=deferred();remote.releaseGate=deferred();let settled=false;
 const pending=request(f);pending.then(()=>{settled=true;});
 try{
  await bounded(remote.putEntered.promise,'login never reached durable storage');await tick();assert.equal(settled,false);assert.equal(remote.read('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[f.userId]).n,0);
  remote.putGate.resolve();const result=await bounded(pending,'durable login waited for cleanup');assert.equal(result.status,200);assert.equal(result.data.user.id,f.userId);assert.ok(result.headers.get('set-cookie'));assert.equal(remote.activeLease,true);assert.equal(remote.read('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[f.userId]).n,1);
  assert.equal(authenticate({headers:{cookie:result.headers.get('set-cookie').split(';')[0]}}).user.id,f.userId);assert.ok(remote.events.indexOf('put-confirmed')<remote.events.indexOf('release'));
 }finally{remote.putGate.resolve();remote.releaseGate.resolve();await pending;await remote.released.promise;await tick();stopRemote();}
});

test('locked, foreign-tenant and valid temporary credentials use fresh reads while another login awaits its reservation',async()=>{
 const normal=fixture(),locked=fixture(),foreign=fixture(),recovery=fixture();run('UPDATE users SET locked_until=? WHERE id=?',[new Date(Date.now()+60_000).toISOString(),locked.userId]);
 const mail=preparePasswordRecovery({email:recovery.email,companySlug:recovery.companySlug});assert.ok(mail);assert.equal(finishPasswordRecovery(mail,{sent:true,id:'synthetic-confirmed-mail'}),true);
 const remote=startRemote();remote.acquireGate=deferred();const pending=request(normal);
 try{
  await bounded(remote.acquired.promise,'normal login never requested reservation');
  const one=await bounded(request(locked),'locked login waited for another writer');assert.equal(one.status,423);assert.equal(one.headers.get('set-cookie'),null);
  const two=await bounded(request(foreign,{companySlug:normal.companySlug}),'tenant denial waited for another writer');assert.equal(two.status,403);assert.equal(two.headers.get('set-cookie'),null);
  const three=await bounded(request(recovery,{password:mail.temporaryPassword}),'temporary credential waited for another writer');assert.equal(three.status,200);assert.deepEqual(three.data,{passwordResetRequired:true});assert.equal(three.headers.get('set-cookie'),null);
  assert.equal(remote.events.filter(event=>event==='acquire').length,1);assert.equal(remote.events.filter(event=>event==='put-start').length,0);assert.equal(remote.read('SELECT COUNT(*) n FROM sessions').n,1,'only the previous test session exists');
 }finally{remote.acquireGate.resolve();await pending;await remote.released.promise;await tick();stopRemote();}
});

test('bad-password counters, audit records and lockout are confirmed in the remote snapshot before failure responses',async()=>{
 const f=fixture(),remote=startRemote();
 try{
  for(let index=1;index<=5;index++){
   const result=await request(f,{password:'IncorrectHttp!2026'});assert.equal(result.status,index===5?423:401);assert.equal(result.headers.get('set-cookie'),null);
   assert.equal(remote.read('SELECT failed_login_count FROM users WHERE id=?',[f.userId]).failed_login_count,index);assert.equal(remote.read("SELECT COUNT(*) n FROM security_events WHERE user_id=? AND event_type='login_failed'",[f.userId]).n,index);
   await remote.released.promise;await tick();
  }
  assert.equal(remote.read('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[f.userId]).n,0);assert.equal(remote.events.filter(event=>event==='put-confirmed').length,5);
 }finally{await tick();stopRemote();}
});

test('fresh writer state rejects password resets, revoked memberships and deactivated accounts during acquisition',async()=>{
 for(const change of ['password','membership','inactive']){
  const f=fixture(),remote=startRemote();remote.onAcquire=()=>{
   if(change==='password')remote.mutate('UPDATE users SET password_hash=? WHERE id=?',[hashPassword('ChangedHttp!2026'),f.userId]);
   if(change==='membership')remote.mutate('UPDATE user_company_memberships SET is_active=0 WHERE user_id=?',[f.userId]);
   if(change==='inactive')remote.mutate('UPDATE users SET is_active=0 WHERE id=?',[f.userId]);
  };
  try{const result=await request(f);assert.equal(result.status,change==='membership'?403:401,change);assert.equal(result.headers.get('set-cookie'),null);assert.equal(remote.read('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[f.userId]).n,0);await remote.released.promise;await tick();}
  finally{stopRemote();}
 }
});

test('a refused snapshot commit never sends a session cookie or records a durable successful login',async()=>{
 const f=fixture(),remote=startRemote(),oldError=console.error;remote.failPut=true;console.error=()=>{};
 try{const result=await request(f);assert.equal(result.status,503);assert.equal(result.headers.get('set-cookie'),null);assert.equal(remote.read('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[f.userId]).n,0);assert.equal(remote.read("SELECT COUNT(*) n FROM security_events WHERE user_id=? AND event_type='login_success'",[f.userId]).n,0);await remote.released.promise;await tick();}
 finally{console.error=oldError;stopRemote();}
});

test('malformed requests and IP limits are rejected before any snapshot read or reservation',async()=>{
 const f=fixture();assert.equal((await request(f,{raw:'{broken'})).status,400);assert.equal((await request(f,{raw:'null'})).status,400);
 const remote=startRemote();
 try{
  const ip='198.51.100.201';for(let index=0;index<8;index++)assert.equal((await request(f,{ip,raw:'null'})).status,400);
  const blocked=await request(f,{ip});assert.equal(blocked.status,429);assert.equal(blocked.headers.get('retry-after'),'900');assert.deepEqual(remote.events,[]);
 }finally{stopRemote();}
});
