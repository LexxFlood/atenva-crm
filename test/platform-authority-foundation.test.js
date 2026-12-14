import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

const directory=mkdtempSync(join(tmpdir(),'atenva-platform-authority-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'test.db'),NODE_ENV:'test',SESSION_SECRET:'synthetic-platform-authority-secret',ADMIN_EMAIL:'owner@authority.test',ADMIN_PASSWORD:'AuthorityOwner!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'owner@authority.test',BOOTSTRAP_MASTER_EMAILS:'',RESEND_API_KEY:'synthetic-never-sent'});
for(const key of ['ADMIN_PASSWORD_B64','RESET_ADMIN_PASSWORD','ATENVA_SNAPSHOT_PROVIDER','SUPABASE_DELTA_URL','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SNAPSHOT_SYNC_KEY','SUPABASE_ANON_KEY'])delete process.env[key];
const database=await import('../src/db.js');const {run,get}=database;
const {ensureAdminCredentials,hashPassword,login,authenticate,companyActivationSession,platformActivationSession}=await import('../src/auth.js');
const {isPlatformAdmin,isPlatformOwner,isGeneralAdmin,requirePlatformAdmin,requireCompanyAdmin,assertCanManageAccess}=await import('../src/access-levels.js');
const {companyRolePermissions,saveCompanyRolePermissions,effectivePermissions}=await import('../src/role-permissions.js');
const {permissionKeys,defaultRolePermissions,canUse}=await import('../public/assets/role-permission-policy.js');
const {deleteCompanyProfile,restoreCompanyProfile}=await import('../src/company-lifecycle.js');
const {preparePasswordRecovery,finishPasswordRecovery,verifyPasswordRecovery,completePasswordRecovery}=await import('../src/password-recovery.js');
const {privateCompanySlug,privateOwnerEmail}=await import('../src/private-company.js');
ensureAdminCredentials();
const principal=get('SELECT * FROM users WHERE lower(email)=?',['owner@authority.test']);
const principalContext={user:{id:principal.id,role:'admin',isMaster:true,isPlatformAdmin:true,companyId:null}};
const password='AuthorityMember!2026';let serial=0;
function company(slug){const index=++serial;return Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Authority company ${index}`,slug||`authority-${index}`]).lastInsertRowid);}
function user({companyId=null,role='agent',membership=role,master=false,email}={}){
 const index=++serial,address=email||`authority-user-${index}@fixture.test`;
 const id=Number(run('INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES(?,?,?,?,1,?,?)',[`Authority user ${index}`,address,hashPassword(password),role,master?1:0,companyId]).lastInsertRowid);
 if(companyId&&membership)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[companyId,id,membership]);
 return {id,email:address,companyId,role,isMaster:master,isPlatformAdmin:master};
}
const cookie=session=>session.cookie.split(';')[0];
const auth=(session,headers={})=>authenticate({headers:{cookie:cookie(session),...headers}});
const context=(actor,companyId=actor.companyId)=>({user:{...actor,companyId}});
const denied=action=>assert.throws(action,error=>error.statusCode===403);
after(()=>{database.closeDatabase();rmSync(directory,{recursive:true,force:true});});

test('the configured owner is a platform identity without an implicit company1 membership or startup fallback',()=>{
 assert.equal(principal.active_company_id,null);assert.equal(get('SELECT COUNT(*) n FROM user_company_memberships WHERE user_id=?',[principal.id]).n,0);
 ensureAdminCredentials();assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[principal.id]).active_company_id,null);
 const session=login({email:principal.email,password:process.env.ADMIN_PASSWORD,ip:'fixture'});assert.equal(session.user.companyId,null);assert.equal(session.user.companyName,null);assert.equal(session.user.companySlug,null);assert.equal(session.user.isPlatformAdmin,true);assert.equal(session.user.isPlatformOwner,true);assert.equal(session.user.isGeneralAdmin,true);assert.equal(session.user.platformRole,'platform_owner');assert.equal(auth(session).user.companyId,null);
});

test('customer administrators never acquire platform access from their tenant role or fabricated DTO flags',()=>{
 const tenant=company(),admin=user({companyId:tenant,role:'admin',membership:'owner'}),session=login({email:admin.email,password});
 assert.equal(session.user.companyId,tenant);assert.equal(session.user.isPlatformAdmin,false);assert.equal(session.user.isPlatformOwner,false);assert.equal(session.user.platformRole,null);assert.equal(isPlatformAdmin(context({...admin,isMaster:true,isPlatformAdmin:true})),false);assert.equal(isPlatformOwner(context({...admin,isMaster:true,isPlatformOwner:true})),false);
 denied(()=>requirePlatformAdmin(context({...admin,isMaster:true,isPlatformAdmin:true})));denied(()=>auth(session,{'x-atenva-context':'platform'}));denied(()=>platformActivationSession({...admin,isMaster:true,isPlatformAdmin:true},'csrf'));
 assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[admin.id]).active_company_id,tenant);
});

test('global staff can log in without any membership and only the configured owner receives ownership',()=>{
 const staff=user({master:true,role:'admin'}),session=login({email:staff.email,password});assert.equal(session.user.companyId,null);assert.equal(session.user.isMaster,true);assert.equal(session.user.isPlatformAdmin,true);assert.equal(session.user.isPlatformOwner,false);assert.equal(session.user.isGeneralAdmin,false);assert.equal(session.user.platformRole,'platform_admin');assert.equal(isPlatformAdmin({user:session.user}),true);assert.equal(isGeneralAdmin({user:session.user}),false);assert.equal(isPlatformOwner(principalContext),true);
 run('UPDATE users SET is_master=0 WHERE id=?',[staff.id]);assert.equal(isPlatformAdmin({user:session.user}),false);assert.equal(auth(session),null);denied(()=>auth(session,{'x-atenva-context':'platform'}));
});

test('explicit tenant selection works for staff while platform headers keep independent tabs neutral without writes',()=>{
 const one=company(),two=company(),staff=user({master:true,role:'admin'}),slug=id=>get('SELECT slug FROM company_profiles WHERE id=?',[id]).slug;
 const platform=login({email:staff.email,password}),tenant=login({email:staff.email,password,companySlug:slug(one)});assert.equal(tenant.user.companyId,one);
 const before=get('SELECT total_changes() n').n;assert.equal(auth(platform,{'x-atenva-context':'platform'}).user.companyId,null);assert.equal(auth(tenant,{'x-atenva-company':slug(one)}).user.companyId,one);assert.equal(get('SELECT total_changes() n').n,before,'per-request projection never mutates active company');
 run('UPDATE users SET active_company_id=? WHERE id=?',[two,staff.id]);assert.equal(auth(platform,{'x-atenva-context':'platform'}).user.companyId,null);assert.equal(auth(tenant,{'x-atenva-company':slug(one)}).user.companyId,one);assert.equal(auth(tenant).user.companyId,two,'legacy unscoped requests retain their documented active-company behavior');
 denied(()=>auth(platform,{'x-atenva-context':'platform','x-atenva-company':slug(one)}));denied(()=>auth(platform,{'x-atenva-context':'unrecognized'}));
});

test('returning to the portal clears only the current global actor and preserves credentials and sessions',()=>{
 const first=company(),second=company(),staff=user({master:true,role:'admin',companyId:first}),other=user({master:true,role:'admin',companyId:second});
 const session=login({email:staff.email,password,companySlug:get('SELECT slug FROM company_profiles WHERE id=?',[first]).slug}),before=get('SELECT password_hash FROM users WHERE id=?',[staff.id]).password_hash;
 const result=platformActivationSession(session.user,session.csrfToken);assert.equal(result.user.companyId,null);assert.equal(result.csrfToken,session.csrfToken);assert.equal(result.user.isPlatformAdmin,true);assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[staff.id]).active_company_id,null);assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[other.id]).active_company_id,second);assert.equal(get('SELECT password_hash FROM users WHERE id=?',[staff.id]).password_hash,before);assert.ok(auth(session,{'x-atenva-context':'platform'}));
});

test('private-company protections still apply to explicit tenant access while platform authority stays separate',()=>{
 const privateId=company(privateCompanySlug),staff=user({master:true,role:'admin'}),slug=privateCompanySlug;
 assert.deepEqual(login({email:staff.email,password,companySlug:slug}),{tenantDenied:true});const session=login({email:staff.email,password});denied(()=>auth(session,{'x-atenva-company':slug}));denied(()=>companyActivationSession(session.user,privateId,session.csrfToken));denied(()=>deleteCompanyProfile(context(staff,null),privateId,{confirmation:get('SELECT name FROM company_profiles WHERE id=?',[privateId]).name}));
 const owner=user({master:true,role:'admin',companyId:privateId,email:privateOwnerEmail}),allowed=login({email:owner.email,password,companySlug:slug});assert.equal(allowed.user.companyId,privateId);assert.equal(allowed.user.isPlatformAdmin,true);assert.equal(allowed.user.isMaster,false);assert.equal(auth(allowed,{'x-atenva-context':'platform'}).user.companyId,null);
});

test('company-admin guards consult the current tenant membership and never global users.role alone',()=>{
 const one=company(),two=company(),admin=user({companyId:one,role:'admin',membership:'owner'});run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[two,admin.id]);
 assert.equal(requireCompanyAdmin(context(admin,one)).id,admin.id);denied(()=>requireCompanyAdmin(context(admin,two)));denied(()=>requireCompanyAdmin(context(admin,null)));denied(()=>requireCompanyAdmin(context({...admin,isMaster:true},two)));
 run('UPDATE user_company_memberships SET is_active=0 WHERE user_id=? AND company_id=?',[admin.id,one]);denied(()=>requireCompanyAdmin(context(admin,one)));
 const manager=user({companyId:two,role:'manager'});denied(()=>requireCompanyAdmin(context({...manager,role:'admin'},two)));assert.equal(requireCompanyAdmin({...principalContext,user:{...principalContext.user,companyId:two}}).id,principal.id);
});

test('account permissions default correctly and tenant changes are fresh for existing sessions',()=>{
 for(const key of ['account.view','account.users.manage','account.invite']){assert.ok(permissionKeys.includes(key));assert.equal(defaultRolePermissions('manager')[key],true);assert.equal(defaultRolePermissions('agent')[key],false);}
 const one=company(),two=company(),manager=user({companyId:one,role:'manager'}),session=login({email:manager.email,password});assert.equal(session.user.permissions['account.invite'],true);
 const policy=companyRolePermissions(one),roles=structuredClone(policy.roles);Object.assign(roles.manager,{'account.view':false,'account.users.manage':false,'account.invite':false});roles.agent['account.view']=true;
 saveCompanyRolePermissions(one,principal.id,{revision:policy.revision,roles});assert.equal(auth(session).user.permissions['account.invite'],false);assert.equal(auth(session).user.permissions['account.view'],false);assert.equal(companyRolePermissions(two).roles.manager['account.invite'],true);
 const agent=user({companyId:one,role:'agent'}),agentSession=login({email:agent.email,password});assert.equal(canUse(agentSession.user,'account.view'),true);assert.equal(canUse(agentSession.user,'account.users.manage'),false);assert.equal(canUse(agentSession.user,'account.invite'),false);
});

test('agents cannot receive account-write grants, including malformed legacy policy data',()=>{
 const id=company(),policy=companyRolePermissions(id),roles=structuredClone(policy.roles);roles.agent['account.invite']=true;assert.throws(()=>saveCompanyRolePermissions(id,principal.id,{revision:policy.revision,roles}),error=>error.statusCode===400);assert.equal(companyRolePermissions(id).revision,policy.revision);
 roles.agent['account.users.manage']=true;run('INSERT INTO settings(key,value) VALUES(?,?)',[`company-role-permissions:${id}`,JSON.stringify({revision:8,roles})]);const effective=effectivePermissions({role:'agent',companyId:id});assert.equal(effective['account.invite'],false);assert.equal(effective['account.users.manage'],false);assert.equal(canUse({role:'agent',permissions:{'account.invite':true}},'account.invite'),false);
});

test('root identity cannot be disabled, deleted, demoted, or edited by another actor through access guards',()=>{
 const staff=user({master:true,role:'admin'});for(const actor of [principalContext,context(staff),{user:{id:staff.id,isMaster:true,isPlatformOwner:true}}])denied(()=>assertCanManageAccess(actor,principal));denied(()=>assertCanManageAccess(context(staff),principal,{identity:true}));assert.doesNotThrow(()=>assertCanManageAccess(principalContext,principal,{identity:true}));
 const corrupted={...principal,is_master:0,is_active:0};denied(()=>assertCanManageAccess(context(staff),corrupted));
});

test('company1 can be archived from the portal without losing the independent primary identity',()=>{
 const companyOne=get('SELECT * FROM company_profiles WHERE id=1'),member=user({companyId:1,role:'admin',membership:'owner'}),session=login({email:principal.email,password:process.env.ADMIN_PASSWORD});
 deleteCompanyProfile(principalContext,1,{confirmation:companyOne.name});assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[member.id]).active_company_id,1);assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[principal.id]).active_company_id,null);assert.equal(auth(session,{'x-atenva-context':'platform'}).user.isPlatformOwner,true);assert.equal(login({email:principal.email,password:process.env.ADMIN_PASSWORD}).user.companyId,null);assert.ok(get('SELECT deleted_at FROM company_profiles WHERE id=1').deleted_at);restoreCompanyProfile(principalContext,1);assert.equal(get('SELECT deleted_at FROM company_profiles WHERE id=1').deleted_at,null);
});

test('startup initialization never grants company1 access to users whose previous company was archived',()=>{
 const tenant=company(),member=user({companyId:tenant,role:'admin',membership:'owner'}),removed=user({companyId:tenant,membership:null}),profile=get('SELECT name,slug FROM company_profiles WHERE id=?',[tenant]),session=login({email:member.email,password,companySlug:profile.slug});
 deleteCompanyProfile(principalContext,tenant,{confirmation:profile.name});for(const actor of [member,removed])assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[actor.id]).active_company_id,tenant);
 ensureAdminCredentials();
 // Reopen through the real startup module in another process, including its
 // legacy normalization, while retaining this test's independent connection.
 execFileSync(process.execPath,['--input-type=module','--eval',`const data=await import(${JSON.stringify(new URL('../src/db.js',import.meta.url).href)});data.closeDatabase();`],{env:process.env,timeout:10_000,stdio:'pipe'});
 for(const actor of [member,removed]){assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[actor.id]).active_company_id,tenant);assert.equal(get('SELECT COUNT(*) n FROM user_company_memberships WHERE user_id=? AND company_id=1',[actor.id]).n,0);}
 assert.equal(get('SELECT COUNT(*) n FROM user_company_memberships WHERE user_id=?',[member.id]).n,1);assert.equal(get('SELECT COUNT(*) n FROM user_company_memberships WHERE user_id=?',[removed.id]).n,0);assert.equal(auth(session),null);denied(()=>auth(session,{'x-atenva-company':profile.slug}));
 restoreCompanyProfile(principalContext,tenant);assert.equal(auth(session).user.companyId,tenant);assert.equal(auth(login({email:principal.email,password:process.env.ADMIN_PASSWORD}),{'x-atenva-context':'platform'}).user.companyId,null);
});

test('password recovery remains available for a platform identity with no company and grants no membership',()=>{
 const staff=user({master:true,role:'admin'});run("UPDATE company_profiles SET status='cancelled'");const before=get('SELECT COUNT(*) n FROM user_company_memberships WHERE user_id=?',[staff.id]).n;
 const prepared=preparePasswordRecovery({email:staff.email});assert.ok(prepared);assert.equal(prepared.company_id,null);assert.equal(finishPasswordRecovery(prepared,{sent:true,id:'synthetic-confirmed-recovery'}),true);const temporary={email:staff.email,temporaryPassword:prepared.temporaryPassword,companySlug:''};assert.equal(verifyPasswordRecovery(temporary),true);assert.deepEqual(completePasswordRecovery({...temporary,password:'RecoveredAuthority!2026'}),{completed:true});
 const session=login({email:staff.email,password:'RecoveredAuthority!2026'});assert.equal(session.user.companyId,null);assert.equal(session.user.isPlatformAdmin,true);assert.equal(get('SELECT COUNT(*) n FROM user_company_memberships WHERE user_id=?',[staff.id]).n,before);
});
