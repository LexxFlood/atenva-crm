import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyPipelineDeletionSchema} from '../src/pipeline-deletion-schema.js';

const folder=mkdtempSync(join(tmpdir(),'atenva-pipeline-deletion-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'])delete process.env[key];
const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Pipeline deletion fixtures never call an external provider');};
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {pipelineDeletionMetadata}=await import('../src/pipeline-deletion.js');
after(()=>{globalThis.fetch=originalFetch;db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
const actor=(companyId,userId=1,companyRole='owner',isMaster=true)=>({user:{id:userId,companyId,companyRole,role:companyRole==='owner'?'admin':companyRole,isMaster}});
const api=(f,method,path,body={},headers={},context=actor(f.companyId))=>routeApi({method,headers},null,new URL('http://pipeline-delete-fixture'+path),body,context);
async function fixture(){
 const companyId=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Archive fixture ${++serial}`,`archive-fixture-${serial}`]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[companyId]);ensureCompanyPipelines(companyId);
 const f={companyId};f.pipeline=await api(f,'POST','/api/pipelines',{name:`Funil arquivado ${serial}`,stages:['Entrada','Acompanhamento']});f.stages=(await api(f,'GET',`/api/pipeline?pipeline_id=${f.pipeline.id}`)).stages;return f;
}
const details=async f=>(await api(f,'GET',`/api/pipelines/${f.pipeline.id}/editor`)).deletion;
const payload=meta=>({expected_uuid:meta.uuid,expected_version:meta.version,confirmation_name:meta.name});
const archive=async(f,meta,key=randomUUID(),context)=>api(f,'DELETE',`/api/pipelines/${f.pipeline.id}`,payload(meta),{'idempotency-key':key},context);

test('legacy identities are identical across cold instances while new inserts and numeric id reuse receive new UUIDs',()=>{
 const make=()=>{const database=new DatabaseSync(':memory:');database.exec("CREATE TABLE pipelines(id INTEGER PRIMARY KEY,company_id INTEGER,name TEXT,is_default INTEGER DEFAULT 0,created_at TEXT);INSERT INTO pipelines(id,company_id,name,created_at) VALUES(12,5,'Legado','2026-01-01 10:30:00')");return database;};
 const a=make(),b=make();try{
  assert.equal(applyPipelineDeletionSchema(a),true);assert.equal(applyPipelineDeletionSchema(b),true);const legacy=a.prepare('SELECT workflow_uuid FROM pipelines WHERE id=12').get().workflow_uuid;assert.equal(legacy,b.prepare('SELECT workflow_uuid FROM pipelines WHERE id=12').get().workflow_uuid);assert.match(legacy,/^[a-f0-9-]{36}$/);
  const changes=a.prepare('SELECT total_changes() AS n').get().n;assert.equal(applyPipelineDeletionSchema(a),false);assert.equal(a.prepare('SELECT total_changes() AS n').get().n,changes);
  a.exec("DELETE FROM pipelines WHERE id=12;INSERT INTO pipelines(id,company_id,name,created_at) VALUES(12,5,'Outro','2026-01-01 10:30:00')");assert.notEqual(a.prepare('SELECT workflow_uuid FROM pipelines WHERE id=12').get().workflow_uuid,legacy);
 }finally{a.close();b.close();}
});

test('only fresh active account owner/admin memberships authorize deletion, including a forged administrator client',async()=>{
 const f=await fixture(),meta=await details(f);assert.equal(meta.can_delete,true);
 for(const role of ['manager','agent']){
  run('UPDATE user_company_memberships SET role=? WHERE company_id=? AND user_id=1',[role,f.companyId]);
  assert.equal((await details(f)).can_delete,false);await assert.rejects(()=>archive(f,meta,randomUUID(),actor(f.companyId,1,'owner',true)),error=>error.statusCode===403);
 }
 run("UPDATE user_company_memberships SET role='admin' WHERE company_id=? AND user_id=1",[f.companyId]);assert.equal((await details(f)).can_delete,true);
 run('UPDATE user_company_memberships SET is_active=0 WHERE company_id=? AND user_id=1',[f.companyId]);await assert.rejects(()=>archive(f,meta),error=>error.statusCode===403);
 run('DELETE FROM user_company_memberships WHERE company_id=? AND user_id=1',[f.companyId]);await assert.rejects(()=>archive(f,meta),error=>error.statusCode===403,'a global master without a scoped membership is not an account administrator');
 assert.equal(get('SELECT archived_at FROM pipelines WHERE id=?',[f.pipeline.id]).archived_at,null);
});

test('confirmation, tenant, entity UUID and stale editor revisions fail atomically before archiving',async()=>{
 const f=await fixture(),foreign=await fixture(),meta=await details(f),foreignMeta=await details(foreign);
 await assert.rejects(()=>api(f,'DELETE',`/api/pipelines/${foreign.pipeline.id}`,payload(foreignMeta),{'idempotency-key':randomUUID()}),error=>error.statusCode===404);
 await assert.rejects(()=>api(f,'DELETE',`/api/pipelines/${f.pipeline.id}`,{...payload(meta),confirmation_name:'outro nome'},{'idempotency-key':randomUUID()}),error=>error.statusCode===400);
 await assert.rejects(()=>archive(f,{...meta,uuid:randomUUID()}),error=>error.statusCode===409);
 await assert.rejects(()=>api(f,'DELETE',`/api/pipelines/${f.pipeline.id}`,payload(meta)),error=>error.statusCode===400);
 await api(f,'PUT',`/api/pipelines/${f.pipeline.id}/stages`,{name:'Nome atualizado',stages:f.stages.map(stage=>({id:stage.id,name:stage.name}))});
 await assert.rejects(()=>archive(f,meta),error=>error.statusCode===409);assert.equal(get('SELECT archived_at FROM pipelines WHERE id=?',[f.pipeline.id]).archived_at,null);
 const currentMeta=await details(f);run("UPDATE company_profiles SET status='suspended' WHERE id=?",[f.companyId]);await assert.rejects(()=>archive(f,currentMeta),error=>error.statusCode===403);
});

test('archiving preserves the exact business, people, notes, tasks and historical reads while active catalogs and new targets exclude it',async()=>{
 const f=await fixture(),contactId=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Pessoa preservada',?,'lead')",[f.companyId,`+55119${String(serial).padStart(8,'0')}`]).lastInsertRowid);
 const deal=await api(f,'POST','/api/deals',{contact_id:contactId,stage_id:f.stages[0].id,title:'Negócio preservado',value_cents:32100});
 const noteDeal=get('SELECT workflow_uuid,workflow_version FROM deals WHERE id=?',[deal.id]);await api(f,'POST',`/api/deals/${deal.id}/notes`,{text:'Anotação preservada.',expected_deal_uuid:noteDeal.workflow_uuid,expected_version:`${noteDeal.workflow_uuid}:${noteDeal.workflow_version}`},{'idempotency-key':randomUUID()});
 const taskId=Number(run("INSERT INTO tasks(company_id,contact_id,deal_id,title,due_at,type) VALUES(?,?,?,'Tarefa preservada','2099-01-01T12:00:00Z','followup')",[f.companyId,contactId,deal.id]).lastInsertRowid);
 const before={...get('SELECT * FROM deals WHERE id=?',[deal.id])},history=all('SELECT * FROM workflow_stage_history WHERE deal_uuid=?',[before.workflow_uuid]),meta=await details(f),key=randomUUID();
 const result=await archive(f,meta,key);assert.equal(result.archived,true);assert.equal(result.pipeline_uuid,meta.uuid);assert.deepEqual(await archive(f,meta,key),result);
 assert.deepEqual({...get('SELECT * FROM deals WHERE id=?',[deal.id])},before);assert.deepEqual(all('SELECT * FROM workflow_stage_history WHERE deal_uuid=?',[before.workflow_uuid]),history);assert.ok(get('SELECT 1 FROM tasks WHERE id=?',[taskId]));assert.ok(get("SELECT 1 FROM activities WHERE deal_id=? AND action='deal_note' AND description=?",[deal.id,'Anotação preservada.']));assert.equal(get("SELECT COUNT(*) AS n FROM security_events WHERE event_type='pipeline_archived' AND json_extract(details,'$.pipeline_id')=?",[f.pipeline.id]).n,1);
 assert.ok(!(await api(f,'GET','/api/pipelines')).some(pipeline=>pipeline.id===f.pipeline.id));assert.ok(!(await api(f,'GET','/api/pipeline-stages')).some(stage=>stage.pipeline_id===f.pipeline.id));
 assert.equal((await api(f,'GET',`/api/pipeline?pipeline_id=${f.pipeline.id}`)).deals[0].workflow_uuid,before.workflow_uuid);assert.equal((await api(f,'GET',`/api/deals/${deal.id}`)).workflow_uuid,before.workflow_uuid);
 await assert.rejects(()=>api(f,'GET',`/api/pipelines/${f.pipeline.id}/editor`),error=>error.statusCode===404);
 await assert.rejects(()=>api(f,'PUT',`/api/pipelines/${f.pipeline.id}/stages`,{name:'Ressuscitar',stages:[{id:f.stages[0].id,name:'Entrada'}]}),error=>error.statusCode===404);
 await assert.rejects(()=>api(f,'POST','/api/deals',{contact_id:contactId,stage_id:f.stages[0].id,title:'Entrada indevida'}),error=>error.statusCode===400||error.statusCode===404||error.statusCode===409);
});

test('a replay receipt cannot archive a different funnel after a numeric id is recycled',async()=>{
 const f=await fixture(),meta=await details(f),key=randomUUID();await archive(f,meta,key);
 assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE stage_id IN(SELECT id FROM pipeline_stages WHERE pipeline_id=?)',[f.pipeline.id]).n,0);assert.equal(get('SELECT COUNT(*) AS n FROM workflow_stage_history WHERE pipeline_id=?',[f.pipeline.id]).n,0);
 run('DELETE FROM pipeline_stages WHERE pipeline_id=?',[f.pipeline.id]);run('DELETE FROM pipelines WHERE id=?',[f.pipeline.id]);run("INSERT INTO pipelines(id,company_id,name,kind) VALUES(?,?,?,'custom')",[f.pipeline.id,f.companyId,'Identidade nova']);
 const next=get('SELECT workflow_uuid,archived_at FROM pipelines WHERE id=?',[f.pipeline.id]);assert.notEqual(next.workflow_uuid,meta.uuid);await assert.rejects(()=>archive(f,meta,key),error=>error.statusCode===409);assert.equal(get('SELECT archived_at FROM pipelines WHERE id=?',[f.pipeline.id]).archived_at,null);
});

test('the last and default funnels may be archived without reseeding or removing historical rows',async()=>{
 const f=await fixture(),before=Number(get('SELECT COUNT(*) AS n FROM pipelines WHERE company_id=?',[f.companyId]).n);
 for(const pipeline of await api(f,'GET','/api/pipelines')){const metadata=pipelineDeletionMetadata(f.companyId,pipeline.id,1);await api(f,'DELETE',`/api/pipelines/${pipeline.id}`,payload(metadata),{'idempotency-key':randomUUID()});}
 const empty=await api(f,'GET','/api/pipeline?include=workspace');assert.equal(empty.pipeline,null);assert.deepEqual(empty.deals,[]);assert.deepEqual(await api(f,'GET','/api/pipelines'),[]);assert.deepEqual(ensureCompanyPipelines(f.companyId),[]);assert.equal(Number(get('SELECT COUNT(*) AS n FROM pipelines WHERE company_id=?',[f.companyId]).n),before);
});
