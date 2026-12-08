import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-platform-tenant-'));
process.env.DATABASE_PATH=join(folder,'test.db');
process.env.PLATFORM_PRIMARY_ADMIN_EMAIL='principal@platform-tenant.test';
for(const key of ['RESEND_API_KEY','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,all}=await import('../src/db.js');
const {routeApi}=await import('../src/api.js');
const {verifyPassword,hashPassword,login,authenticate}=await import('../src/auth.js');
const {companyRolePermissions}=await import('../src/role-permissions.js');
const company=name=>Number(run("INSERT INTO company_profiles(name,slug,status,max_users) VALUES(?,?,'active',30)",[name,name]).lastInsertRowid);
const a=company('tenant-a'),b=company('tenant-b');
function person(name,role,companyId,{master=false}={}){
 const id=Number(run('INSERT INTO users(name,email,role,is_active,is_master,active_company_id) VALUES(?,?,?,1,?,?)',[name,`${name}@platform-tenant.test`,role,master?1:0,companyId]).lastInsertRowid);
 if(companyId)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[companyId,id,role==='admin'?'owner':role]);
 return id;
}
const principal=person('principal','admin',null,{master:true}),operator=person('operator','admin',null,{master:true});
const adminA=person('admin-a','admin',a),adminB=person('admin-b','admin',b),manager=person('manager','manager',a),attendant=person('attendant','agent',a);
function context(id,companyId){const user=get('SELECT * FROM users WHERE id=?',[id]),member=get('SELECT role FROM user_company_memberships WHERE user_id=? AND company_id=?',[id,companyId]);return {user:{id,email:user.email,name:user.name,isMaster:Boolean(user.is_master),role:user.is_master?'admin':member?.role==='owner'?'admin':member?.role||user.role,companyRole:member?.role||null,companyId},csrfToken:'fixture'};}
const call=(method,path,body={},actor=context(principal,null))=>routeApi({method,headers:{host:'localhost:3210'}},null,new URL('http://localhost:3210'+path),body,actor);
async function grants(role,changes){const config=companyRolePermissions(a);Object.assign(config.roles[role],changes);return call('PUT','/api/company/role-permissions',config,context(adminA,a));}
const reject=(promise,status)=>assert.rejects(promise,error=>error.statusCode===status);
const originalFetch=global.fetch;let requests=0;
global.fetch=async()=>{requests++;throw new Error('No external request is authorized in this fixture');};
after(()=>{assert.equal(requests,0);global.fetch=originalFetch;db.close();rmSync(folder,{recursive:true,force:true});});

test('company administration and users remain scoped even for platform operators and forged global query parameters',async()=>{
 const workspace=await call('GET','/api/administration/workspace',{},context(principal,a));
 assert.equal(workspace.company_id,a);assert.deepEqual(workspace.companies.map(item=>item.id),[a]);
 assert.equal(workspace.profile.id,a);assert.equal(workspace.capabilities.edit_profile,true);
 assert.equal(JSON.stringify(workspace).includes('tenant-b'),false);
 for(const actor of [context(principal,a),context(adminA,a)]){
  const users=await call('GET','/api/users?scope=global&company_id='+b,{},actor);
  assert.ok(users.some(user=>user.id===adminA));assert.equal(users.some(user=>user.id===adminB),false);
  assert.ok(users.every(user=>user.company_id===a));
 }
 const rows=await call('GET','/api/users',{},context(manager,a));
 assert.equal(rows.find(user=>user.id===adminA).can_manage_access,false);
 assert.equal(rows.find(user=>user.id===attendant).can_manage_access,true);
 await reject(call('GET','/api/administration/workspace',{},context(principal,null)),403);
 await reject(call('GET','/api/users',{},context(principal,null)),403);
 await reject(call('GET','/api/contacts',{},context(principal,null)),403);
});

test('platform portal has no implicit company, rejects forged authority, and support context switches explicitly',async()=>{
 const workspace=await call('GET','/api/platform/workspace');
 assert.ok(workspace.companies.some(item=>item.id===a));assert.ok(workspace.companies.some(item=>item.id===b));
 assert.equal(workspace.platform.is_owner,true);assert.ok(workspace.metrics.companies>=2);
 assert.equal(workspace.capabilities.manage_staff,true);
 const lower=await call('GET','/api/platform/workspace',{},context(operator,null));assert.equal(lower.capabilities.manage_staff,false);
 for(const actor of [context(adminA,a),context(manager,a),{user:{...context(attendant,a).user,isMaster:true,isPlatformAdmin:true,isPlatformOwner:true}}]){
  await reject(call('GET','/api/platform/workspace',{},actor),403);
  await reject(call('GET','/api/platform/users',{},actor),403);
  await reject(call('POST','/api/companies',{name:'Forbidden company'},actor),403);
  await reject(call('POST','/api/users',{name:'No access',email:'denied@platform-tenant.test',role:'admin',company_id:a,password:'Password12345'},actor),403);
 }
 const activated=await call('POST',`/api/platform/companies/${a}/activate`);assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[principal]).active_company_id,a);
 assert.equal(activated.user.companyId,a);assert.equal(activated.csrfToken,'fixture');
 const legacyActivated=await call('POST',`/api/companies/${b}/activate`);assert.equal(legacyActivated.user.companyId,b);assert.equal(legacyActivated.csrfToken,'fixture');
 const preview=await call('GET','/api/platform/context',{},context(principal,b));
 assert.equal(preview.user.companyId,null);assert.equal(preview.csrfToken,'fixture');
 assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[principal]).active_company_id,b);
 await reject(call('GET','/api/platform/context',{},context(adminA,a)),403);
 const clientPreview=await call('GET',`/api/companies/${a}/activate`,{},context(principal,b));
 assert.equal(clientPreview.user.companyId,a);
 assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[principal]).active_company_id,b);
 await reject(call('GET',`/api/companies/${b}/activate`,{},context(adminA,a)),403);
 const neutral=await call('POST','/api/platform/context',{},context(principal,a));
 assert.equal(neutral.user.companyId,null);assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[principal]).active_company_id,null);
 assert.equal(get('SELECT 1 FROM user_company_memberships WHERE user_id=?',[principal]),undefined);
});

