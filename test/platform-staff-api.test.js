import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const directory=mkdtempSync(join(tmpdir(),'atenva-staff-api-'));
process.env.DATABASE_PATH=join(directory,'staff.db');
process.env.PLATFORM_PRIMARY_ADMIN_EMAIL='owner@staff-fixture.test';
for(const key of ['RESEND_API_KEY','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','ATENVA_SNAPSHOT_PROVIDER'])delete process.env[key];
const {db,run,get,all}=await import('../src/db.js');
const {routeApi}=await import('../src/api.js');
const {hashPassword,login,authenticate,verifyPassword}=await import('../src/auth.js');
const {privateOwnerEmail}=await import('../src/private-company.js');
const company=(name,slug=name)=>Number(run("INSERT INTO company_profiles(name,slug,status,plan,max_users) VALUES(?,?,'active','business',17)",[name,slug]).lastInsertRowid);
const tenant=company('ordinary-staff-fixture'),privateId=company('Private customer','padock-camiseteria');
function user(email,{master=false,companyId=null,role='admin',password='ExistingPassword123'}={}){
 const id=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,?,1,?,?)',[email.split('@')[0],email,hashPassword(password),role,master?1:0,companyId]).lastInsertRowid);
 if(companyId)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[companyId,id,role==='admin'?'owner':role]);
 return id;
}
const owner=user('owner@staff-fixture.test',{master:true}),operator=user('operator@staff-fixture.test',{master:true}),tenantAdmin=user('admin@staff-fixture.test',{companyId:tenant}),manager=user('manager@staff-fixture.test',{companyId:tenant,role:'manager'});
function context(id,companyId=null){const row=get('SELECT * FROM users WHERE id=?',[id]);return {csrfToken:'synthetic-csrf',user:{id,email:row.email,isMaster:Boolean(row.is_master),isPlatformAdmin:Boolean(row.is_master),companyId,role:row.role,companyRole:row.role==='admin'?'owner':row.role}};}
const call=(method,path,body={},actor=context(owner))=>routeApi({method,headers:{host:'localhost'}},null,new URL('http://localhost'+path),body,actor);
const denied=(promise,status)=>assert.rejects(promise,error=>error.statusCode===status);
const cookie=session=>({headers:{cookie:session.cookie.split(';')[0]}});
const originalFetch=global.fetch;let externalRequests=0;
global.fetch=async()=>{externalRequests++;throw Error('External services are forbidden in this fixture');};
after(()=>{assert.equal(externalRequests,0);global.fetch=originalFetch;db.close();rmSync(directory,{recursive:true,force:true});});

test('only the fresh platform owner creates neutral staff, with no implicit company access or exposed password',async()=>{
 const input={name:'New Atenva colleague',email:'new@staff-fixture.test',password:'SyntheticPassword123'};
 for(const actor of [context(operator),context(tenantAdmin,tenant),context(manager,tenant),{user:{...context(tenantAdmin,tenant).user,isMaster:true,isPlatformAdmin:true,isPlatformOwner:true}}])await denied(call('POST','/api/platform/staff',input,actor),403);
 const result=await call('POST','/api/platform/staff',input);
 assert.equal(result.is_master,1);assert.equal(result.company_id,null);assert.deepEqual(result.memberships,[]);
 const stored=get('SELECT * FROM users WHERE id=?',[result.id]);
 assert.equal(stored.active_company_id,null);assert.ok(verifyPassword(input.password,stored.password_hash));
 assert.equal(get('SELECT 1 FROM user_company_memberships WHERE user_id=?',[result.id]),undefined);
 assert.equal(JSON.stringify(result).includes(input.password),false);assert.equal('password_hash' in result,false);
 for(const company_id of [tenant,privateId])await denied(call('POST','/api/platform/staff',{...input,email:'injected@staff-fixture.test',company_id}),company_id===privateId?403:400);
 assert.equal(get('SELECT 1 FROM users WHERE email=?',['injected@staff-fixture.test']),undefined);
 const session=login({email:input.email,password:input.password});assert.equal(session.user.companyId,null);assert.equal(session.user.isPlatformAdmin,true);
});

