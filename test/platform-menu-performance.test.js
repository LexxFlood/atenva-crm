import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

let folder,db,run,get,all,transaction,routeApi,companyTeam,accountCapabilities,companyTeamFlags,companyWorkspace,platformWorkspace,companyRolePermissions;
let company,foreign,master,manager,employee,shared,inactive,foreignOnly,fetchBefore;
const context=(id,role,companyId=company,extra={})=>({user:{id,role,companyRole:role,companyId,...extra}});
const readTeam=actor=>routeApi({method:'GET'},null,new URL('http://fixture/api/users'),{},actor);
before(async()=>{
 folder=mkdtempSync(join(tmpdir(),'platform-menu-performance-'));
 process.env.DATABASE_PATH=join(folder,'db.sqlite');
 process.env.NODE_ENV='test';
 process.env.PLATFORM_PRIMARY_ADMIN_EMAIL='menu-owner@example.invalid';
 for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_SNAPSHOT_KEY'])delete process.env[key];
 fetchBefore=globalThis.fetch;
 globalThis.fetch=async()=>{throw Error('External network is forbidden in this fixture');};
 ({db,run,get,all,transaction}=await import('../src/db.js'));
 ({routeApi}=await import('../src/api.js'));
 ({companyTeam}=await import('../src/platform-administration.js'));
 ({accountCapabilities,companyTeamFlags,companyWorkspace,platformWorkspace}=await import('../src/platform-workspace.js'));
 ({companyRolePermissions}=await import('../src/role-permissions.js'));
 transaction(()=>{
  company=Number(run("INSERT INTO company_profiles(name,slug,status,max_users) VALUES('Menu tenant','menu-performance-tenant','active',1000)").lastInsertRowid);
  foreign=Number(run("INSERT INTO company_profiles(name,slug,status,max_users) VALUES('Foreign tenant','menu-performance-foreign','active',1000)").lastInsertRowid);
  master=Number(run("INSERT INTO users(name,email,role,is_master,active_company_id) VALUES('Platform owner','menu-owner@example.invalid','admin',1,?)",[company]).lastInsertRowid);
  manager=Number(run("INSERT INTO users(name,email,role,active_company_id) VALUES('Manager','menu-manager@example.invalid','manager',?)",[company]).lastInsertRowid);
  run("INSERT INTO user_company_memberships(company_id,user_id,role) VALUES(?,?,'manager')",[company,manager]);
  for(let index=0;index<500;index++){
   const id=Number(run("INSERT INTO users(name,email,role,active_company_id) VALUES(?,?,'agent',?)",['Member '+index,'menu-member-'+index+'@example.invalid',company]).lastInsertRowid);
   run("INSERT INTO user_company_memberships(company_id,user_id,role) VALUES(?,?,'agent')",[company,id]);
   if(index===0)employee=id;
   if(index===1)shared=id;
  }
  run("INSERT INTO user_company_memberships(company_id,user_id,role) VALUES(?,?,'agent')",[foreign,shared]);
  inactive=Number(run("INSERT INTO users(name,email,role,active_company_id) VALUES('Inactive membership','menu-inactive@example.invalid','agent',?)",[company]).lastInsertRowid);
  run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',0)",[company,inactive]);
  foreignOnly=Number(run("INSERT INTO users(name,email,role,active_company_id) VALUES('Foreign member','menu-foreign@example.invalid','agent',?)",[foreign]).lastInsertRowid);
  run("INSERT INTO user_company_memberships(company_id,user_id,role) VALUES(?,?,'agent')",[foreign,foreignOnly]);
 });
});
after(()=>{
 db?.close();
 if(folder)rmSync(folder,{recursive:true,force:true});
 if(fetchBefore)globalThis.fetch=fetchBefore;
});
async function observeReads(callback){
 const prototype=Object.getPrototypeOf(db.prepare('SELECT 1')),original=prototype.get,reads=[];
 prototype.get=function(...args){reads.push({sql:this.sourceSQL,args});return original.apply(this,args);};
 try{return {value:await callback(),reads};}finally{prototype.get=original;}
}
const permissionRead=read=>read.sql==='SELECT value FROM settings WHERE key=?'&&read.args[0]==='company-role-permissions:'+company;
const actorRead=read=>read.sql==='SELECT * FROM users WHERE id=? AND is_active=1'&&Number(read.args[0])===master;

