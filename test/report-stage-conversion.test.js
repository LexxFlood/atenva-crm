import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-stage-conversion-'));
for(const name of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_|AI_|OPENAI_|VERCEL_)/.test(name)||name==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[name];
Object.assign(process.env,{DATABASE_PATH:join(directory,'crm.sqlite'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {stageConversion}=await import('../src/report-stage-conversion.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function tenant(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Conversion test',?,'active')",['conversion-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);
 const pipeline=get("SELECT * FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY id LIMIT 1",[company]),stages=all('SELECT id FROM pipeline_stages WHERE company_id=? AND pipeline_id=? ORDER BY local_position,id',[company,pipeline.id]);
 const owner=Number(run("INSERT INTO users(name,email,role,is_active) VALUES('Conversion owner',?,'agent',1)",[`conversion-${++serial}@fixture.test`]).lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[company,owner]);
 return {company,pipeline,stages,owner,report(options={}){return stageConversion(company,{start:'2026-11-01',end:'2026-11-30',pipelineId:pipeline.id,...options});}};
}
function deal(f,{created='2026-11-01T12:00:00Z',status='open',owner=f.owner,stage=f.stages[0].id,id=null,contactId=null}={}){
 const contact=contactId||Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Conversion person',?,'lead')",[f.company,'conversion:'+ ++serial]).lastInsertRowid);
 const result=run("INSERT INTO deals(id,contact_id,stage_id,owner_id,title,status,created_at,closed_at,value_cents) VALUES(?,?,?,?,'Conversion business',?,?,?,10000)",[id,contact,stage,owner,status,created,status==='won'?'2026-11-20T12:00:00Z':null]);
 const record=get('SELECT * FROM deals WHERE id=?',[id||Number(result.lastInsertRowid)]);run('DELETE FROM workflow_stage_history WHERE deal_uuid=?',[record.workflow_uuid]);return record;
}
function event(f,d,{from=null,to=f.stages[0].id,status='open',at='2026-11-01T12:00:00Z',initial=0,context=from===null?'{"created":1}':'{}',company=f.company,contact=d.contact_id,uuid=d.workflow_uuid}={}){
 run("INSERT INTO workflow_stage_history(company_id,contact_id,deal_id,original_deal_id,deal_uuid,from_stage_id,to_stage_id,to_status,deal_version,pipeline_id,reason,initial,context,occurred_at) VALUES(?,?,?,?,?,?,?,?,1,?,'Synthetic observed transition',?,?,?)",[company,contact,d.id,d.id,uuid,from,to,status,f.pipeline.id,initial,context,at]);
}
const counts=report=>report.stages.map(stage=>stage.reached);

test('observed visits and forward conversions are distinct and skipped stages are not inferred',()=>{
 const f=tenant(),a=deal(f),b=deal(f),c=deal(f);
 event(f,a);event(f,a,{from:f.stages[0].id,to:f.stages[1].id,at:'2026-11-02'});event(f,a,{from:f.stages[1].id,to:f.stages[2].id,at:'2026-11-03',status:'won'});event(f,a,{from:f.stages[1].id,to:f.stages[2].id,at:'2026-11-03',status:'won'});
 event(f,b);event(f,b,{from:f.stages[0].id,to:f.stages[2].id,at:'2026-11-03'});event(f,b,{from:f.stages[2].id,to:f.stages[0].id,at:'2026-11-04'});
 event(f,c,{to:f.stages[2].id});
 const report=f.report();assert.equal(report.total,3);assert.equal(report.won,1);assert.ok(Math.abs(report.win_rate-100/3)<1e-10);assert.deepEqual(counts(report).slice(0,3),[2,1,3]);assert.equal(report.stages[1].conversion_percent,50);assert.equal(report.stages[2].converted_count,1);assert.equal(report.stages[2].conversion_percent,100);assert.equal(report.stages[3].conversion_percent,0);assert.equal(report.stages[4].conversion_percent,null);assert.deepEqual(report.coverage,{complete:3,incomplete:0,missing:0});
});

test('backward-only visits and status changes never fabricate a forward conversion',()=>{
 const f=tenant(),backward=deal(f,{stage:f.stages[0].id});
 event(f,backward,{to:f.stages[1].id});
 event(f,backward,{from:f.stages[1].id,to:f.stages[0].id,at:'2026-11-02'});
 event(f,backward,{from:f.stages[1].id,to:f.stages[0].id,at:'2026-11-02'});
 event(f,backward,{from:f.stages[1].id,to:f.stages[1].id,status:'won',at:'2026-11-03'});
 const report=f.report();assert.deepEqual(counts(report).slice(0,2),[1,1]);assert.equal(report.stages[1].previous_reached,1);assert.equal(report.stages[1].converted_count,0);assert.equal(report.stages[1].conversion_percent,0);assert.deepEqual(report.coverage,{complete:1,incomplete:0,missing:0});
});

test('a recorded return forward counts once after a backward visit and respects the end cutoff',()=>{
 const f=tenant(),returned=deal(f,{stage:f.stages[1].id});
 event(f,returned,{to:f.stages[1].id});event(f,returned,{from:f.stages[1].id,to:f.stages[0].id,at:'2026-11-02'});
 event(f,returned,{from:f.stages[0].id,to:f.stages[1].id,at:'2026-11-04'});event(f,returned,{from:f.stages[0].id,to:f.stages[1].id,at:'2026-11-04'});
 const before=f.report({end:'2026-11-03'}),after=f.report({end:'2026-11-04'});assert.equal(before.stages[1].converted_count,0);assert.equal(before.stages[1].conversion_percent,0);assert.equal(after.stages[1].converted_count,1);assert.equal(after.stages[1].conversion_percent,100);assert.deepEqual(counts(after).slice(0,2),[1,1]);
});

test('created cohorts, observed status and visit cutoff use São Paulo midnight and never future movement',()=>{
 const f=tenant();
 for(const created of ['2026-11-01T02:59:59Z','2026-11-02T03:00:00Z']){const d=deal(f,{created});event(f,d);}
 const d=deal(f,{created:'2026-11-01T03:00:00Z'});event(f,d,{at:'2026-11-01T03:00:00Z'});event(f,d,{from:f.stages[0].id,to:f.stages[1].id,status:'won',at:'2026-11-02T02:59:59Z'});event(f,d,{from:f.stages[1].id,to:f.stages[2].id,status:'open',at:'2026-11-02T03:00:00Z'});
 const report=f.report({end:'2026-11-01'});assert.equal(report.total,1);assert.equal(report.won,1);assert.equal(report.win_rate,100);assert.deepEqual(counts(report).slice(0,3),[1,1,0]);assert.equal(report.stages[1].conversion_percent,100);
 const after=f.report({end:'2026-11-02'});assert.equal(after.won,0);assert.equal(after.stages[2].reached,1);
});

test('missing and bootstrap history remain explicit and malformed legacy context never fabricates a conversion',()=>{
 const f=tenant(),complete=deal(f),legacy=deal(f),missing=deal(f),malformed=deal(f);event(f,complete);event(f,complete,{from:f.stages[0].id,to:f.stages[1].id,at:'2026-11-03'});
 event(f,legacy,{to:f.stages[0].id,initial:1,context:'{"migration":true}'});event(f,legacy,{from:f.stages[0].id,to:f.stages[1].id,at:'2026-11-04'});event(f,malformed,{context:'{broken-json'});
 const report=f.report();assert.equal(report.total,4);assert.equal(report.stages[0].reached,3);assert.equal(report.stages[1].reached,2);assert.equal(report.stages[1].converted_count,2);assert.equal(report.stages[1].conversion_percent,null);assert.equal(report.win_rate,null);assert.deepEqual(report.coverage,{complete:1,incomplete:3,missing:1});assert.match(report.note,/Histórico incompleto/);assert.ok(missing.id);
});

test('tenant, owner, pipeline and permanent history identity are retained in every count',()=>{
 const f=tenant(),foreign=tenant(),a=deal(f),otherOwner=deal(f,{owner:null}),foreignDeal=deal(foreign);event(f,a);event(f,otherOwner);event(foreign,foreignDeal);
 event(f,a,{to:f.stages[1].id,company:foreign.company});event(f,a,{to:f.stages[2].id,contact:foreignDeal.contact_id});event(f,a,{to:f.stages[3].id,uuid:'old-deleted-identity'});
 const report=f.report({owner:f.owner});assert.equal(report.total,1);assert.deepEqual(counts(report).slice(0,4),[1,0,0,0]);assert.throws(()=>f.report({pipelineId:foreign.pipeline.id}),error=>error.statusCode===404);
 const all=f.report();assert.equal(all.total,2);assert.equal(all.stages[0].reached,2);
});

test('deletion and numeric ID reuse cannot resurrect the old business history',()=>{
 const f=tenant(),old=deal(f);event(f,old);event(f,old,{from:f.stages[0].id,to:f.stages[2].id,status:'won',at:'2026-11-03'});run('DELETE FROM deals WHERE id=?',[old.id]);assert.equal(f.report().total,0);
 const replacement=deal(f,{id:old.id,contactId:old.contact_id});assert.notEqual(replacement.workflow_uuid,old.workflow_uuid);event(f,replacement);const report=f.report();assert.equal(report.total,1);assert.equal(report.won,0);assert.deepEqual(counts(report).slice(0,3),[1,0,0]);
});

test('manual customer selection excludes historical commercial wins without losing history, and restoring Lead recovers conversion',()=>{
 const f=tenant(),sale=deal(f,{status:'won'}),excluded=deal(f);event(f,sale,{status:'won'});event(f,excluded);run('UPDATE deals SET commercial_excluded=1 WHERE id IN(?,?)',[sale.id,excluded.id]);run("UPDATE contacts SET commercial_type='customer',qualification='customer',lifecycle='customer' WHERE id=?",[sale.contact_id]);
 const report=f.report();assert.equal(report.total,0);assert.equal(report.won,0);assert.ok(get('SELECT id FROM deals WHERE id=?',[sale.id]));run("UPDATE contacts SET commercial_type='lead' WHERE id=?",[sale.contact_id]);const restored=f.report();assert.equal(restored.total,1);assert.equal(restored.won,1);assert.equal(restored.win_rate,100);
 const customers=get("SELECT id FROM pipelines WHERE company_id=? AND kind='customers' ORDER BY id LIMIT 1",[f.company]),customerStage=get('SELECT id FROM pipeline_stages WHERE company_id=? AND pipeline_id=? ORDER BY local_position,id LIMIT 1',[f.company,customers.id]),contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,lifecycle,qualification) VALUES(?,'Customer service',?,'customer','customer','customer')",[f.company,'service:'+ ++serial]).lastInsertRowid);
 run("INSERT INTO deals(contact_id,stage_id,title,status,created_at,closed_at,value_cents,commercial_excluded) VALUES(?,?,'Service task','won','2026-11-02','2026-11-03',999999,1)",[contact,customerStage.id]);assert.equal(f.report({pipelineId:customers.id}).total,0);
});

test('no selected pipeline requests a real funnel and does not combine unrelated stage names',()=>{
 const f=tenant(),report=f.report({pipelineId:null});assert.deepEqual(report.stages,[]);assert.equal(report.total,0);assert.equal(report.win_rate,null);assert.match(report.note,/Selecione um funil/);assert.equal(report.basis,'observed_stage_history');
});