test('existing identities require an explicit promotion and creation conflicts preserve credentials and memberships',async()=>{
 const existing=user('existing@staff-fixture.test',{companyId:tenant,role:'agent'}),before=get('SELECT * FROM users WHERE id=?',[existing]);
 const memberships=all('SELECT * FROM user_company_memberships WHERE user_id=?',[existing]);
 await assert.rejects(call('POST','/api/platform/staff',{name:'Attempted reset',email:before.email,password:'DifferentPassword123'}),error=>error.statusCode===409&&error.code==='PLATFORM_STAFF_EXISTS');
 assert.deepEqual(get('SELECT * FROM users WHERE id=?',[existing]),before);assert.deepEqual(all('SELECT * FROM user_company_memberships WHERE user_id=?',[existing]),memberships);
 const session=login({email:before.email,password:'ExistingPassword123',companySlug:'ordinary-staff-fixture'});
 await denied(call('POST',`/api/platform/staff/${existing}/promote`,{email:before.email},context(operator)),403);
 await denied(call('POST',`/api/platform/staff/${existing}/promote`,{email:'changed@staff-fixture.test'}),409);
 await denied(call('POST',`/api/platform/staff/${existing}/promote`,{email:before.email,password:'ReplacementPassword123'}),400);
 const promoted=await call('POST',`/api/platform/staff/${existing}/promote`,{email:before.email});
 assert.equal(promoted.is_master,1);assert.equal(promoted.company_id,null);
 assert.equal(get('SELECT password_hash FROM users WHERE id=?',[existing]).password_hash,before.password_hash);
 assert.deepEqual(all('SELECT * FROM user_company_memberships WHERE user_id=?',[existing]),memberships);
 assert.equal(authenticate(cookie(session)),null);
 const auditCount=get("SELECT count(*) n FROM security_events WHERE event_type='platform_staff_promoted' AND json_extract(details,'$.target_user_id')=?",[existing]).n;
 assert.equal((await call('POST',`/api/platform/staff/${existing}/promote`,{email:before.email})).already_staff,true);
 assert.equal(get("SELECT count(*) n FROM security_events WHERE event_type='platform_staff_promoted' AND json_extract(details,'$.target_user_id')=?",[existing]).n,auditCount);
});

test('the private owner can be promoted without changing the private password, history or sole-owner membership',async()=>{
 const id=user(privateOwnerEmail,{companyId:privateId}),before=get('SELECT * FROM users WHERE id=?',[id]);
 const memberships=all('SELECT * FROM user_company_memberships WHERE user_id=?',[id]);
 const previous=login({email:privateOwnerEmail,password:'ExistingPassword123',companySlug:'padock-camiseteria'});
 const candidate=(await call('GET','/api/platform/users')).find(row=>row.id===id);
 assert.equal(candidate.can_promote_to_platform,true);assert.equal(candidate.company_id,null);assert.equal(candidate.company_name,null);assert.deepEqual(candidate.memberships,[]);
 assert.equal(candidate.can_edit_identity,false);assert.equal(candidate.can_manage_access,false);
 await denied(call('POST','/api/users',{name:before.name,email:privateOwnerEmail,password:'ReplacementPassword123',role:'master',company_id:null}),403);
 await denied(call('POST','/api/invitations',{name:before.name,email:` ${privateOwnerEmail.toUpperCase()} `,role:'agent',company_id:tenant}),403);
 await assert.rejects(call('POST','/api/platform/staff',{name:before.name,email:privateOwnerEmail,password:'ReplacementPassword123'}),error=>error.statusCode===409&&error.code==='PLATFORM_STAFF_EXISTS');
 const promoted=await call('POST',`/api/platform/staff/${id}/promote`,{email:privateOwnerEmail});
 assert.equal(promoted.is_master,1);assert.equal(promoted.company_id,null);
 assert.equal(get('SELECT password_hash FROM users WHERE id=?',[id]).password_hash,before.password_hash);
 assert.deepEqual(all('SELECT * FROM user_company_memberships WHERE user_id=?',[id]),memberships);
 assert.equal(authenticate(cookie(previous)),null);
 const privateSession=login({email:privateOwnerEmail,password:'ExistingPassword123',companySlug:'padock-camiseteria'});
 assert.equal(privateSession.user.companyId,privateId);assert.equal(privateSession.user.companyRole,'owner');
 assert.equal(login({email:privateOwnerEmail,password:'ExistingPassword123'}).user.companyId,null);
 for(const actor of [context(owner),context(operator)]){
  await denied(call('POST',`/api/platform/companies/${privateId}/activate`,{},actor),403);
  const row=(await call('GET','/api/platform/users',{},actor)).find(item=>item.id===id);
  assert.ok(row);assert.equal(row.company_id,null);assert.deepEqual(row.memberships,[]);
 }
 const privateContext={...context(id,privateId),user:{...privateSession.user}};
 assert.deepEqual((await call('GET','/api/users',{},privateContext)).map(row=>row.id),[id]);
 await denied(call('POST','/api/platform/invitations',{name:'Forbidden',email:'other-private@staff-fixture.test',role:'agent',company_id:privateId},privateContext),403);
});

