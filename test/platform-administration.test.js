import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-platform-access-'));process.env.DATABASE_PATH=join(folder,'test.db');process.env.WHATSAPP_SIMULATE='true';
const {db,run,get}=await import('../src/db.js');const {hashPassword,login,authenticate}=await import('../src/auth.js');const {routeApi}=await import('../src/api.js');
const company=name=>Number(run("INSERT INTO company_profiles(name,slug,status) VALUES (?,?,'active')",[name,name]).lastInsertRowid);
const home=company('produtora'),customer=company('cliente');
function user(name,master,companyId){const id=Number(run("INSERT INTO users(name,email,password_hash,role,is_active,is_master,active_company_id) VALUES (?,?,?,'admin',1,?,?)",[name,`${name}@access.test`,hashPassword('AcessoSeguro123'),master?1:0,companyId]).lastInsertRowid);for(const team of [home,customer])run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'owner',1)",[team,id]);return id;}
const personal=user('Daniel',true,customer),partner=user('Parceiros',true,home),operations=user('Operacao',true,home),admin=user('Cliente',false,customer);
const context=(id,companyId,isMaster)=>({user:{id,companyId,isMaster,role:'admin'}});const master=context(personal,customer,true),client=context(admin,customer,false);
const call=(method,path,body={},ctx=master)=>routeApi({method,headers:{host:'atenva.test'}},null,new URL(`https://atenva.test${path}`),body,ctx);
test('global operators appear only in their explicit home team, independent of visited client',async()=>{
 await call('PATCH',`/api/platform/users/${partner}`,{team_company_id:home});await call('PATCH',`/api/platform/users/${operations}`,{team_company_id:home});await call('PATCH',`/api/platform/users/${personal}`,{team_company_id:null});
 run('UPDATE users SET active_company_id=? WHERE id IN (?,?)',[customer,partner,operations]);
 assert.deepEqual((await call('GET','/api/users',{},client)).map(u=>u.id),[admin]);
 const ownTeam=await call('GET','/api/users?scope=team',{},context(personal,home,true));assert.ok(ownTeam.some(u=>u.id===partner));assert.ok(ownTeam.some(u=>u.id===operations));assert.ok(!ownTeam.some(u=>u.id===personal));
 const operators=await call('GET','/api/platform/users');assert.equal(operators.find(u=>u.id===partner).team_company_id,home);assert.equal(operators.find(u=>u.id===partner).company_name,'produtora');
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
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