test('delegated account viewing remains read only for attendants even when management keys are forged into grants',async()=>{
 await reject(call('GET','/api/administration/workspace',{},context(attendant,a)),403);
 await reject(grants('agent',{'account.view':true,'account.users.manage':true,'account.invite':true}),400);
 await grants('agent',{'account.view':true});
 // Even an old or malformed persisted grant cannot promote the account role.
 const stored=companyRolePermissions(a);Object.assign(stored.roles.agent,{'account.users.manage':true,'account.invite':true});
 run('UPDATE settings SET value=? WHERE key=?',[JSON.stringify(stored),`company-role-permissions:${a}`]);
 const workspace=await call('GET','/api/administration/workspace',{},context(attendant,a));
 assert.equal(workspace.capabilities.view_settings,true);
 for(const key of ['edit_profile','manage_permissions','manage_team','invite'])assert.equal(workspace.capabilities[key],false);
 await call('GET','/api/company/role-permissions',{},context(attendant,a));
 await reject(call('PATCH','/api/company/profile',{name:'Forbidden branding'},context(attendant,a)),403);
 await reject(call('PUT','/api/company/role-permissions',companyRolePermissions(a),context(attendant,a)),403);
 await reject(call('PATCH',`/api/users/${manager}`,{is_active:false},context(attendant,a)),403);
 await reject(call('POST','/api/invitations',{name:'New Person',email:'agent-denied@platform-tenant.test',role:'agent',company_id:a},context(attendant,a)),403);
 await grants('agent',{'account.view':false,'account.users.manage':false,'account.invite':false});
});