test('the private-owner e-mail also permits a new neutral staff identity without creating a private membership',async()=>{
 // Use an isolated identity phase: the prior promotion test retains all data,
 // then rename its fixture email so this case can test the new-account branch.
 const existing=get('SELECT id FROM users WHERE lower(email)=?',[privateOwnerEmail]);
 run('UPDATE users SET email=? WHERE id=?',['preserved-private-fixture@staff-fixture.test',existing.id]);
 const result=await call('POST','/api/platform/staff',{name:'Private-name platform colleague',email:privateOwnerEmail,password:'SyntheticPassword123'});
 assert.equal(result.is_master,1);assert.equal(result.company_id,null);assert.deepEqual(result.memberships,[]);
 assert.equal(get('SELECT 1 FROM user_company_memberships WHERE user_id=?',[result.id]),undefined);
 await denied(call('POST',`/api/platform/companies/${privateId}/activate`),403);
});

test('ordinary sole administrators and the protected platform owner cannot be promoted through an unsafe shortcut',async()=>{
 const original=get('SELECT * FROM users WHERE id=?',[tenantAdmin]);
 await denied(call('POST',`/api/platform/staff/${tenantAdmin}/promote`,{email:original.email}),409);
 assert.deepEqual(get('SELECT * FROM users WHERE id=?',[tenantAdmin]),original);
 const noPassword=user('pending@staff-fixture.test',{companyId:tenant,role:'agent'});run('UPDATE users SET password_hash=NULL WHERE id=?',[noPassword]);
 await denied(call('POST',`/api/platform/staff/${noPassword}/promote`,{email:'pending@staff-fixture.test'}),409);
 assert.equal(get('SELECT is_master FROM users WHERE id=?',[noPassword]).is_master,0);
 const principal=get('SELECT * FROM users WHERE id=?',[owner]);
 assert.equal((await call('POST',`/api/platform/staff/${owner}/promote`,{email:principal.email})).already_staff,true);
 assert.deepEqual(get('SELECT * FROM users WHERE id=?',[owner]),principal);
 const stale=context(owner);run('UPDATE users SET is_master=0 WHERE id=?',[owner]);
 await denied(call('POST','/api/platform/staff',{name:'No longer owner',email:'stale@staff-fixture.test',password:'SyntheticPassword123'},stale),403);
 run('UPDATE users SET is_master=1 WHERE id=?',[owner]);
});

test('a plan-only update preserves the existing user cap while an explicit cap update is validated',async()=>{
 const before=get('SELECT max_users FROM company_profiles WHERE id=?',[tenant]);
 await call('PATCH',`/api/companies/${tenant}`,{plan:'scale'});
 assert.equal(get('SELECT max_users FROM company_profiles WHERE id=?',[tenant]).max_users,before.max_users);
 await call('PATCH',`/api/companies/${tenant}`,{plan:'starter',max_users:7});
 assert.equal(get('SELECT max_users FROM company_profiles WHERE id=?',[tenant]).max_users,7);
 await denied(call('PATCH',`/api/companies/${tenant}`,{plan:'business',max_users:501}),400);
 assert.equal(get('SELECT plan,max_users FROM company_profiles WHERE id=?',[tenant]).plan,'starter');
 await denied(call('PATCH',`/api/companies/${tenant}`,{plan:'scale'},context(tenantAdmin,tenant)),403);
});