test('the actual team endpoint resolves actor capabilities once for a large roster and preserves every row permission',async t=>{
 const actor=context(manager,'manager');
 const expected=companyTeam(company,accountCapabilities(actor).manage_team).map(user=>companyTeamFlags(actor,user));
 const measured=await observeReads(()=>readTeam(actor));
 assert.deepEqual(measured.value,expected);
 assert.equal(measured.value.length,502);
 assert.equal(measured.reads.filter(permissionRead).length,1,'Role settings must be read once per request, not once per member');
 assert.ok(measured.value.find(row=>row.id===employee).can_manage_access);
 assert.equal(measured.value.find(row=>row.id===shared).can_edit_identity,false,'A shared identity remains protected');
 assert.equal(measured.value.find(row=>row.id===manager).can_manage_access,false,'The actor cannot edit their own access');
 assert.ok(measured.value.every(row=>row.company_id===company));
 assert.equal(measured.value.some(row=>row.id===foreignOnly),false);
 const platformActor=context(master,'owner',company,{isMaster:true,isPlatformAdmin:true,email:'menu-owner@example.invalid'});
 const platform=await observeReads(()=>readTeam(platformActor));
 assert.ok(platform.reads.filter(actorRead).length<=6,'Fresh actor checks must stay bounded independently of roster size');
 assert.equal(platform.value.some(row=>row.id===foreignOnly),false);
 t.diagnostic(JSON.stringify({members:measured.value.length,managerPermissionReads:measured.reads.filter(permissionRead).length,platformActorReads:platform.reads.filter(actorRead).length}));
});

test('the next request sees permission revocation and restoration immediately without a cached capability',async()=>{
 const actor=context(manager,'manager'),key='company-role-permissions:'+company,policy=companyRolePermissions(company);
 const setManage=allowed=>{
  policy.roles.manager['account.users.manage']=allowed;
  run('INSERT INTO settings(key,value,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',[key,JSON.stringify(policy)]);
 };
 try{
  setManage(false);
  const revoked=await observeReads(()=>readTeam(actor));
  assert.equal(revoked.reads.filter(permissionRead).length,1);
  assert.ok(revoked.value.every(row=>!row.can_manage_access&&!row.can_edit_role&&!row.can_edit_identity));
  assert.equal(revoked.value.some(row=>row.id===inactive),false);
  assert.equal(revoked.value.some(row=>row.id===foreignOnly),false);
  setManage(true);
  const restored=await observeReads(()=>readTeam(actor));
  assert.equal(restored.reads.filter(permissionRead).length,1);
  assert.equal(restored.value.find(row=>row.id===employee).can_manage_access,true);
  assert.ok(restored.value.some(row=>row.id===inactive));
  assert.equal(companyTeamFlags(actor,{id:manager,company_role:'manager',identity_editable:1}).can_manage_access,false,'Existing two-argument callers retain the self-edit guard');
 }finally{run('DELETE FROM settings WHERE key=?',[key]);}
});

test('pending invitation counts use the scoped partial index while accepted, revoked, expired and global invitations remain excluded',()=>{
 transaction(()=>{
  const invitation=(tenant,suffix,{expires='2099-01-01',accepted=null,revoked=null}={})=>run('INSERT INTO user_invitations(company_id,email,role,token_hash,invited_by,expires_at,accepted_at,revoked_at) VALUES(?,?,\'agent\',?,?,?,?,?)',[tenant,'invitation-'+suffix+'@example.invalid','menu-invite-'+suffix,master,expires,accepted,revoked]);
  invitation(company,'pending-a');invitation(company,'pending-b');
  invitation(company,'expired',{expires:'2000-01-01'});
  invitation(company,'accepted',{accepted:'2026-01-01'});
  invitation(company,'revoked',{revoked:'2026-01-01'});
  invitation(null,'global');
  for(let index=0;index<3000;index++)invitation(foreign,'foreign-'+index);
 });
 const account=companyWorkspace(context(manager,'manager'));
 assert.equal(account.company.pending_invite_count,2);
 assert.deepEqual(account.companies.map(row=>row.id),[company]);
 const platform=platformWorkspace(context(master,'owner',company,{isMaster:true,isPlatformAdmin:true,email:'menu-owner@example.invalid'}));
 assert.equal(platform.companies.find(row=>row.id===company).pending_invite_count,2);
 assert.equal(platform.companies.find(row=>row.id===foreign).pending_invite_count,3000);
 const plan=all("EXPLAIN QUERY PLAN SELECT count(*) FROM user_invitations i WHERE i.company_id=? AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at>?",[company,'2026-01-01']).map(row=>row.detail).join('\n');
 assert.match(plan,/SEARCH i USING (?:COVERING )?INDEX idx_user_invitations_pending_company_expiry/);
 assert.doesNotMatch(plan,/SCAN i(?:\s|$)/);
});

