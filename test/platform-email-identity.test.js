import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

const directory=mkdtempSync(join(tmpdir(),'platform-email-identity-'));
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_|AI_|RESEND_|ADMIN_|BOOTSTRAP_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER'||key==='VERCEL_OIDC_TOKEN')delete process.env[key];
const ownerAlias='original-owner@email-identity.fixture.test',bootstrapAlias='original-bootstrap@email-identity.fixture.test',password='SyntheticIdentity!2026';
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.db'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-email-identity-session',ADMIN_EMAIL:ownerAlias,ADMIN_PASSWORD:password,PLATFORM_PRIMARY_ADMIN_EMAIL:ownerAlias,BOOTSTRAP_MASTER_EMAILS:bootstrapAlias,WHATSAPP_SIMULATE:'true',ATENVA_SNAPSHOT_PROVIDER:'',ORACLE_SNAPSHOT_URL:'',ORACLE_SNAPSHOT_KEY:'',SUPABASE_SNAPSHOT_URL:'',SUPABASE_DELTA_URL:'',SUPABASE_ANON_KEY:'',SNAPSHOT_SYNC_KEY:''});
const nativeFetch=globalThis.fetch;let unexpectedCalls=0;
const noNetwork=async()=>{unexpectedCalls++;throw Error('External providers are forbidden in identity fixtures');};globalThis.fetch=noNetwork;
const database=await import('../src/db.js');const {run,get,all}=database;
const {seed}=await import('../src/seed.js');seed();
const {hashPassword,verifyPassword,login,authenticate,ensureAdminCredentials,promoteConfiguredMasters}=await import('../src/auth.js');
const {platformUsers,updatePlatformUser,deletePlatformUser}=await import('../src/platform-administration.js');
const {isPlatformOwnerUser,isProtectedPlatformOwner,primaryAdminEmail}=await import('../src/access-levels.js');
const {privateOwnerEmail,privateCompanyAllowed,isPrivateOwner}=await import('../src/private-company.js');
ensureAdminCredentials();
const owner=get('SELECT id FROM users WHERE lower(email)=?',[ownerAlias]).id;
const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Email identity tenant','email-identity-tenant','active')").lastInsertRowid),privateCompany=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Private identity tenant','padock-camiseteria','active')").lastInsertRowid);
function addUser(email,{master=false,companyId=null,role=master?'admin':'agent'}={}){
 const id=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,?,1,?,?)',[email.split('@')[0],email,hashPassword(password),role,Number(master),companyId]).lastInsertRowid);
 if(companyId)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[companyId,id,role==='admin'?'owner':role]);
 return id;
}
const staff=addUser(bootstrapAlias,{companyId:company}),otherStaff=addUser('other-staff@email-identity.fixture.test',{master:true}),privateStaff=addUser(privateOwnerEmail,{master:true,companyId:privateCompany}),tenantAdmin=addUser('tenant-admin@email-identity.fixture.test',{companyId:company,role:'admin'});
promoteConfiguredMasters();
const row=id=>get('SELECT * FROM users WHERE id=?',[id]);
function context(id=owner){const user=row(id);return {csrfToken:'synthetic-context-csrf',user:{id,email:user.email,role:user.role,companyId:null,isMaster:Boolean(user.is_master),isPlatformAdmin:Boolean(user.is_master)}};}
const request=session=>({headers:{cookie:session.cookie.split(';')[0]}});
const signIn=(id,secret=password,extra={})=>login({email:row(id).email,password:secret,ip:'synthetic-email-identity',...extra});
const membership=id=>all('SELECT * FROM user_company_memberships WHERE user_id=? ORDER BY company_id',[id]);
const authorityIds=()=>all('SELECT * FROM users').filter(isPlatformOwnerUser).map(user=>user.id);
const snapshot=()=>({users:all('SELECT * FROM users ORDER BY id'),memberships:all('SELECT * FROM user_company_memberships ORDER BY company_id,user_id'),sessions:all('SELECT * FROM sessions ORDER BY id'),settings:all('SELECT * FROM settings ORDER BY key'),events:all('SELECT * FROM security_events ORDER BY id')});
after(()=>{globalThis.fetch=nativeFetch;assert.equal(unexpectedCalls,0);database.closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('the owner and all platform staff expose email editing while an empty password preserves identity sessions and credentials',()=>{
 const session=signIn(owner),before=row(owner),result=updatePlatformUser(context(),owner,{name:'Owner identity display name',email:` ${ownerAlias.toUpperCase()} `,password:''});
 assert.equal(result.can_edit_email,true);assert.notEqual(result.reauthenticate_required,true);assert.equal(row(owner).email,ownerAlias);assert.equal(row(owner).password_hash,before.password_hash);assert.ok(authenticate(request(session)));
 const listing=platformUsers(context());for(const id of [owner,staff,otherStaff,privateStaff])assert.equal(listing.find(user=>user.id===id).can_edit_email,true,id);
 assert.equal(result.password_hash,undefined);assert.doesNotMatch(JSON.stringify(result),/scrypt\$|SyntheticIdentity!2026/);
});

test('owner self email changes normalize the address, preserve its stable authority and require fresh authentication',()=>{
 const first=signIn(owner),second=signIn(owner),before=row(owner),result=updatePlatformUser(context(),owner,{email:' Renamed-Owner@Email-Identity.Fixture.Test ',password:''});
 assert.equal(result.email,'renamed-owner@email-identity.fixture.test');assert.equal(result.reauthenticate_required,true);assert.equal(result.can_edit_email,true);assert.equal(row(owner).password_hash,before.password_hash);
 assert.equal(authenticate(request(first)),null);assert.equal(authenticate(request(second)),null);assert.equal(get('SELECT COUNT(*) n FROM sessions WHERE user_id=?',[owner]).n,0);
 assert.equal(primaryAdminEmail(),result.email);assert.equal(isProtectedPlatformOwner(row(owner)),true);assert.equal(isPlatformOwnerUser(row(owner)),true);assert.deepEqual(authorityIds(),[owner]);
 assert.equal(signIn(owner).user.isPlatformOwner,true);assert.equal(login({email:ownerAlias,password}),null);
 for(const input of [{role:'master'},{role:'agent'},{is_active:false},{team_company_id:null}])assert.throws(()=>updatePlatformUser(context(),owner,input),error=>error.statusCode===403);
 assert.throws(()=>deletePlatformUser(context(),owner),error=>error.statusCode===403);
});

test('renaming another staff member revokes only target sessions and preserves password, memberships and platform role',()=>{
 const ownerSession=signIn(owner),targetSession=signIn(staff),before=row(staff),memberships=membership(staff),result=updatePlatformUser(context(),staff,{name:'Renamed bootstrap colleague',email:' Renamed-Bootstrap@Email-Identity.Fixture.Test ',password:''});
 assert.equal(result.email,'renamed-bootstrap@email-identity.fixture.test');assert.notEqual(result.reauthenticate_required,true);assert.equal(row(staff).password_hash,before.password_hash);assert.equal(row(staff).is_master,1);assert.deepEqual(membership(staff),memberships);
 assert.equal(authenticate(request(targetSession)),null);assert.ok(authenticate(request(ownerSession)));assert.equal(signIn(staff).user.isPlatformOwner,false);assert.equal(signIn(staff).user.isPlatformAdmin,true);
 const otherSession=signIn(otherStaff),otherHash=row(otherStaff).password_hash;updatePlatformUser(context(),otherStaff,{email:row(otherStaff).email,password:''});assert.equal(row(otherStaff).password_hash,otherHash);assert.ok(authenticate(request(otherSession)));
});

test('private-owner staff email edits preserve private access by identity without granting the platform owner private access',()=>{
 const before=row(privateStaff),memberships=membership(privateStaff),privateProfile=get('SELECT * FROM company_profiles WHERE id=?',[privateCompany]),oldSession=signIn(privateStaff,password,{companySlug:'padock-camiseteria'});
 assert.equal(isPrivateOwner(before),true);assert.equal(privateCompanyAllowed(privateCompany,row(owner)),false);
 const result=updatePlatformUser(context(),privateStaff,{email:'renamed-private-owner@email-identity.fixture.test',password:''});
 assert.equal(result.can_edit_email,true);assert.equal(result.company_id,null);assert.deepEqual(result.memberships,[]);assert.equal(row(privateStaff).password_hash,before.password_hash);assert.deepEqual(membership(privateStaff),memberships);assert.deepEqual(get('SELECT * FROM company_profiles WHERE id=?',[privateCompany]),privateProfile);assert.equal(authenticate(request(oldSession)),null);
 assert.equal(isPrivateOwner(row(privateStaff)),true);assert.equal(privateCompanyAllowed(privateCompany,row(privateStaff)),true);assert.equal(privateCompanyAllowed(privateCompany,row(owner)),false);assert.equal(signIn(privateStaff,password,{companySlug:'padock-camiseteria'}).user.companyId,privateCompany);
});

test('collisions, malformed addresses and forged or lower actor authority reject atomically without losing existing sessions',()=>{
 const ownerSession=signIn(owner);
 for(const input of [{email:'not-an-address'},{email:'   '},{email:'a'.repeat(255)+'@fixture.test'},{email:` ${row(staff).email.toUpperCase()} `},{name:''}]){
  const before=snapshot();assert.throws(()=>updatePlatformUser(context(),owner,input),error=>[400,409].includes(error.statusCode));assert.deepEqual(snapshot(),before);
 }
 for(const id of [staff,tenantAdmin]){
  const forged=context(id);Object.assign(forged.user,{isPlatformOwner:true,isGeneralAdmin:true,isMaster:true,isPlatformAdmin:true});const before=snapshot();
  assert.throws(()=>updatePlatformUser(forged,owner,{email:'stolen-owner@fixture.test'}),error=>error.statusCode===403);assert.deepEqual(snapshot(),before);
  assert.throws(()=>updatePlatformUser(forged,privateStaff,{email:'stolen-private@fixture.test'}),error=>error.statusCode===403);assert.deepEqual(snapshot(),before);
 }
 assert.ok(authenticate(request(ownerSession)));assert.deepEqual(authorityIds(),[owner]);
});

test('old email reuse cannot acquire owner, private or bootstrap authority after initialization, snapshot hydration and process restart',async()=>{
 const aliases=[addUser(ownerAlias,{companyId:company}),addUser(bootstrapAlias,{companyId:company}),addUser(privateOwnerEmail,{companyId:company})],usersBefore=get('SELECT COUNT(*) n FROM users').n,ownerEmail=row(owner).email,ownerHash=row(owner).password_hash;
 for(let pass=0;pass<3;pass++){ensureAdminCredentials();promoteConfiguredMasters();assert.equal(seed(),false);}
 assert.equal(get('SELECT COUNT(*) n FROM users').n,usersBefore);assert.equal(row(owner).email,ownerEmail);assert.equal(row(owner).password_hash,ownerHash);assert.equal(primaryAdminEmail(),ownerEmail);assert.deepEqual(authorityIds(),[owner]);
 for(const id of aliases){assert.equal(row(id).is_master,0);assert.equal(isProtectedPlatformOwner(row(id)),false);assert.equal(isPrivateOwner(row(id)),false);assert.equal(privateCompanyAllowed(privateCompany,row(id)),false);assert.equal(signIn(id).user.isPlatformAdmin,false);}
 database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();const bytes=readFileSync(process.env.DATABASE_PATH),snapshotUrl='https://email-identity-snapshot.fixture.test/database';
 run("INSERT INTO settings(key,value) VALUES('fixture-local-after-snapshot','discarded')");
 Object.assign(process.env,{SUPABASE_SNAPSHOT_URL:snapshotUrl,SNAPSHOT_SYNC_KEY:'synthetic-snapshot-fixture-key-only',SUPABASE_ANON_KEY:'synthetic-anon-fixture-only'});
 globalThis.fetch=async input=>{assert.equal(String(input),snapshotUrl+'?company=atenva-demo');return new Response(bytes,{headers:{etag:'"email-identity-fixture-v1"'}});};
 try{assert.equal(await database.reloadDatabaseFromSnapshot(),true);}finally{for(const key of ['SUPABASE_SNAPSHOT_URL','SNAPSHOT_SYNC_KEY','SUPABASE_ANON_KEY'])delete process.env[key];globalThis.fetch=noNetwork;}
 assert.equal(get("SELECT 1 FROM settings WHERE key='fixture-local-after-snapshot'"),undefined);ensureAdminCredentials();promoteConfiguredMasters();assert.deepEqual(authorityIds(),[owner]);assert.equal(primaryAdminEmail(),ownerEmail);assert.equal(isPrivateOwner(row(privateStaff)),true);for(const id of aliases)assert.equal(row(id).is_master,0);
 database.db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();const restartedPath=join(directory,'restarted-snapshot.db');copyFileSync(process.env.DATABASE_PATH,restartedPath);
 const sources={data:new URL('../src/db.js',import.meta.url).href,auth:new URL('../src/auth.js',import.meta.url).href,access:new URL('../src/access-levels.js',import.meta.url).href,private:new URL('../src/private-company.js',import.meta.url).href,seed:new URL('../src/seed.js',import.meta.url).href};
 const script=`globalThis.fetch=async()=>{throw Error('External providers are forbidden in restarted fixtures')};const d=await import(${JSON.stringify(sources.data)}),a=await import(${JSON.stringify(sources.auth)}),p=await import(${JSON.stringify(sources.access)}),v=await import(${JSON.stringify(sources.private)}),s=await import(${JSON.stringify(sources.seed)});a.ensureAdminCredentials();a.promoteConfiguredMasters();s.seed();const rows=d.all('SELECT * FROM users');process.stdout.write(JSON.stringify({owners:rows.filter(p.isPlatformOwnerUser).map(u=>u.id),ownerEmail:p.primaryAdminEmail(),count:rows.length,aliases:${JSON.stringify(aliases)}.map(id=>d.get('SELECT is_master FROM users WHERE id=?',[id]).is_master),privateOwner:v.isPrivateOwner(d.get('SELECT * FROM users WHERE id=?',[${privateStaff}]))}));d.closeDatabase();`;
 const restarted=JSON.parse(execFileSync(process.execPath,['--input-type=module','--eval',script],{env:{...process.env,DATABASE_PATH:restartedPath},timeout:20000,maxBuffer:20000,stdio:['ignore','pipe','pipe']}).toString());
 assert.deepEqual(restarted,{owners:[owner],ownerEmail,count:usersBefore,aliases:[0,0,0],privateOwner:true});
});

test('an actual owner password change preserves renamed identity and revokes self sessions',()=>{
 const session=signIn(owner),email=row(owner).email,replacement='ReplacementIdentity!2026',result=updatePlatformUser(context(),owner,{email,password:replacement});
 assert.equal(result.reauthenticate_required,true);assert.equal(row(owner).email,email);assert.equal(verifyPassword(replacement,row(owner).password_hash),true);assert.equal(authenticate(request(session)),null);assert.equal(signIn(owner,replacement).user.isPlatformOwner,true);assert.deepEqual(authorityIds(),[owner]);
});
