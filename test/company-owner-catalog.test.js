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
const {companyOwnerCandidates}=await import('../src/company-owners.js');
const {companyTeam}=await import('../src/platform-administration.js');
const {nextLeadOwner}=await import('../src/team-routing.js');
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

test('one scoped operational catalog includes all active roles and explicit platform memberships without changing team management or round robin',async()=>{
 const f=await fixture(),foreign=await fixture(),expected=[f.actor,f.admin,f.manager,f.agent,f.master].sort((a,b)=>a-b);run("UPDATE users SET status='offline' WHERE id=?",[f.manager]);run('UPDATE users SET active_company_id=? WHERE id=?',[foreign.company,f.master]);
 const owners=await f.api('GET','/api/users?scope=owners');assert.deepEqual(ids(owners),expected);assert.deepEqual(ids(companyOwnerCandidates(f.company)),expected);assert.deepEqual(ids((await f.api('GET',`/api/conversations/${f.conversation}/transfer`)).owners),expected);assert.deepEqual(ids((await f.api('GET',`/api/pipeline?pipeline_id=${f.pipeline.id}&include=workspace`)).users),expected);
 for(const owner of owners){assert.equal(owner.company_id,f.company);assert.equal(owner.is_active,1);assert.equal(owner.role,owner.company_role);for(const hidden of ['email','is_master','can_manage_access','can_edit_role','password_hash'])assert.ok(!Object.hasOwn(owner,hidden));}
 assert.equal(owners.find(owner=>owner.id===f.actor).role,'owner');assert.equal(owners.find(owner=>owner.id===f.manager).status,'offline');assert.ok(!owners.some(owner=>owner.id===foreign.agent));assert.ok(!companyTeam(f.company).some(owner=>owner.id===f.master));assert.ok(!(await f.api('GET','/api/users?scope=team')).some(owner=>owner.id===f.master));
 for(let n=0;n<expected.length*2;n++)assert.notEqual(nextLeadOwner(f.company)?.id,f.master);
});

test('every advertised role can own the business and conversation, including a platform member without the old visibility setting',async()=>{
 const f=await fixture();for(const owner of await f.api('GET','/api/users?scope=owners')){
  const saved=await f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id:owner.id},{'idempotency-key':randomUUID()});assert.equal(saved.owner_id,owner.id);assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[f.conversation]).assigned_to,owner.id);
  await f.api('PATCH',`/api/conversations/${f.conversation}`,{assigned_to:owner.id});assert.equal(workflowDeal(f.company,f.deal.id).owner_id,owner.id);
 }
 const signature=await f.api('PUT','/api/preferences/message-signature',{enabled:true,attendant_id:f.master,conversation_id:f.conversation});assert.equal(signature.attendant_id,f.master);
 await f.api('POST',`/api/conversations/${f.conversation}/list-actions`,{action:'assign',user_id:f.master});assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[f.conversation]).assigned_to,f.master);
});

test('fresh target checks reject deactivation after list load and cached business or bulk acknowledgments without partially changing data',async()=>{
 const f=await fixture(),foreign=await fixture(),key=randomUUID(),body={owner_id:f.master};await f.api('GET','/api/users?scope=owners');await f.api('PATCH',`/api/deals/${f.deal.id}`,body,{'idempotency-key':key});
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[f.company,f.master]);const before=workflowDeal(f.company,f.deal.id),audit=get("SELECT count(*) n FROM activities WHERE contact_id=? AND action='contact_transferred'",[f.contact]).n;
 await rejects400(()=>f.api('PATCH',`/api/deals/${f.deal.id}`,body,{'idempotency-key':key}));await rejects400(()=>f.api('PATCH',`/api/deals/${f.deal.id}`,body));for(const owner_id of [foreign.agent,f.global,f.inactive,f.revoked,0,true,[],{}])await rejects400(()=>f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id,title:'Não salvar'}));assert.deepEqual(workflowDeal(f.company,f.deal.id),before);assert.equal(get("SELECT count(*) n FROM activities WHERE contact_id=? AND action='contact_transferred'",[f.contact]).n,audit);
 const historical=await f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id:f.master,title:'Histórico preservado'});assert.equal(historical.owner_id,f.master);assert.equal(historical.title,'Histórico preservado');assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[f.conversation]).assigned_to,f.master);
 const bulkKey=randomUUID(),bulk={ids:[f.deal.id],pipeline_id:f.pipeline.id,action:'owner',owner_id:f.manager};await f.api('POST','/api/deals/bulk',bulk,{'idempotency-key':bulkKey});run('UPDATE users SET is_active=0 WHERE id=?',[f.manager]);const bulkBefore=workflowDeal(f.company,f.deal.id);await rejects400(()=>f.api('POST','/api/deals/bulk',bulk,{'idempotency-key':bulkKey}));assert.deepEqual(workflowDeal(f.company,f.deal.id),bulkBefore);
 await f.api('POST','/api/deals/bulk',{...bulk,owner_id:null},{'idempotency-key':randomUUID()});assert.equal(workflowDeal(f.company,f.deal.id).owner_id,null);assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[f.conversation]).assigned_to,null);
});

