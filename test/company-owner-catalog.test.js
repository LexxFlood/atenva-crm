import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const folder=mkdtempSync(join(tmpdir(),'atenva-owner-catalog-'));
for(const name of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_|AI_)/.test(name)||name==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[name];
Object.assign(process.env,{DATABASE_PATH:join(folder,'crm.sqlite'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
const {db,all,get,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {companyOwnerCandidates,assertCompanyOwner}=await import('../src/company-owners.js');
const {salesSellers}=await import('../src/sales-automation.js');
const {companyTeam}=await import('../src/platform-administration.js');
const {nextLeadOwner,existingLeadOwner}=await import('../src/team-routing.js');
const {workflowDeal,workflowEtag}=await import('../src/pipeline-workflow.js');
const {privateOwnerEmail}=await import('../src/private-company.js');
let serial=0;
function member(company,role='agent',{master=false,userActive=1,membershipActive=1,linked=true}={}){
 const index=++serial,id=Number(run("INSERT INTO users(name,email,role,is_active,is_master,status,active_company_id) VALUES(?,?,?,?,?,'online',?)",['Pessoa '+index,`owner-catalog-${index}@fixture.test`,role==='owner'?'admin':role,userActive,Number(master),company]).lastInsertRowid);
 if(linked)run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,?)',[company,id,role,membershipActive]);return id;
}
async function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",['Catálogo '+ ++serial,'owner-catalog-'+serial]).lastInsertRowid);ensureCompanyPipelines(company);
 const actor=member(company,'owner'),admin=member(company,'admin'),manager=member(company,'manager'),agent=member(company),master=member(company,'admin',{master:true}),global=member(company,'admin',{master:true,linked:false}),inactive=member(company,'manager',{userActive:0}),revoked=member(company,'agent',{membershipActive:0}),context={user:{id:actor,companyId:company,role:'admin',companyRole:'owner'}};
 const api=(method,path,body={},headers={})=>routeApi({method,headers},null,new URL(path,'http://fixture.test'),body,context);
 const pipeline=await api('POST','/api/pipelines',{name:'Responsáveis '+serial,stages:['Entrada','Atendimento','Proposta']}),stages=(await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`)).stages;
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Pessoa do negócio',?,'lead')",[company,'manual:owner-catalog:'+ ++serial]).lastInsertRowid),deal=await api('POST','/api/deals',{contact_id:contact,stage_id:stages[0].id,title:'Negócio preservado'}),conversation=Number(run("INSERT INTO conversations(contact_id,assigned_to,mode,summary) VALUES(?,?,'human','Contexto preservado')",[contact,agent]).lastInsertRowid);
 return {company,actor,admin,manager,agent,master,global,inactive,revoked,context,api,pipeline,stages,contact,deal,conversation};
}
const ids=rows=>rows.map(row=>row.id).sort((a,b)=>a-b);
const rejects400=action=>assert.rejects(action,error=>error.statusCode===400);
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('one scoped operational catalog includes all active local roles and excludes platform staff even with explicit memberships',async()=>{
 const f=await fixture(),foreign=await fixture(),expected=[f.actor,f.admin,f.manager,f.agent].sort((a,b)=>a-b);run("UPDATE users SET status='offline' WHERE id=?",[f.manager]);run('UPDATE users SET active_company_id=? WHERE id=?',[foreign.company,f.master]);run('INSERT INTO settings(key,value) VALUES(?,?)',[`platform-admin-team:${f.master}`,String(f.company)]);
 const owners=await f.api('GET','/api/users?scope=owners');assert.deepEqual(ids(salesSellers(f.company)),ids(owners));assert.deepEqual(ids(owners),expected);assert.deepEqual(ids(companyOwnerCandidates(f.company)),expected);assert.deepEqual(ids((await f.api('GET',`/api/conversations/${f.conversation}/transfer`)).owners),expected);assert.deepEqual(ids((await f.api('GET',`/api/pipeline?pipeline_id=${f.pipeline.id}&include=workspace`)).users),expected);
 for(const owner of owners){assert.equal(owner.company_id,f.company);assert.equal(owner.is_active,1);assert.equal(owner.role,owner.company_role);for(const hidden of ['email','is_master','can_manage_access','can_edit_role','password_hash'])assert.ok(!Object.hasOwn(owner,hidden));}
 assert.equal(owners.find(owner=>owner.id===f.actor).role,'owner');assert.equal(owners.find(owner=>owner.id===f.manager).status,'offline');assert.ok(!owners.some(owner=>owner.id===foreign.agent));assert.ok(!companyTeam(f.company).some(owner=>owner.id===f.master));assert.ok(!(await f.api('GET','/api/users?scope=team')).some(owner=>owner.id===f.master));
 for(let n=0;n<expected.length*2;n++)assert.notEqual(nextLeadOwner(f.company)?.id,f.master);
});

test('every advertised organization role can own the business and conversation while platform membership grants no assignment',async()=>{
 const f=await fixture();for(const owner of await f.api('GET','/api/users?scope=owners')){
  const saved=await f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id:owner.id},{'idempotency-key':randomUUID()});assert.equal(saved.owner_id,owner.id);assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[f.conversation]).assigned_to,owner.id);
  await f.api('PATCH',`/api/conversations/${f.conversation}`,{assigned_to:owner.id});assert.equal(workflowDeal(f.company,f.deal.id).owner_id,owner.id);
 }
 const signature=await f.api('PUT','/api/preferences/message-signature',{enabled:true,attendant_id:f.manager,conversation_id:f.conversation});assert.equal(signature.attendant_id,f.manager);
 await f.api('POST',`/api/conversations/${f.conversation}/list-actions`,{action:'assign',user_id:f.manager});assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[f.conversation]).assigned_to,f.manager);
});

test('fresh target checks reject deactivation after list load and cached business or bulk acknowledgments without partially changing data',async()=>{
 const f=await fixture(),foreign=await fixture(),key=randomUUID(),body={owner_id:f.manager};await f.api('GET','/api/users?scope=owners');await f.api('PATCH',`/api/deals/${f.deal.id}`,body,{'idempotency-key':key});
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[f.company,f.manager]);const before=workflowDeal(f.company,f.deal.id),audit=get("SELECT count(*) n FROM activities WHERE contact_id=? AND action='contact_transferred'",[f.contact]).n;
 await rejects400(()=>f.api('PATCH',`/api/deals/${f.deal.id}`,body,{'idempotency-key':key}));await rejects400(()=>f.api('PATCH',`/api/deals/${f.deal.id}`,body));for(const owner_id of [foreign.agent,f.global,f.inactive,f.revoked,0,true,[],{}])await rejects400(()=>f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id,title:'Não salvar'}));assert.deepEqual(workflowDeal(f.company,f.deal.id),before);assert.equal(get("SELECT count(*) n FROM activities WHERE contact_id=? AND action='contact_transferred'",[f.contact]).n,audit);
 const historical=await f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id:f.manager,title:'Histórico preservado'});assert.equal(historical.owner_id,f.manager);assert.equal(historical.title,'Histórico preservado');assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[f.conversation]).assigned_to,f.manager);
 const bulkKey=randomUUID(),bulk={ids:[f.deal.id],pipeline_id:f.pipeline.id,action:'owner',owner_id:f.admin};await f.api('POST','/api/deals/bulk',bulk,{'idempotency-key':bulkKey});run('UPDATE users SET is_active=0 WHERE id=?',[f.admin]);const bulkBefore=workflowDeal(f.company,f.deal.id);await rejects400(()=>f.api('POST','/api/deals/bulk',bulk,{'idempotency-key':bulkKey}));assert.deepEqual(workflowDeal(f.company,f.deal.id),bulkBefore);
 await f.api('POST','/api/deals/bulk',{...bulk,owner_id:null},{'idempotency-key':randomUUID()});assert.equal(workflowDeal(f.company,f.deal.id).owner_id,null);assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[f.conversation]).assigned_to,null);
});

test('conversation and signature assignment reject stale, foreign and nonmember platform targets using the same current catalog',async()=>{
 const f=await fixture(),foreign=await fixture();await f.api('GET','/api/users?scope=owners');run('UPDATE users SET is_active=0 WHERE id=?',[f.master]);const before=get('SELECT * FROM conversations WHERE id=?',[f.conversation]);
 for(const target of [f.master,f.global,f.inactive,f.revoked,foreign.agent]){
  await rejects400(()=>f.api('PATCH',`/api/conversations/${f.conversation}`,{assigned_to:target,priority:'urgent'}));await rejects400(()=>f.api('POST',`/api/conversations/${f.conversation}/transfer`,{owner_id:target}));await rejects400(()=>f.api('POST',`/api/conversations/${f.conversation}/list-actions`,{action:'assign',user_id:target}));await rejects400(()=>f.api('PUT','/api/preferences/message-signature',{enabled:true,attendant_id:target,conversation_id:f.conversation}));assert.deepEqual(get('SELECT * FROM conversations WHERE id=?',[f.conversation]),before);
 }
});

test('workflow fixed owners and escalation use explicit memberships, revalidate cached targets and skip a revoked configured assignee at execution',async()=>{
 const f=await fixture(),path=`/api/pipelines/${f.pipeline.id}/workflow`,policy=await f.api('GET',path),key=randomUUID(),body={revision:policy.revision,enabled:true,config:{manual_policy:'none'},stages:{[f.stages[1].id]:{assignment_strategy:'fixed',default_owner_id:f.manager,escalation_owner_id:f.manager,eligible_owner_ids:[f.manager],on_enter:[{action:'ASSIGN_OWNER',strategy:'fixed',owner_id:f.manager}]}},rules:[]};
 await f.api('PUT',path,body,{'idempotency-key':key});const deal=workflowDeal(f.company,f.deal.id);await f.api('PATCH',`/api/deals/${f.deal.id}`,{stage_id:f.stages[1].id},{'if-match':workflowEtag(deal),'idempotency-key':randomUUID()});assert.equal(workflowDeal(f.company,f.deal.id).owner_id,f.manager);
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[f.company,f.manager]);await rejects400(()=>f.api('PUT',path,body,{'idempotency-key':key}));await f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id:f.agent});for(const stage_id of [f.stages[0].id,f.stages[1].id])await f.api('PATCH',`/api/deals/${f.deal.id}`,{stage_id},{'if-match':workflowEtag(workflowDeal(f.company,f.deal.id)),'idempotency-key':randomUUID()});assert.equal(workflowDeal(f.company,f.deal.id).owner_id,f.agent);
 const current=await f.api('GET',path);await rejects400(()=>f.api('PUT',path,{...body,revision:current.revision,stages:{[f.stages[2].id]:{default_owner_id:f.global}}},{'idempotency-key':randomUUID()}));
});

test('the private organization retains its exclusive owner even with additional ordinary and platform memberships',async()=>{
 const f=await fixture();run("UPDATE company_profiles SET slug='padock-camiseteria' WHERE id=?",[f.company]);run('UPDATE users SET email=?,is_master=1 WHERE id=?',[privateOwnerEmail,f.actor]);
 const owners=await f.api('GET','/api/users?scope=owners');assert.deepEqual(ids(salesSellers(f.company)),ids(owners));assert.deepEqual(ids(owners),[f.actor]);assert.deepEqual(ids((await f.api('GET',`/api/pipeline?pipeline_id=${f.pipeline.id}&include=workspace`)).users),[f.actor]);await rejects400(()=>f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id:f.master}));assert.deepEqual(ids((await f.api('GET',`/api/conversations/${f.conversation}/transfer`)).owners),[f.actor]);
});

test('only the configured protected owner with an active explicit membership can be operational staff in Mais Tração',async()=>{
 const saved=process.env.PLATFORM_PRIMARY_ADMIN_EMAIL;process.env.PLATFORM_PRIMARY_ADMIN_EMAIL='protected-principal@owner-scope.fixture';
 try{
  const f=await fixture(),tenant=get("SELECT id FROM company_profiles WHERE slug='mais-tracao'")||{id:Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Grupo Mais Tração','mais-tracao','active')").lastInsertRowid)};
  run('UPDATE users SET email=? WHERE id=?',[process.env.PLATFORM_PRIMARY_ADMIN_EMAIL,f.master]);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'admin',1),(?,?,'manager',1)",[tenant.id,f.master,tenant.id,f.global]);run('INSERT INTO settings(key,value) VALUES(?,?)',[`platform-admin-team:${f.global}`,String(tenant.id)]);
  const primary=companyOwnerCandidates(tenant.id).find(owner=>owner.id===f.master);assert.ok(primary);assert.ok(salesSellers(tenant.id).some(user=>user.id===f.master));assert.ok(!salesSellers(tenant.id).some(user=>user.id===f.global));assert.equal(primary.owner_assignment_allowed,1);assert.equal(primary.operational_assignment_exception,1);assert.ok(companyTeam(tenant.id).some(owner=>owner.id===f.master));assert.ok(!companyOwnerCandidates(tenant.id).some(owner=>owner.id===f.global));assert.ok(!companyTeam(tenant.id,true).some(owner=>owner.id===f.global));
  assert.ok(!companyOwnerCandidates(f.company).some(owner=>owner.id===f.master));assert.throws(()=>assertCompanyOwner(f.company,f.master),error=>error.statusCode===400);await rejects400(()=>f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id:f.master}));assert.equal(assertCompanyOwner(tenant.id,f.master).id,f.master);
  run('UPDATE users SET active_company_id=? WHERE id=?',[f.company,f.master]);assert.equal(assertCompanyOwner(tenant.id,f.master).id,f.master,'A currently visited organization is not assignment authority.');
  run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[tenant.id,f.master]);assert.throws(()=>assertCompanyOwner(tenant.id,f.master),error=>error.statusCode===400);assert.ok(!salesSellers(tenant.id).some(user=>user.id===f.master));assert.ok(!companyTeam(tenant.id,true).some(owner=>owner.id===f.master),'The staff exception also requires a current membership when inactive organization users are listed.');
  run('DELETE FROM user_company_memberships WHERE company_id=? AND user_id=?',[tenant.id,f.master]);assert.throws(()=>assertCompanyOwner(tenant.id,f.master),error=>error.statusCode===400);
 }finally{if(saved===undefined)delete process.env.PLATFORM_PRIMARY_ADMIN_EMAIL;else process.env.PLATFORM_PRIMARY_ADMIN_EMAIL=saved;}
});

test('a previously assigned platform member stays historical while fresh forged assignments and bulk targets are denied',async()=>{
 const f=await fixture();run('UPDATE deals SET owner_id=? WHERE id=?',[f.master,f.deal.id]);run('UPDATE conversations SET assigned_to=? WHERE id=?',[f.master,f.conversation]);
 assert.ok(!(await f.api('GET','/api/users?scope=owners')).some(owner=>owner.id===f.master));await rejects400(()=>f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id:f.master}));await rejects400(()=>f.api('POST','/api/deals/bulk',{ids:[f.deal.id],pipeline_id:f.pipeline.id,action:'owner',owner_id:f.master},{'idempotency-key':randomUUID()}));
 const historical=await f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id:f.master,title:'Editar dados sem transferir o responsável antigo'});assert.equal(historical.owner_id,f.master);assert.equal(historical.title,'Editar dados sem transferir o responsável antigo');assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[f.conversation]).assigned_to,f.master);
 assert.equal(existingLeadOwner(f.contact,f.company),undefined,'A historical platform assignment cannot silently become a new operational assignment.');run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status) VALUES(?,?,?,'Outro negócio da organização','open')",[f.contact,f.stages[0].id,f.manager]);assert.equal(existingLeadOwner(f.contact,f.company).id,f.manager);
});

test('task creation, reassignment, bulk operations and agent proposals reject platform staff while retaining historical task owners',async()=>{
 const f=await fixture(),foreign=await fixture(),body={title:'Tarefa da organização',type:'internal'};
 for(const assigned_to of [f.master,f.global,f.inactive,f.revoked,foreign.agent])await rejects400(()=>f.api('POST','/api/tasks',{...body,assigned_to}));
 const task=await f.api('POST','/api/tasks',body);assert.equal(task.assigned_to,f.actor);
 await rejects400(()=>f.api('PATCH',`/api/tasks/${task.id}`,{assigned_to:f.master,title:'Não salvar'}));assert.equal(get('SELECT title FROM tasks WHERE id=?',[task.id]).title,body.title);
 await rejects400(()=>f.api('PATCH','/api/tasks/bulk',{ids:[task.id],action:'update',assigned_to:f.master}));assert.equal(get('SELECT assigned_to FROM tasks WHERE id=?',[task.id]).assigned_to,f.actor);
 const changed=await f.api('PATCH',`/api/tasks/${task.id}`,{assigned_to:f.agent});assert.equal(changed.assigned_to,f.agent);
 run('UPDATE tasks SET assigned_to=? WHERE id=?',[f.master,task.id]);const historical=await f.api('PATCH',`/api/tasks/${task.id}`,{assigned_to:f.master,title:'Tarefa histórica preservada'});assert.equal(historical.assigned_to,f.master);assert.equal(historical.title,'Tarefa histórica preservada');
 const session=await f.api('POST','/api/agent/command/sessions',{title:'Validação do responsável'}),proposal=Number(run("INSERT INTO agent_action_proposals(company_id,session_id,action_type,label,arguments) VALUES(?,?,'create_task','Tarefa proposta',?)",[f.company,session.id,JSON.stringify({...body,assigned_to:f.master})]).lastInsertRowid);
 const count=get('SELECT COUNT(*) AS n FROM tasks WHERE company_id=?',[f.company]).n;await rejects400(()=>f.api('POST',`/api/agent/command/actions/${proposal}/apply`));assert.equal(get('SELECT COUNT(*) AS n FROM tasks WHERE company_id=?',[f.company]).n,count);assert.equal(get('SELECT status FROM agent_action_proposals WHERE id=?',[proposal]).status,'pending');
 const staffActor={user:{id:f.master,companyId:f.company,role:'admin',companyRole:'admin',isMaster:true}},unassigned=await routeApi({method:'POST',headers:{}},null,new URL('/api/tasks','http://fixture.test'),body,staffActor);assert.equal(unassigned.assigned_to,null,'Platform support cannot become an implicit task assignee.');
});