test('tenant invitations require identity and exact active organization, revalidate inviter authority, and preserve chosen password',async()=>{
 const actor=context(manager,a),base={name:'Invited Teammate',email:'invited@platform-tenant.test',role:'agent',company_id:a};
 for(const field of ['name','email','role','company_id']){const body={...base};delete body[field];await reject(call('POST','/api/invitations',body,actor),400);}
 await reject(call('POST','/api/invitations',{...base,role:'admin'},actor),403);
 await reject(call('POST','/api/invitations',{...base,company_id:b},actor),403);
 const invitation=await call('POST','/api/invitations',base,actor),token=new URL(invitation.invite_url).searchParams.get('invite');
 assert.equal(invitation.email_sent,false);assert.equal(get('SELECT invitation_name FROM user_invitations WHERE id=?',[invitation.id]).invitation_name,base.name);
 assert.equal((await call('GET',`/api/invitations/${token}`,{},null)).name,base.name);
 await reject(call('POST',`/api/invitations/${invitation.id}/resend`,{},context(adminB,b)),404);
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[a,manager]);
 await reject(call('GET',`/api/invitations/${token}`,{},null),404);
 run('UPDATE user_company_memberships SET is_active=1 WHERE company_id=? AND user_id=?',[a,manager]);
 await grants('manager',{'account.invite':false});
 await reject(call('POST',`/api/invitations/${token}/accept`,{name:base.name,password:'RecipientPassword123'},null),404);
 await reject(call('POST','/api/invitations',{...base,email:'revoked@platform-tenant.test'},actor),403);
 await grants('manager',{'account.invite':true});
 await call('POST',`/api/invitations/${token}/accept`,{name:base.name,password:'RecipientPassword123'},null);
 const user=get('SELECT * FROM users WHERE email=?',[base.email]);assert.ok(verifyPassword('RecipientPassword123',user.password_hash));
 assert.equal(get('SELECT role FROM user_company_memberships WHERE user_id=? AND company_id=?',[user.id,a]).role,'agent');
 assert.equal(get('SELECT 1 FROM user_company_memberships WHERE user_id=? AND company_id=?',[user.id,b]),undefined);
 await reject(call('POST',`/api/invitations/${token}/accept`,{name:base.name,password:'RecipientPassword123'},null),404);
});

test('tenant team edits obey rank and current grants; shared identities and the last administrator stay protected',async()=>{
 await reject(call('PATCH',`/api/users/${adminA}`,{is_active:false},context(manager,a)),403);
 await reject(call('PATCH',`/api/users/${attendant}`,{role:'admin'},context(manager,a)),403);
 await reject(call('PATCH',`/api/users/${adminB}`,{role:'agent'},context(adminA,a)),404);
 await reject(call('PATCH',`/api/users/${attendant}`,{role:'agent',company_id:b},context(adminA,a)),403);
 await grants('manager',{'account.users.manage':false});
 await reject(call('PATCH',`/api/users/${attendant}`,{is_active:false},context(manager,a)),403);
 await grants('manager',{'account.users.manage':true});
 await call('PATCH',`/api/users/${attendant}`,{role:'manager'},context(manager,a));
 await reject(call('PATCH',`/api/users/${attendant}`,{is_active:false},context(manager,a)),403);
 await call('PATCH',`/api/users/${attendant}`,{role:'agent'},context(adminA,a));
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[b,attendant]);
 await reject(call('PATCH',`/api/users/${attendant}`,{name:'Cross-company identity'},context(adminA,a)),403);
 await reject(call('DELETE',`/api/users/${adminA}`,{},context(principal,a)),409);
 await reject(call('PATCH',`/api/platform/users/${adminB}`,{is_active:false}),409);
 await reject(call('DELETE',`/api/platform/users/${adminB}`),409);
 await reject(call('PATCH',`/api/platform/users/${adminB}`,{role:'master'}),409);
 await reject(call('POST','/api/users',{name:'Admin B',email:'admin-b@platform-tenant.test',password:'Replacement12345',role:'master',company_id:null,replace_existing:true}),409);
 assert.equal(get('SELECT is_active FROM users WHERE id=?',[adminB]).is_active,1);
 assert.equal(get('SELECT is_master FROM users WHERE id=?',[adminB]).is_master,0);
});

test('only platform owner creates or changes global staff; password reset revokes sessions without cross-company changes',async()=>{
 await reject(call('POST','/api/users',{name:'Denied Staff',email:'denied-staff@platform-tenant.test',password:'Password12345',role:'master',company_id:null},context(operator,null)),403);
 const created=await call('POST','/api/users',{name:'New Staff',email:'new-staff@platform-tenant.test',password:'Password12345',role:'master',company_id:null});
 assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[created.id]).active_company_id,null);
 assert.equal(get('SELECT 1 FROM user_company_memberships WHERE user_id=?',[created.id]),undefined);
 await reject(call('PATCH',`/api/platform/users/${created.id}`,{is_active:false},context(operator,null)),403);
 await call('PATCH',`/api/platform/users/${principal}`,{password:'Changed12345'});
 assert.ok(verifyPassword('Changed12345',get('SELECT password_hash FROM users WHERE id=?',[principal]).password_hash));
 const target=person('reset-target','agent',a);run('UPDATE users SET password_hash=? WHERE id=?',[hashPassword('OldPassword123'),target]);
 const session=login({email:'reset-target@platform-tenant.test',password:'OldPassword123',ip:'fixture'}),request={headers:{cookie:session.cookie.split(';')[0]}};
 assert.equal(authenticate(request).user.id,target);
 const beforeB=JSON.stringify(all('SELECT * FROM user_company_memberships WHERE company_id=?',[b]));
 await call('PATCH',`/api/platform/users/${target}`,{password:'Replacement12345'},context(operator,null));
 assert.ok(verifyPassword('Replacement12345',get('SELECT password_hash FROM users WHERE id=?',[target]).password_hash));
 assert.equal(authenticate(request),null);
 assert.equal(JSON.stringify(all('SELECT * FROM user_company_memberships WHERE company_id=?',[b])),beforeB);
 await call('DELETE',`/api/platform/users/${created.id}`);assert.equal(get('SELECT id FROM users WHERE id=?',[created.id]),undefined);
});

