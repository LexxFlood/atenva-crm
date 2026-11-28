import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'private-'));process.env.DATABASE_PATH=join(dir,'db');
const {db,run}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();
const {login,authenticate,hashPassword}=await import('../src/auth.js');const {routeApi}=await import('../src/api.js');const {guardPrivateRoute}=await import('../src/private-company.js');
const privateId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Padock Camiseteria','padock-camiseteria','active')").lastInsertRowid),password='LocalFixture2026!';
function user(email,master){const id=Number(run("INSERT INTO users(name,email,role,password_hash,is_master,active_company_id) VALUES ('Fixture',?,'admin',?,?,1)",[email,hashPassword(password),master]).lastInsertRowid);return {id,email,isMaster:Boolean(master),companyId:1,companySlug:'mais-tracao'};}
const owner=user('daniel10fernandess@gmail.com',1),other=user('other-master@fixture.local',1),member=user('member@fixture.local',0);
for(const u of [owner,other,member])run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'owner',1)",[privateId,u.id]);
const api=(path,user,method='GET',body={})=>routeApi({headers:{host:'localhost'},method},{},new URL(path,'http://localhost'),body,{user});
test('only owner can login, including against global roles and existing memberships',()=>{
 const session=login({email:owner.email,password,companySlug:'padock-camiseteria'});assert.equal(session.user.companyId,privateId);assert.equal(session.user.isMaster,false);assert.equal(session.user.role,'admin');
 for(const u of [other,member])assert.equal(login({email:u.email,password,companySlug:'padock-camiseteria'}).tenantDenied,true);
 assert.equal(authenticate({headers:{cookie:session.cookie.split(';')[0],'x-atenva-company':'padock-camiseteria'}}).user.email,owner.email);
});
test('existing master sessions cannot enter by header and stale private pointers resolve only to the neutral platform',()=>{
 const session=login({email:other.email,password}),cookie=session.cookie.split(';')[0];
 assert.throws(()=>authenticate({headers:{cookie,'x-atenva-company':'padock-camiseteria'}}),e=>e.statusCode===403);
 run('UPDATE users SET active_company_id=? WHERE id=?',[privateId,other.id]);const neutral=authenticate({headers:{cookie}});assert.equal(neutral.user.companyId,null);assert.equal(neutral.user.companySlug,null);assert.equal(neutral.user.isPlatformAdmin,true);assert.throws(()=>authenticate({headers:{cookie,'x-atenva-company':'padock-camiseteria'}}),e=>e.statusCode===403);run('UPDATE users SET active_company_id=1 WHERE id=?',[other.id]);
});
test('fabricated platform flags never promote a tenant identity into platform access',async()=>{
 await assert.rejects(api('/api/platform/workspace',{...member,isMaster:true,isPlatformAdmin:true,isPlatformOwner:true}),e=>e.statusCode===403);
});
test('company list and direct switching exclude other global administrators',async()=>{
 assert.ok(!(await api('/api/companies',other)).some(c=>c.id===privateId));await assert.rejects(api(`/api/companies/${privateId}/activate`,other,'POST'),e=>e.statusCode===403);assert.ok((await api('/api/companies',owner)).some(c=>c.id===privateId));
});
test('private-workspace platform owner keeps the full company catalog, while forged tenant flags never grant global listing',async()=>{
 const outside=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Outside private membership','outside-private-membership','active')").lastInsertRowid);
 const trial=Number(run("INSERT INTO company_profiles(name,slug,status,trial_ends_at) VALUES('Trial catalog','private-catalog-trial','trial','2099-01-01T00:00:00Z')").lastInsertRowid);
 const suspended=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Suspended catalog','private-catalog-suspended','suspended')").lastInsertRowid);
 const privateContext={...owner,companyId:privateId,companySlug:'padock-camiseteria',isMaster:false,isPlatformAdmin:true,role:'admin',companyRole:'owner'};
 const catalog=await api('/api/companies',privateContext);
 assert.ok(catalog.some(company=>company.id===outside&&company.status==='active'));
 assert.ok(catalog.some(company=>company.id===privateId));
 assert.equal(catalog.find(company=>company.id===trial).trial_ends_at,'2099-01-01T00:00:00Z');
 assert.equal(catalog.find(company=>company.id===suspended).status,'suspended');
 const forged=await api('/api/companies',{...member,isMaster:true,isPlatformAdmin:true,isPlatformOwner:true,role:'admin',companyRole:'owner'});
 for(const id of [outside,trial,suspended,privateId])assert.equal(forged.some(company=>company.id===id),false);
 assert.equal((await api('/api/companies',other)).some(company=>company.id===privateId),false);
});
test('private team contains only owner and invitation cannot expand access',async()=>{
 const context={...owner,companyId:privateId,companySlug:'padock-camiseteria',isMaster:false,role:'admin',companyRole:'owner'};
 assert.deepEqual((await api('/api/users',context)).map(u=>u.email),[owner.email]);
 await assert.rejects(api('/api/invitations',context,'POST',{email:member.email}),e=>e.statusCode===403);await assert.rejects(api('/api/invitations',other,'POST',{email:other.email,company_id:privateId}),e=>e.statusCode===403);
});
test('owner identity and private company cannot be changed from another global account',()=>{
 for(const [path,body] of [[`/api/platform/users/${owner.id}`,{}],[`/api/users/${owner.id}`,{}],[`/api/companies/${privateId}`,{}],['/api/users',{users:[{company_id:privateId}]}]])assert.throws(()=>guardPrivateRoute('PATCH',path,body,{user:other}),e=>e.statusCode===403);
 assert.doesNotThrow(()=>guardPrivateRoute('PATCH','/api/companies/1',{}, {user:other}));
});
test.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
