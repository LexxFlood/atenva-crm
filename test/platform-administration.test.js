import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-platform-access-'));process.env.DATABASE_PATH=join(folder,'test.db');process.env.WHATSAPP_SIMULATE='true';process.env.PLATFORM_PRIMARY_ADMIN_EMAIL='daniel@access.test';
const {db,run,get}=await import('../src/db.js');const {hashPassword,login,authenticate}=await import('../src/auth.js');const {routeApi}=await import('../src/api.js');
const company=name=>Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[name,name]).lastInsertRowid);
const home=company('produtora'),customer=company('cliente');
function user(name,master,companyId){const id=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES (?,?,?,'admin',1,?,?)",[name,`${name}@access.test`,hashPassword('AcessoSeguro123'),master?1:0,companyId]).lastInsertRowid);for(const team of [home,customer])run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'owner',1)",[team,id]);return id;}
const personal=user('Daniel',true,customer),partner=user('Parceiros',true,home),operations=user('Operacao',true,home),admin=user('Cliente',false,customer);
const context=(id,companyId,isMaster)=>({user:{id,companyId,isMaster,role:'admin'}});const master=context(personal,customer,true),client=context(admin,customer,false);
const call=(method,path,body={},ctx=master)=>routeApi({method,headers:{host:'atenva.test'}},null,new URL(`https://atenva.test${path}`),body,ctx);
test('global operators remain in platform administration and never appear in organization teams through a legacy visibility setting',async()=>{
 await call('PATCH',`/api/platform/users/${partner}`,{team_company_id:home});await call('PATCH',`/api/platform/users/${operations}`,{team_company_id:home});
 assert.equal(get('SELECT value FROM settings WHERE key=?',[`platform-admin-team:${personal}`]),undefined);
 run('UPDATE users SET active_company_id=? WHERE id IN (?,?)',[customer,partner,operations]);
 assert.deepEqual((await call('GET','/api/users',{},client)).map(u=>u.id),[admin]);
 const ownTeam=await call('GET','/api/users?scope=team',{},context(personal,home,true));assert.ok(!ownTeam.some(u=>u.id===partner));assert.ok(!ownTeam.some(u=>u.id===operations));assert.ok(!ownTeam.some(u=>u.id===personal));
 const operators=await call('GET','/api/platform/users');assert.equal(operators.find(u=>u.id===partner).team_company_id,home);assert.equal(operators.find(u=>u.id===partner).company_name,'produtora');assert.equal(operators.find(u=>u.id===personal).team_company_id,null);assert.equal(operators.find(u=>u.id===personal).company_name,null);
 const session=login({email:'Parceiros@access.test',password:'AcessoSeguro123',ip:'fixture'});assert.equal(session.user.isMaster,true);const auth=authenticate({headers:{cookie:session.cookie.split(';')[0],'x-atenva-company':'cliente'}});assert.equal(auth.user.companyId,customer);assert.equal(auth.user.isMaster,true);
});
test('tenant administrators cannot enumerate operators, change their visibility or identity, or grant global access',async()=>{
 await assert.rejects(()=>call('GET','/api/platform/users',{},client),e=>e.statusCode===403);
 await assert.rejects(()=>call('PATCH',`/api/platform/users/${partner}`,{team_company_id:customer},client),e=>e.statusCode===403);
 await assert.rejects(()=>call('PATCH',`/api/platform/users/${partner}`,{email:'stolen@access.test'},client),e=>e.statusCode===403);
 await assert.rejects(()=>call('PATCH',`/api/platform/users/${admin}`,{team_company_id:home}),e=>e.statusCode===400);assert.equal(get('SELECT is_master FROM users WHERE id=?',[admin]).is_master,0);
 await assert.rejects(()=>call('PATCH',`/api/platform/users/${partner}`,{team_company_id:9999}),e=>e.statusCode===400);
});
test('global identity edits preserve passwords and permissions, revoke old sessions and keep an audit trail',async()=>{
 const session=login({email:'Operacao@access.test',password:'AcessoSeguro123',ip:'fixture'});const before=get('SELECT password_hash FROM users WHERE id=?',[operations]).password_hash;
 await assert.rejects(()=>call('PATCH',`/api/platform/users/${operations}`,{email:'Daniel@access.test'}),e=>e.statusCode===409);
 await call('PATCH',`/api/platform/users/${operations}`,{name:'Operação Nova',email:'operacao-nova@access.test'});
 assert.equal(get('SELECT password_hash FROM users WHERE id=?',[operations]).password_hash,before);assert.equal(authenticate({headers:{cookie:session.cookie.split(';')[0]}}),null);
 assert.equal(login({email:'operacao-nova@access.test',password:'AcessoSeguro123',ip:'fixture'}).user.isMaster,true);
 assert.ok(get("SELECT id FROM security_events WHERE event_type='platform_user_updated' AND json_extract(details,'$.target_user_id')=?",[operations]));
});
test('sessions and access rows distinguish General Administrator from operational global accounts',async()=>{
 const principal=login({email:'Daniel@access.test',password:'AcessoSeguro123',ip:'roles'});
 assert.equal(principal.user.isGeneralAdmin,true);assert.equal(principal.user.isOnboardingManager,false);assert.equal(principal.user.platformRole,'platform_owner');
 const operator=login({email:'Parceiros@access.test',password:'AcessoSeguro123',ip:'roles'});
 assert.equal(operator.user.isGeneralAdmin,false);assert.equal(operator.user.isOnboardingManager,true);
 const rows=await call('GET','/api/platform/users',{},context(partner,home,true));
 assert.equal(rows.find(u=>u.id===personal).platform_role,'general_admin');assert.equal(rows.find(u=>u.id===personal).can_edit_identity,false);
 assert.equal(rows.find(u=>u.id===operations).can_manage_access,false);assert.equal(rows.find(u=>u.id===admin).can_manage_access,true);
 const previous=process.env.PLATFORM_PRIMARY_ADMIN_EMAIL;
 process.env.PLATFORM_PRIMARY_ADMIN_EMAIL='cliente@access.test';
 try{assert.equal(login({email:'Cliente@access.test',password:'AcessoSeguro123',ip:'roles'}).user.isGeneralAdmin,false);}finally{process.env.PLATFORM_PRIMARY_ADMIN_EMAIL=previous;}
});
test('principal and other operators are protected from lower roles, including forged flags and email reassignment',async()=>{
 const operator=context(partner,home,true);operator.user.isGeneralAdmin=true;
 for(const target of [personal,operations]){
  await assert.rejects(()=>call('PATCH',`/api/platform/users/${target}`,{name:'Alterado'},operator),e=>e.statusCode===403);
  await assert.rejects(()=>call('PATCH',`/api/platform/users/${target}`,{team_company_id:customer},operator),e=>e.statusCode===403);
  await assert.rejects(()=>call('PATCH',`/api/users/${target}`,{is_active:false},operator),e=>e.statusCode===403);
  await assert.rejects(()=>call('DELETE',`/api/users/${target}`,{},operator),e=>e.statusCode===403);
 }
 await assert.rejects(()=>call('POST','/api/platform/invitations',{name:'Invited Operator',email:'unapproved@access.test',role:'master'},operator),e=>e.statusCode===403);
 await assert.rejects(()=>call('POST','/api/users',{name:'Unapproved',email:'unapproved@access.test',password:'AcessoSeguro123',role:'master'},operator),e=>e.statusCode===403);
 await assert.rejects(()=>call('PATCH',`/api/platform/users/${partner}`,{email:'daniel@access.test'},operator),e=>e.statusCode===403);
 const renamed=await call('PATCH',`/api/platform/users/${personal}`,{email:'another@access.test',password:''});assert.equal(renamed.reauthenticate_required,true);assert.equal(login({email:renamed.email,password:'AcessoSeguro123',ip:'renamed-owner'}).user.isPlatformOwner,true);await call('PATCH',`/api/platform/users/${personal}`,{email:'daniel@access.test'});
 await assert.rejects(()=>call('DELETE',`/api/users/${personal}`,{},context(operations,home,true)),e=>e.statusCode===403);
 await call('PATCH',`/api/platform/users/${personal}`,{name:'Tiago Principal'});
 assert.equal(get('SELECT name FROM users WHERE id=?',[personal]).name,'Tiago Principal');
 assert.equal(get('SELECT is_active FROM users WHERE id=?',[personal]).is_active,1);
});
test('General Administrator manages global accounts while Onboarding Manager can still provision company administrators',async()=>{
 const global=await call('POST','/api/users',{name:'Novo Operador',email:'novo-operador@access.test',password:'AcessoSeguro123',role:'master',company_id:home});
 assert.equal(get('SELECT is_master FROM users WHERE id=?',[global.id]).is_master,1);
 await call('PATCH',`/api/platform/users/${global.id}`,{is_active:false});
 assert.equal(get('SELECT is_active FROM users WHERE id=?',[global.id]).is_active,0);
 await call('DELETE',`/api/platform/users/${global.id}`);
 assert.equal(get('SELECT id FROM users WHERE id=?',[global.id]),undefined);
 const tenant=await call('POST','/api/users',{name:'Equipe Local',email:'equipe-local@access.test',password:'AcessoSeguro123',role:'admin',company_id:customer},context(partner,home,true));
 assert.equal(get('SELECT is_master FROM users WHERE id=?',[tenant.id]).is_master,0);
 const session=login({email:'equipe-local@access.test',password:'AcessoSeguro123',ip:'tenant'});assert.equal(session.user.isMaster,false);assert.equal(session.user.companyId,customer);
});
test('company identity editing stays scoped, preserves credentials and revokes sessions after email change',async()=>{
 const id=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,active_company_id) VALUES ('Equipe','edicao@access.test',?,'agent',1,?)",[hashPassword('AcessoSeguro123'),customer]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[customer,id]);
 const session=login({email:'edicao@access.test',password:'AcessoSeguro123',ip:'tenant'});
 await call('PATCH',`/api/users/${id}`,{name:'Nome Editado',email:'novo-email@access.test'},client);
 assert.equal(authenticate({headers:{cookie:session.cookie.split(';')[0]}}),null);
 assert.equal(login({email:'novo-email@access.test',password:'AcessoSeguro123',ip:'tenant'}).user.name,'Nome Editado');
 assert.ok(get("SELECT id FROM security_events WHERE event_type='company_user_identity_updated' AND json_extract(details,'$.target_user_id')=?",[id]));
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[home,id]);
 await assert.rejects(()=>call('PATCH',`/api/users/${id}`,{name:'Altera Outra Organização',role:'admin'},client),e=>e.statusCode===403);
 assert.equal(get('SELECT role FROM user_company_memberships WHERE user_id=? AND company_id=?',[id,customer]).role,'agent');
 const outsider=Number(run("INSERT INTO users(name,email,role,is_active,active_company_id) VALUES ('Externo','externo@access.test','agent',1,?)",[home]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[home,outsider]);
 await assert.rejects(()=>call('PATCH',`/api/users/${outsider}`,{name:'Invasão'},client),e=>e.statusCode===404);
});
test('global invitations require the principal both at issuance and redemption',async()=>{
 const invitation=await call('POST','/api/platform/invitations',{name:'Invited Operator',email:'invited-operator@access.test',role:'master',company_id:home});
 const token=new URL(invitation.invite_url).searchParams.get('invite');
 assert.equal((await call('GET',`/api/invitations/${token}`)).role,'master');
 await assert.rejects(()=>call('POST',`/api/platform/invitations/${invitation.id}/revoke`,{},context(partner,home,true)),e=>e.statusCode===403);
 run('UPDATE user_invitations SET invited_by=? WHERE id=?',[partner,invitation.id]);
 await assert.rejects(()=>call('GET',`/api/invitations/${token}`),e=>e.statusCode===404);
 await assert.rejects(()=>call('POST',`/api/invitations/${token}/accept`,{name:'Não autorizado',password:'AcessoSeguro123'}),e=>e.statusCode===404);
 assert.equal(get('SELECT id FROM users WHERE email=?',['invited-operator@access.test']),undefined);
 await call('POST',`/api/platform/invitations/${invitation.id}/revoke`);
});
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