test('private-company restrictions apply before platform invitation aliases and to new access targets',async()=>{
 const privateId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Private','padock-camiseteria','active')").lastInsertRowid);
 const owner=Number(run("INSERT INTO users(name,email,role,is_active,is_master,active_company_id) VALUES('Private Owner','daniel10fernandess@gmail.com','admin',1,1,?)",[privateId]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'owner',1)",[privateId,owner]);
 const support={user:{...context(owner,privateId).user,companySlug:'padock-camiseteria'}};
 const invitation={name:'Not Allowed',email:'not-allowed@platform-tenant.test',company_id:privateId,role:'agent'};
 await reject(call('POST','/api/platform/invitations',invitation,support),403);
 await reject(call('POST','/api/platform/invitations',invitation,context(owner,null)),403);
 await reject(call('POST','/api/users',{...invitation,password:'Password12345'},context(owner,null)),403);
 await reject(call('POST',`/api/platform/companies/${privateId}/activate`),403);
 assert.equal(get('SELECT 1 FROM user_invitations WHERE email=?',[invitation.email]),undefined);
});

test('deleting an access with business and message history returns a conflict and rolls back every partial deletion',async()=>{
 const target=person('history-target','agent',a);run('UPDATE users SET password_hash=? WHERE id=?',[hashPassword('HistoryPassword123'),target]);
 const session=login({email:'history-target@platform-tenant.test',password:'HistoryPassword123',ip:'history-fixture'}),request={headers:{cookie:session.cookie.split(';')[0]}};
 const pipeline=Number(run("INSERT INTO pipelines(company_id,name,kind) VALUES(?,'History fixture','sales')",[a]).lastInsertRowid);
 const stage={id:Number(run("INSERT INTO pipeline_stages(name,position,color,pipeline_id,company_id) SELECT 'history-fk-stage',COALESCE(MAX(position),0)+1,'#246044',?,? FROM pipeline_stages",[pipeline,a]).lastInsertRowid)};
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Historical contact','fixture:historical-delete')",[a]).lastInsertRowid);
 const business=Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,value_cents) VALUES(?,?,?,'Keep historical business',12345)",[contact,stage.id,target]).lastInsertRowid);
 const conversation=Number(run('INSERT INTO conversations(contact_id,assigned_to) VALUES(?,?)',[contact,target]).lastInsertRowid);
 const message=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,sender_id,content,status) VALUES(?,'outbound','human',?,'Keep historical message','sent')",[conversation,target]).lastInsertRowid);
 const sessionsBefore=all('SELECT * FROM sessions WHERE user_id=?',[target]);
 const membershipsBefore=all('SELECT * FROM user_company_memberships WHERE user_id=?',[target]);
 await assert.rejects(call('DELETE',`/api/platform/users/${target}`),error=>error.statusCode===409&&/histórico.*Desative/.test(error.message));
 assert.equal(get('SELECT is_active FROM users WHERE id=?',[target]).is_active,1);
 assert.deepEqual(all('SELECT * FROM sessions WHERE user_id=?',[target]),sessionsBefore);
 assert.deepEqual(all('SELECT * FROM user_company_memberships WHERE user_id=?',[target]),membershipsBefore);
 assert.equal(authenticate(request).user.id,target);
 assert.equal(get('SELECT owner_id,value_cents FROM deals WHERE id=?',[business]).owner_id,target);
 assert.equal(get('SELECT sender_id,content FROM messages WHERE id=?',[message]).content,'Keep historical message');
 assert.equal(get("SELECT 1 FROM security_events WHERE event_type='platform_user_deleted' AND json_extract(details,'$.target_user_id')=?",[target]),undefined);
});
