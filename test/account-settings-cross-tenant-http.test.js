import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'account-settings-http-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'fixture.sqlite'),NODE_ENV:'test',VERCEL:'1',SESSION_SECRET:'synthetic-account-settings-http-secret',ADMIN_EMAIL:'principal@account-http.test',ADMIN_PASSWORD:'AccountFixture!2026',PLATFORM_PRIMARY_ADMIN_EMAIL:'principal@account-http.test',BOOTSTRAP_MASTER_EMAILS:'',WHATSAPP_SIMULATE:'true',TRUST_PROXY:'true',ATENVA_SNAPSHOT_PROVIDER:'',ORACLE_SNAPSHOT_URL:'',ORACLE_SNAPSHOT_KEY:'',SUPABASE_DELTA_URL:'',SUPABASE_SNAPSHOT_URL:'',SNAPSHOT_SYNC_KEY:'',SUPABASE_ANON_KEY:'',RESEND_API_KEY:'re_synthetic_account_settings_only'});
const actualFetch=globalThis.fetch,mails=[];
const originalError=console.error;
console.error=(error,...args)=>{if(error?.statusCode>=400&&error.statusCode<500)return;originalError(error,...args);};
globalThis.fetch=async(input,options={})=>{
 assert.equal(String(input),'https://api.resend.com/emails','no real provider or production request is permitted');
 assert.equal(options.method,'POST');mails.push(JSON.parse(options.body));return Response.json({id:`synthetic-account-mail-${mails.length}`});
};
const {default:handler}=await import('../server.js');
const {run,get,all,closeDatabase,ensureCompanyPipelines}=await import('../src/db.js');
const {hashPassword,verifyPassword}=await import('../src/auth.js');
const server=createServer(handler);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;process.env.PUBLIC_URL=base;
const password='AccountFixture!2026';let ipSerial=0;
function company(name,slug){const id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[name,slug]).lastInsertRowid);ensureCompanyPipelines(id);return{id,name,slug};}
function person(name,email,role,company,membershipRole=role,master=false){
 const id=Number(run('INSERT INTO users(name,email,password_hash,role,is_master,is_active,active_company_id) VALUES(?,?,?,?,?,1,?)',[name,email,hashPassword(password),role,master?1:0,company?.id||null]).lastInsertRowid);
 if(company)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,1)',[company.id,id,membershipRole]);
 return{id,name,email,role,company};
}
const a=company('Aurora HTTP','account-http-aurora'),b=company('Boreal HTTP Reserved','account-http-boreal'),soleCompany=company('Sole owner HTTP','account-http-sole');
const principal={id:get('SELECT id FROM users WHERE email=?',[process.env.ADMIN_EMAIL]).id,email:process.env.ADMIN_EMAIL};
run('UPDATE users SET active_company_id=NULL WHERE id=?',[principal.id]);run('DELETE FROM user_company_memberships WHERE user_id=?',[principal.id]);
const support=person('Platform Support HTTP','support@account-http.test','admin',null,'admin',true),admin=person('Aurora Admin HTTP','admin@account-http.test','admin',a,'owner'),manager=person('Aurora Manager HTTP','manager@account-http.test','manager',a),agent=person('Aurora Attendant HTTP','agent@account-http.test','agent',a),foreign=person('Boreal Admin HTTP','foreign@account-http.test','admin',b,'owner'),existing=person('Existing Boreal identity','existing@account-http.test','agent',b),sole=person('Sole administrator HTTP','sole@account-http.test','admin',soleCompany,'owner');
after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));globalThis.fetch=actualFetch;console.error=originalError;closeDatabase();rmSync(folder,{recursive:true,force:true});});
async function request(path,{method='GET',body,actor,company=actor?.company,platform=actor?.platform}={}){
 const headers={origin:base,'content-type':'application/json','x-forwarded-for':`192.0.2.${++ipSerial%250+1}`};
 if(actor){headers.cookie=actor.cookie;headers['x-csrf-token']=actor.csrfToken;}
 if(company)headers['x-atenva-company']=company.slug;
 if(platform)headers['x-atenva-context']='platform';
 const response=await actualFetch(base+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
 return {status:response.status,data:await response.json(),headers:response.headers};
}
async function signed(person){
 const result=await request('/api/auth/login',{method:'POST',body:{email:person.email,password,...(person.company?{company_slug:person.company.slug}:{})}});
 assert.equal(result.status,200);assert.equal(result.data.user.id,person.id);
 return {...person,user:result.data.user,cookie:result.headers.get('set-cookie').split(';')[0],csrfToken:result.data.csrfToken,platform:!person.company};
}
async function call(actor,method,path,body,status=200,options={}){const result=await request(path,{actor,method,body,...options});assert.equal(result.status,status,`${method} ${path}: ${result.data.error||result.status}`);return result.data;}
let sessions;
async function actors(){return sessions||=Promise.all([principal,support,admin,manager,agent,foreign].map(signed)).then(([root,support,admin,manager,agent,foreign])=>({root,support,admin,manager,agent,foreign}));}
const token=invitation=>new URL(invitation.invite_url).searchParams.get('invite');

test('real tenant sessions scope account capabilities, users and invitations; default manager works and attendant is denied',async()=>{
 const s=await actors();
 for(const who of [s.admin,s.manager]){
  const workspace=await call(who,'GET','/api/administration/workspace');
  assert.equal(workspace.company_id,a.id);assert.deepEqual(workspace.companies.map(item=>item.id),[a.id]);
  assert.equal(workspace.capabilities.view_settings,true);assert.equal(workspace.capabilities.manage_team,true);assert.equal(workspace.capabilities.invite,true);
  assert.equal(workspace.capabilities.edit_profile,who===s.admin);assert.equal(workspace.capabilities.manage_permissions,who===s.admin);
  const team=await call(who,'GET','/api/users');
  assert.ok(team.some(item=>item.id===admin.id));assert.ok(team.some(item=>item.id===agent.id));
  for(const row of team){assert.equal(row.company_id,a.id);assert.notEqual(row.id,foreign.id);assert.notEqual(row.id,support.id);assert.notEqual(row.id,principal.id);}
  assert.deepEqual(await call(who,'GET','/api/invitations'),[]);
 }
 for(const path of ['/api/administration/workspace','/api/invitations','/api/company/role-permissions','/api/platform/workspace','/api/platform/users'])await call(s.agent,'GET',path,undefined,403);
 // The same endpoint supplies responsible-person selectors outside settings;
 // a non-administrative reader still gets only its own active company team.
 const assignmentTeam=await call(s.agent,'GET','/api/users');
 assert.ok(assignmentTeam.length>0);
 for(const row of assignmentTeam){assert.equal(row.company_id,a.id);assert.equal(row.can_manage_access,false);assert.equal(row.can_edit_role,false);assert.equal(row.can_edit_identity,false);}
 await call(s.admin,'GET','/api/platform/workspace',undefined,403);
 await call(s.admin,'GET','/api/users',undefined,403,{company:b});
 await call(s.admin,'POST','/api/users',{name:'Forbidden direct access',email:'direct@account-http.test',password,role:'agent',company_id:a.id},403);
});

test('tenant administrator can delegate and revoke settings immediately, while read-only access never grants mutation or matrix writes',async()=>{
 const s=await actors(),matrix=await call(s.admin,'GET','/api/company/role-permissions');
 matrix.roles.agent['account.view']=true;
 for(const key of ['account.view','account.users.manage','account.invite'])matrix.roles.manager[key]=false;
 await call(s.admin,'PUT','/api/company/role-permissions',matrix);
 const readonly=await call(s.agent,'GET','/api/administration/workspace');
 assert.equal(readonly.capabilities.view_settings,true);assert.equal(readonly.capabilities.edit_profile,false);assert.equal(readonly.capabilities.manage_team,false);assert.equal(readonly.capabilities.invite,false);assert.equal(readonly.capabilities.manage_permissions,false);
 const fresh=await call(s.agent,'GET','/api/company/role-permissions');
 await call(s.agent,'PUT','/api/company/role-permissions',fresh,403);
 await call(s.manager,'GET','/api/administration/workspace',undefined,403);
 await call(s.manager,'PATCH',`/api/users/${agent.id}`,{role:'manager'},403);
 await call(s.manager,'POST','/api/invitations',{name:'Manager no longer allowed',email:'revoked@account-http.test',role:'agent',company_id:a.id},403);
 await call(s.agent,'PATCH',`/api/users/${manager.id}`,{role:'agent'},403);
 await call(s.agent,'POST','/api/invitations',{name:'Attendant forged invite',email:'agent-invite@account-http.test',role:'agent',company_id:a.id},403);
 await call(s.agent,'PATCH','/api/company/profile',{name:'Forged branding'},403);
 const restored=await call(s.admin,'GET','/api/company/role-permissions');
 for(const key of ['account.view','account.users.manage','account.invite'])restored.roles.manager[key]=true;
 await call(s.admin,'PUT','/api/company/role-permissions',restored);
 assert.equal((await call(s.manager,'GET','/api/administration/workspace')).capabilities.manage_team,true);
 await call(s.manager,'PATCH',`/api/users/${agent.id}`,{is_active:0});
 assert.equal(get('SELECT is_active FROM user_company_memberships WHERE company_id=? AND user_id=?',[a.id,agent.id]).is_active,0);
 await call(s.manager,'PATCH',`/api/users/${agent.id}`,{is_active:1});
 await call(s.manager,'PATCH',`/api/users/${admin.id}`,{role:'agent'},403);
 await call(s.manager,'PATCH',`/api/users/${agent.id}`,{role:'admin'},403);
 await call(s.manager,'PATCH',`/api/users/${foreign.id}`,{is_active:0},404);
});

test('invitations carry full name, email and only their organization; recipient defines the password and cannot forge role or company on acceptance',async()=>{
 const s=await actors(),email='new-recipient@account-http.test',name='New Recipient Full Name';
 await call(s.admin,'POST','/api/invitations',{name,email,role:'agent',company_id:b.id},403);
 await call(s.manager,'POST','/api/invitations',{name,email,role:'admin',company_id:a.id},403);
 const invite=await call(s.admin,'POST','/api/invitations',{name,email,role:'agent',company_id:a.id});
 assert.equal(invite.name,name);assert.equal(invite.company_id,a.id);assert.equal(invite.email,email);assert.equal(invite.email_sent,true);
 assert.equal(get('SELECT id FROM users WHERE email=?',[email]),undefined,'inviter does not establish a password or usable account');
 assert.deepEqual(mails.at(-1).to,[email]);assert.ok(mails.at(-1).text.includes(invite.invite_url));assert.equal(mails.at(-1).text.includes(password),false);
 const publicInfo=await request(`/api/invitations/${token(invite)}`);assert.equal(publicInfo.status,200);assert.equal(publicInfo.data.name,name);assert.equal(publicInfo.data.company_name,a.name);
 const chosen='RecipientOwnSecret!2026',accepted=await request(`/api/invitations/${token(invite)}/accept`,{method:'POST',body:{name,password:chosen,company_id:b.id,role:'admin'}});
 assert.equal(accepted.status,200);
 const user=get('SELECT * FROM users WHERE email=?',[email]);assert.equal(verifyPassword(chosen,user.password_hash),true);assert.equal(user.is_master,0);
 assert.deepEqual(all('SELECT company_id,role FROM user_company_memberships WHERE user_id=?',[user.id]).map(row=>({...row})),[{company_id:a.id,role:'agent'}]);
 assert.equal((await request('/api/auth/login',{method:'POST',body:{email,password:chosen,company_slug:b.slug}})).status,403);
 const ownLogin=await request('/api/auth/login',{method:'POST',body:{email,password:chosen,company_slug:a.slug}});assert.equal(ownLogin.status,200);assert.equal(ownLogin.data.user.companyId,a.id);assert.equal(ownLogin.data.user.role,'agent');
 const foreignInvites=await call(s.foreign,'GET','/api/invitations');assert.equal(foreignInvites.some(item=>item.id===invite.id),false);
});

test('an existing other-company identity must prove its current password and keeps its original identity and memberships',async()=>{
 const s=await actors(),before=get('SELECT name,password_hash FROM users WHERE id=?',[existing.id]);
 const invite=await call(s.admin,'POST','/api/invitations',{name:'Inviter supplied different name',email:existing.email,role:'agent',company_id:a.id});
 const publicInfo=await request(`/api/invitations/${token(invite)}`);assert.equal(publicInfo.data.existing_account,true);assert.equal(publicInfo.data.name,before.name);
 const denied=await request(`/api/invitations/${token(invite)}/accept`,{method:'POST',body:{name:'Forged new identity',password:'DifferentPassword!2026'}});
 assert.ok([400,401].includes(denied.status));assert.equal(get('SELECT role FROM user_company_memberships WHERE company_id=? AND user_id=?',[a.id,existing.id]),undefined);
 const accepted=await request(`/api/invitations/${token(invite)}/accept`,{method:'POST',body:{name:before.name,password}});assert.equal(accepted.status,200);
 assert.deepEqual({...get('SELECT name,password_hash FROM users WHERE id=?',[existing.id])},{...before});
 assert.deepEqual(all('SELECT company_id,role FROM user_company_memberships WHERE user_id=? ORDER BY company_id',[existing.id]).map(row=>({...row})),[{company_id:a.id,role:'agent'},{company_id:b.id,role:'agent'}]);
});

test('platform principal and support work without an organization, and explicit platform projection stays neutral after tenant activation',async()=>{
 const s=await actors();
 for(const who of[s.root,s.support]){
  assert.equal(who.user.companyId,null);assert.equal(who.user.isPlatformAdmin,true);
  const workspace=await call(who,'GET','/api/platform/workspace');assert.equal(workspace.platform.title,'Administração Atenva');assert.equal(workspace.capabilities.manage_staff,who===s.root);
  assert.ok(workspace.companies.some(item=>item.id===a.id));assert.ok(workspace.companies.some(item=>item.id===b.id));
  const me=await call(who,'GET','/api/auth/me');assert.equal(me.user.companyId,null);
  await call(who,'GET','/api/administration/workspace',undefined,403);
 }
 await call(s.support,'POST',`/api/platform/companies/${a.id}/activate`,{});
 assert.equal(get('SELECT active_company_id FROM users WHERE id=?',[support.id]).active_company_id,a.id);
 assert.equal((await call(s.support,'GET','/api/auth/me')).user.companyId,null,'explicit portal header wins over another tab active company');
 assert.equal((await call(s.support,'GET','/api/platform/workspace')).platform.title,'Administração Atenva');
 await call(s.agent,'GET','/api/platform/workspace',undefined,403,{platform:true,company:null});
 await call(s.support,'PATCH',`/api/platform/users/${principal.id}`,{name:'Forbidden root rename'},403);
 await call(s.admin,'PATCH',`/api/platform/users/${support.id}`,{name:'Forbidden support rename'},403);
});

test('protected platform identity and final tenant administrator survive rejected changes; confirmed profile deletion affects only that profile',async()=>{
 const s=await actors(),principalBefore={...get('SELECT name,email,is_active,is_master FROM users WHERE id=?',[principal.id])};
 await call(s.root,'DELETE',`/api/platform/users/${principal.id}`,{},403);
 assert.deepEqual({...get('SELECT name,email,is_active,is_master FROM users WHERE id=?',[principal.id])},principalBefore);
 const scoped={...s.support,platform:false,company:soleCompany};
 for(const [method,body]of[['PATCH',{role:'agent'}],['PATCH',{is_active:0}],['DELETE',{}]])await call(scoped,method,`/api/users/${sole.id}`,body,409);
 assert.deepEqual({...get('SELECT role,is_active FROM user_company_memberships WHERE company_id=? AND user_id=?',[soleCompany.id,sole.id])},{role:'owner',is_active:1});
 const before=await call(s.root,'GET','/api/platform/workspace');
 await call(s.root,'DELETE',`/api/companies/${soleCompany.id}`,{confirmation:'wrong name'},400);
 assert.equal((await call(s.root,'GET','/api/platform/workspace')).metrics.companies,before.metrics.companies);
 const result=await call(s.root,'DELETE',`/api/companies/${soleCompany.id}`,{confirmation:soleCompany.name});assert.equal(result.deleted,true);assert.equal(result.recoverable,true);
 const after=await call(s.root,'GET','/api/platform/workspace');assert.equal(after.metrics.companies,before.metrics.companies-1);assert.ok(after.deleted_companies.some(item=>item.id===soleCompany.id));assert.ok(after.companies.some(item=>item.id===a.id));assert.ok(after.companies.some(item=>item.id===b.id));
 assert.equal(get('SELECT deleted_at FROM company_profiles WHERE id=?',[a.id]).deleted_at,null);assert.equal(get('SELECT is_active FROM users WHERE id=?',[principal.id]).is_active,1);
 assert.equal((await call(s.root,'GET','/api/auth/me')).user.companyId,null);
});

test('platform support can provision a scoped trial/direct access and reset a customer password, while only principal can reset staff',async()=>{
 const s=await actors(),mailCount=mails.length;
 const provisioned=await call(s.support,'POST','/api/clients',{name:'Platform provisioned trial HTTP',admin_name:'Trial Owner HTTP',admin_email:'trial-owner@account-http.test',admin_password:'TrialOwnerOwn!2026',status:'trial',plan:'starter',max_users:3});
 assert.equal(provisioned.company.status,'trial');assert.equal(provisioned.company.plan,'starter');assert.ok(Date.parse(provisioned.company.trial_ends_at)>Date.now());
 assert.equal(mails.length,mailCount,'explicit direct access does not send an invitation');
 const updated=await call(s.support,'PATCH',`/api/companies/${provisioned.company.id}`,{status:'active',plan:'scale',max_users:30,trial_ends_at:null});
 assert.equal(updated.status,'active');assert.equal(updated.plan,'scale');assert.equal(updated.max_users,30);assert.equal(updated.trial_ends_at,null);
 await call(s.admin,'PATCH',`/api/companies/${provisioned.company.id}`,{status:'cancelled'},403);
 const direct=await call(s.support,'POST','/api/users',{name:'Direct Trial Attendant HTTP',email:'direct-trial@account-http.test',password:'DirectAccess!2026',role:'agent',company_id:provisioned.company.id});
 assert.equal(get('SELECT is_master FROM users WHERE id=?',[direct.id]).is_master,0);
 assert.deepEqual(all('SELECT company_id,role FROM user_company_memberships WHERE user_id=?',[direct.id]).map(row=>({...row})),[{company_id:provisioned.company.id,role:'agent'}]);
 const memberships=all('SELECT company_id,role,is_active FROM user_company_memberships WHERE user_id=? ORDER BY company_id',[agent.id]);
 await call(s.support,'PATCH',`/api/platform/users/${agent.id}`,{password:'ChangedCustomer!2026'});
 await call(s.agent,'GET','/api/auth/me',undefined,401);
 assert.deepEqual(all('SELECT company_id,role,is_active FROM user_company_memberships WHERE user_id=? ORDER BY company_id',[agent.id]),memberships);
 assert.equal((await request('/api/auth/login',{method:'POST',body:{email:agent.email,password:'ChangedCustomer!2026',company_slug:a.slug}})).status,200);
 await call(s.support,'PATCH',`/api/platform/users/${support.id}`,{password:'ForbiddenStaff!2026'},403);
 await call(s.root,'PATCH',`/api/platform/users/${support.id}`,{password:'ChangedStaff!2026'});
 await call(s.support,'GET','/api/auth/me',undefined,401);
 const staffLogin=await request('/api/auth/login',{method:'POST',body:{email:support.email,password:'ChangedStaff!2026'}});
 assert.equal(staffLogin.status,200);assert.equal(staffLogin.data.user.companyId,null);assert.equal(staffLogin.data.user.isPlatformAdmin,true);
});
