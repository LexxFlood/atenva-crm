import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const root=mkdtempSync(join(tmpdir(),'pipeline-workspace-'));process.env.DATABASE_PATH=join(root,'db');for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];const {db,run,ensureCompanyPipelines}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {routeApi}=await import('../src/api.js');after(()=>{db.close();rmSync(root,{recursive:true,force:true});});
const ctx={user:{id:1,companyId:1,role:'admin',companyRole:'owner',isMaster:true}},api=(path,context=ctx)=>routeApi({method:'GET'},null,new URL('http://fixture'+path),{},context);
test('combined funnel read preserves the board, filters, company pipelines and team permissions',async()=>{
 const plain=await api('/api/pipeline?status=open'),combined=await api('/api/pipeline?status=open&include=workspace');const {pipelines,users,lead_sources,...board}=combined;assert.deepEqual(board,plain);assert.ok(lead_sources.length>=6);assert.deepEqual(pipelines,await api('/api/pipelines'));assert.deepEqual(users,await api('/api/users?scope=team'));
 for(const status of ['all','won','lost','deleted']){const full=await api('/api/pipeline?status='+status+'&include=workspace');assert.deepEqual(full.deals,(await api('/api/pipeline?status='+status)).deals);}
 const other=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Other','pipeline-workspace-other')").lastInsertRowid);ensureCompanyPipelines(other);const foreign={user:{...ctx.user,companyId:other,role:'agent',companyRole:'agent',isMaster:false}},foreignData=await api('/api/pipeline?include=workspace',foreign);assert.ok(foreignData.pipelines.every(p=>p.company_id===other));assert.deepEqual(foreignData.users,await api('/api/users?scope=team',foreign));await assert.rejects(()=>api(`/api/pipeline?pipeline_id=${plain.pipeline.id}&include=workspace`,foreign),e=>e.statusCode===404);
});

test('funnel dates follow admission, creation, closure and removal without losing channel history',async()=>{
 const emptyCompany=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Date fixture','pipeline-dates')").lastInsertRowid);
 ensureCompanyPipelines(emptyCompany);
 const context={user:{...ctx.user,companyId:emptyCompany}};
 const board=await api('/api/pipeline?include=workspace',context);
 const source=board.lead_sources[0].id;
 const deal=(title,status,admitted,created,closed)=>{
  const id=run("INSERT INTO contacts(company_id,name,phone) VALUES(?,?,?)",[emptyCompany,title,'fixture:'+title]).lastInsertRowid;
  return Number(run(`INSERT INTO deals(contact_id,stage_id,title,status,admitted_at,created_at,closed_at,lead_source_id)
    VALUES(?,?,?,?,?,?,?,?)`,[id,board.stages[0].id,title,status,admitted,created,closed,source]).lastInsertRowid);
 };
 const admitted=deal('Admitted','open','2026-11-02T09:00:00Z','2026-10-05',null);
 const created=deal('Created','open','','2026-11-03 09:05:00',null);
 const won=deal('Won','won','2026-10-05','2026-10-05','2026-11-04T09:00:00Z');
 deal('Outside','open','2026-10-05','2026-11-06',null);
 deal('Lost outside','lost','2026-11-01','2026-11-01','2026-11-10');
 run('UPDATE company_lead_sources SET is_active=0 WHERE id=?',[source]);
 for(const [id,date] of [[900,'2026-11-07T23:59:59Z'],[901,'2026-11-08']]){
  run('INSERT INTO deleted_deals(id,company_id,pipeline_id,deleted_at,payload) VALUES(?,?,?,?,?)',
    [id,emptyCompany,board.pipeline.id,date,JSON.stringify({id,title:'Removed '+id,closed_at:'2026-11-03'})]);
 }
 const params='&start=2026-11-01&end=2026-11-07&include=workspace';
 const active=await api('/api/pipeline?status=all'+params,context);
 assert.deepEqual(active.deals.map(d=>d.id).sort((a,b)=>a-b),[admitted,created,won]);
 assert.ok(active.deals.every(d=>d.lead_source?.id===source&&d.lead_source.is_active===0));
 assert.equal(active.lead_sources.find(s=>s.id===source).usage_count,5);
 const deleted=await api('/api/pipeline?status=deleted'+params,context);
 assert.deepEqual(deleted.deals.map(d=>d.id),[900]);
 assert.deepEqual(deleted.lead_sources,active.lead_sources);
 assert.deepEqual(deleted.closed,active.closed);
});