test('conversation and signature assignment reject stale, foreign and nonmember platform targets using the same current catalog',async()=>{
 const f=await fixture(),foreign=await fixture();await f.api('GET','/api/users?scope=owners');run('UPDATE users SET is_active=0 WHERE id=?',[f.master]);const before=get('SELECT * FROM conversations WHERE id=?',[f.conversation]);
 for(const target of [f.master,f.global,f.inactive,f.revoked,foreign.agent]){
  await rejects400(()=>f.api('PATCH',`/api/conversations/${f.conversation}`,{assigned_to:target,priority:'urgent'}));await rejects400(()=>f.api('POST',`/api/conversations/${f.conversation}/transfer`,{owner_id:target}));await rejects400(()=>f.api('POST',`/api/conversations/${f.conversation}/list-actions`,{action:'assign',user_id:target}));await rejects400(()=>f.api('PUT','/api/preferences/message-signature',{enabled:true,attendant_id:target,conversation_id:f.conversation}));assert.deepEqual(get('SELECT * FROM conversations WHERE id=?',[f.conversation]),before);
 }
});

test('workflow fixed owners and escalation use explicit memberships, revalidate cached targets and skip a revoked configured assignee at execution',async()=>{
 const f=await fixture(),path=`/api/pipelines/${f.pipeline.id}/workflow`,policy=await f.api('GET',path),key=randomUUID(),body={revision:policy.revision,enabled:true,config:{manual_policy:'none'},stages:{[f.stages[1].id]:{assignment_strategy:'fixed',default_owner_id:f.master,escalation_owner_id:f.master,eligible_owner_ids:[f.master],on_enter:[{action:'ASSIGN_OWNER',strategy:'fixed',owner_id:f.master}]}},rules:[]};
 await f.api('PUT',path,body,{'idempotency-key':key});const deal=workflowDeal(f.company,f.deal.id);await f.api('PATCH',`/api/deals/${f.deal.id}`,{stage_id:f.stages[1].id},{'if-match':workflowEtag(deal),'idempotency-key':randomUUID()});assert.equal(workflowDeal(f.company,f.deal.id).owner_id,f.master);
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=?',[f.company,f.master]);await rejects400(()=>f.api('PUT',path,body,{'idempotency-key':key}));await f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id:f.agent});for(const stage_id of [f.stages[0].id,f.stages[1].id])await f.api('PATCH',`/api/deals/${f.deal.id}`,{stage_id},{'if-match':workflowEtag(workflowDeal(f.company,f.deal.id)),'idempotency-key':randomUUID()});assert.equal(workflowDeal(f.company,f.deal.id).owner_id,f.agent);
 const current=await f.api('GET',path);await rejects400(()=>f.api('PUT',path,{...body,revision:current.revision,stages:{[f.stages[2].id]:{default_owner_id:f.global}}},{'idempotency-key':randomUUID()}));
});

test('the private organization retains its exclusive owner even with additional ordinary and platform memberships',async()=>{
 const f=await fixture();run("UPDATE company_profiles SET slug='padock-camiseteria' WHERE id=?",[f.company]);run('UPDATE users SET email=? WHERE id=?',[privateOwnerEmail,f.actor]);
 const owners=await f.api('GET','/api/users?scope=owners');assert.deepEqual(ids(owners),[f.actor]);assert.deepEqual(ids((await f.api('GET',`/api/pipeline?pipeline_id=${f.pipeline.id}&include=workspace`)).users),[f.actor]);await rejects400(()=>f.api('PATCH',`/api/deals/${f.deal.id}`,{owner_id:f.master}));assert.deepEqual(ids((await f.api('GET',`/api/conversations/${f.conversation}/transfer`)).owners),[f.actor]);
});
