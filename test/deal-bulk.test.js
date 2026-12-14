import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'deal-bulk-'));process.env.DATABASE_PATH=join(folder,'db');const {db,run,get}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();run("INSERT OR IGNORE INTO user_company_memberships(company_id,user_id,role) VALUES(1,1,'admin')");const {routeApi}=await import('../src/api.js');after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});const ctx={user:{id:1,companyId:1,role:'admin'}},api=(method,path,body={},context=ctx)=>routeApi({method},null,new URL('http://local'+path),body,context);const pipeline=(await api('GET','/api/pipelines'))[0],stages=(await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`)).stages;let counter=0;
function create(){const contact=Number(run('INSERT INTO contacts(company_id,phone,name) VALUES(1,?,?)',[`bulk:${++counter}`,'Bulk fixture']).lastInsertRowid);return Number(run('INSERT INTO deals(contact_id,stage_id,title,value_cents) VALUES(?,?,?,100)',[contact,stages[0].id,'Bulk deal']).lastInsertRowid);}
const bulk=(ids,action,extra={},context=ctx)=>api('POST','/api/deals/bulk',{ids,action,pipeline_id:pipeline.id,...extra},context);
test('bulk stage, owner, loss and deletion reuse single-deal behavior',async()=>{
 const ids=[create(),create()];assert.equal((await bulk(ids,'owner',{owner_id:1})).updated,2);for(const id of ids)assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[id]).owner_id,1);
 await bulk(ids,'stage',{stage_id:stages[1].id});for(const id of ids)assert.equal(get('SELECT stage_id FROM deals WHERE id=?',[id]).stage_id,stages[1].id);
 const reason=await api('POST','/api/loss-reasons',{name:'Sem interesse'});await bulk(ids,'lost',{lost_reason_id:reason.id,recovery_strategy:'arquivar'});for(const id of ids)assert.equal(get('SELECT status FROM deals WHERE id=?',[id]).status,'lost');
 await bulk(ids,'delete');for(const id of ids)assert.equal(get('SELECT id FROM deals WHERE id=?',[id]),undefined);assert.equal((await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}&status=deleted`)).deals.length,2);
 const won=[create(),create()];await bulk(won,'won');for(const id of won)assert.equal(get('SELECT status FROM deals WHERE id=?',[id]).status,'won');
});
test('batch validation enforces ownership, admission, valid inputs and deletion permission',async()=>{
 const id=create();for(const ids of [[],[id,999999],['1'],Array(501).fill(id)])await assert.rejects(()=>bulk(ids,'owner',{owner_id:1}));assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[id]).owner_id,null);
 await assert.rejects(()=>bulk([id],'delete',{}, {user:{...ctx.user,role:'agent'}}),e=>e.statusCode===403);assert.ok(get('SELECT id FROM deals WHERE id=?',[id]));
 await assert.rejects(()=>bulk([id],'owner',{owner_id:1},{user:{...ctx.user,companyId:999}}),e=>e.statusCode===404);
 run("UPDATE deals SET admission_status='pending' WHERE id=?",[id]);await assert.rejects(()=>bulk([id],'stage',{stage_id:stages[1].id}),e=>e.statusCode===409);
});
test('failure on a later deal rolls back the entire batch',async()=>{
 const ids=[create(),create()];run(`CREATE TRIGGER bulk_failure BEFORE UPDATE OF owner_id ON deals WHEN OLD.id=${ids[1]} BEGIN SELECT RAISE(ABORT,'fixture failure'); END`);try{await assert.rejects(()=>bulk(ids,'owner',{owner_id:1}),/fixture failure/);for(const id of ids)assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[id]).owner_id,null);}finally{run('DROP TRIGGER bulk_failure');}
});
