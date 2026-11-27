import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-login-phases-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'test.db'),NODE_ENV:'test',SESSION_SECRET:'login-phases-synthetic-secret-only',ADMIN_EMAIL:'login-phases-admin@fixture.test',ADMIN_PASSWORD:'LoginFixture!2026',BOOTSTRAP_MASTER_EMAILS:''});
for(const key of ['ADMIN_PASSWORD_B64','ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SNAPSHOT_SYNC_KEY','SUPABASE_ANON_KEY'])delete process.env[key];
const database=await import('../src/db.js');
const {run,get}=database;
const {prepareLogin,finishLogin,login,hashPassword,authenticate}=await import('../src/auth.js');
const {privateCompanySlug}=await import('../src/private-company.js');
const password='SyntheticLogin!2026';
let serial=0;
function fixture({active=1,membership=1,master=0,companyStatus='active',slug}={}){
 const index=++serial,companySlug=slug||`login-phases-${index}`;
 const companyId=Number(run('INSERT INTO company_profiles(name,slug,status) VALUES(?,?,?)',[`Login fixture ${index}`,companySlug,companyStatus]).lastInsertRowid);
 const email=`login-phases-${index}@fixture.test`,passwordHash=hashPassword(password);
 const userId=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,'agent',?,?,?)",[`Login fixture ${index}`,email,passwordHash,active,master,companyId]).lastInsertRowid);
 if(membership!==null)run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',?)",[companyId,userId,membership]);
 return {userId,companyId,companySlug,email,passwordHash};
}
const input=(f,changes={})=>({email:f.email,password,companySlug:f.companySlug,ip:'192.0.2.11',userAgent:'Synthetic login test',...changes});
const sessions=f=>get('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[f.userId]).n;
const changes=()=>get('SELECT total_changes() n').n;
after(()=>{database.closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('password preparation is read-only, opaque, and single-use; ordinary login preserves the session contract',()=>{
 const f=fixture(),before=changes(),prepared=prepareLogin(input(f));
 assert.equal(changes(),before);assert.equal(prepared.writeRequired,true);assert.equal(sessions(f),0);
 const serialized=JSON.stringify(prepared);for(const secret of [f.email,password,f.passwordHash])assert.ok(!serialized.includes(secret));
 assert.throws(()=>finishLogin({...prepared}),/inválida/);
 const result=finishLogin(prepared);assert.equal(result.user.id,f.userId);assert.equal(result.user.companyId,f.companyId);assert.ok(result.csrfToken);assert.ok(result.cookie);assert.equal(sessions(f),1);
 assert.equal(authenticate({headers:{cookie:result.cookie.split(';')[0]}}).user.id,f.userId);
 assert.throws(()=>finishLogin(prepared),/inválida/);
 const second=login(input(f));assert.equal(second.user.id,f.userId);assert.equal(sessions(f),2,'new login preserves other live sessions');
});

test('two password failures prepared together use current counters and atomically record lockout',()=>{
 const f=fixture();run('UPDATE users SET failed_login_count=3 WHERE id=?',[f.userId]);
 const one=prepareLogin(input(f,{password:'WrongFixture!2026'})),two=prepareLogin(input(f,{password:'WrongFixture!2026'}));
 assert.equal(finishLogin(one),null);assert.deepEqual(finishLogin(two),{locked:true});
 const state=get('SELECT failed_login_count,locked_until FROM users WHERE id=?',[f.userId]);assert.equal(state.failed_login_count,5);assert.ok(new Date(state.locked_until)>new Date());assert.equal(sessions(f),0);
 assert.equal(get("SELECT COUNT(*) n FROM security_events WHERE user_id=? AND event_type='login_failed'",[f.userId]).n,2);
 const before=changes(),locked=prepareLogin(input(f));assert.equal(locked.writeRequired,false);assert.deepEqual(locked.result,{locked:true});assert.equal(changes(),before);
});

test('password or identity changes while waiting invalidate the derivation and never update another identity',()=>{
 for(const change of ['password','email']){
  const f=fixture(),prepared=prepareLogin(input(f));
  if(change==='password')run('UPDATE users SET password_hash=? WHERE id=?',[hashPassword('ChangedFixture!2026'),f.userId]);
  else run('UPDATE users SET email=? WHERE id=?',[`changed-${f.email}`,f.userId]);
  const before=changes();assert.deepEqual(finishLogin(prepared),{loginStateChanged:true});assert.equal(changes(),before);assert.equal(sessions(f),0);assert.equal(get('SELECT failed_login_count FROM users WHERE id=?',[f.userId]).failed_login_count,0);
 }
});

test('finalization revalidates active access, current locks, memberships and company status without changing selection on denial',()=>{
 for(const change of ['user','membership','company','deleted','lock']){
  const f=fixture(),prepared=prepareLogin(input(f));
  if(change==='user')run('UPDATE users SET is_active=0 WHERE id=?',[f.userId]);
  if(change==='membership')run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=? AND company_id=?',[f.userId,f.companyId]);
  if(change==='company')run("UPDATE company_profiles SET status='suspended' WHERE id=?",[f.companyId]);
  if(change==='deleted')run("UPDATE company_profiles SET deleted_at='2026-01-01' WHERE id=?",[f.companyId]);
  if(change==='lock')run('UPDATE users SET locked_until=? WHERE id=?',[new Date(Date.now()+60_000).toISOString(),f.userId]);
  const result=finishLogin(prepared);assert.equal(sessions(f),0,change);assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[f.userId]).active_company_id,f.companyId);
  assert.deepEqual(result,change==='user'?null:change==='lock'?{locked:true}:{tenantDenied:true});
 }
});

test('read-only denials keep private and tenant rules and master access without membership',()=>{
 const f=fixture(),other=fixture(),before=changes();
 const denied=prepareLogin(input(f,{companySlug:other.companySlug}));assert.equal(denied.writeRequired,false);assert.deepEqual(denied.result,{tenantDenied:true});assert.equal(changes(),before);
 const privateAccount=fixture({master:1,membership:null,slug:privateCompanySlug});const forbidden=prepareLogin(input(privateAccount));assert.equal(forbidden.writeRequired,false);assert.deepEqual(forbidden.result,{tenantDenied:true});
 const master=fixture({master:1,membership:null});assert.equal(finishLogin(prepareLogin(input(master))).user.id,master.userId);
 const noCompany=fixture({membership:0});const missing=prepareLogin(input(noCompany,{companySlug:''}));assert.equal(missing.writeRequired,false);assert.equal(missing.result,null);assert.equal(sessions(noCompany),0);
});

test('session creation rolls back every write when a later security record fails',()=>{
 const f=fixture(),prepared=prepareLogin(input(f));run(`CREATE TEMP TRIGGER fail_login_success BEFORE INSERT ON security_events WHEN NEW.event_type='login_success' BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END`);
 try{assert.throws(()=>finishLogin(prepared),/synthetic audit failure/);assert.equal(sessions(f),0);assert.equal(get('SELECT last_login_at FROM users WHERE id=?',[f.userId]).last_login_at,null);}
 finally{run('DROP TRIGGER fail_login_success');}
});
