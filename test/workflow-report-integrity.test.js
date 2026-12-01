import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-workflow-report-'));
for(const name of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_|AI_|OPENAI_|VERCEL_)/.test(name)||name==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[name];
Object.assign(process.env,{DATABASE_PATH:join(directory,'crm.sqlite'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {workflowAnalytics}=await import('../src/pipeline-workflow.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function tenant(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Workflow report',?,'active')",['workflow-report-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);
 const pipeline=get("SELECT * FROM pipelines WHERE company_id=? AND kind='sales' ORDER BY id LIMIT 1",[company]),stages=all('SELECT id,name FROM pipeline_stages WHERE company_id=? AND pipeline_id=? ORDER BY local_position,id',[company,pipeline.id]);
 const owner=Number(run("INSERT INTO users(name,email,role,is_active) VALUES('Workflow owner',?,'agent',1)",[`workflow-owner-${++serial}@fixture.test`]).lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[company,owner]);
 return {company,pipeline,stages,owner,report(options={}){return workflowAnalytics(company,new URL('http://report.local/?'+new URLSearchParams({start:'2026-11-01',end:'2026-11-30',...options})));}};
}
function deal(f,{owner=f.owner}={}){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Workflow person',?,'lead')",[f.company,'workflow-person:'+ ++serial]).lastInsertRowid),id=Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,created_at) VALUES(?,?,?,'Workflow opportunity','2026-11-01')",[contact,f.stages[0].id,owner]).lastInsertRowid),d=get('SELECT * FROM deals WHERE id=?',[id]);run('DELETE FROM workflow_stage_history WHERE deal_uuid=?',[d.workflow_uuid]);return d;
}
function history(f,d,{from=null,to=0,at='2026-11-01T12:00:00Z',status='open',actor='system',pipeline=f.pipeline.id}={}){
 return Number(run("INSERT INTO workflow_stage_history(company_id,contact_id,deal_id,original_deal_id,deal_uuid,from_stage_id,to_stage_id,from_name,to_name,to_status,deal_version,pipeline_id,initiated_by_type,reason,context,occurred_at) VALUES(?,?,?,?,?,?,?,?,?,?,1,?,?,'Observed reporting fixture',?,?)",[f.company,d.contact_id,d.id,d.id,d.workflow_uuid,from===null?null:f.stages[from].id,f.stages[to].id,from===null?null:f.stages[from].name,f.stages[to].name,status,pipeline,actor,from===null?'{"created":1}':'{}',at]).lastInsertRowid);
}
function dead(f,d,at){return Number(run("INSERT INTO workflow_events(company_id,contact_id,deal_id,deal_uuid,expected_stage_id,event_type,source,source_event_id,status,occurred_at) VALUES(?,?,?,?,?,'LEAD_QUALIFIED','CRM',?,'dead',?)",[f.company,d.contact_id,d.id,d.workflow_uuid,f.stages[0].id,'report-event:'+ ++serial,at]).lastInsertRowid);}

test('status-only outcomes do not inflate movement counts or split time spent in a stage',()=>{
 const f=tenant(),d=deal(f);history(f,d);history(f,d,{from:0,to:0,at:'2026-11-02T12:00:00Z',status:'won'});history(f,d,{from:0,to:1,at:'2026-11-03T12:00:00Z',actor:'human'});history(f,d,{from:1,to:1,at:'2026-11-04T12:00:00Z',status:'lost'});history(f,d,{from:1,to:2,at:'2026-11-05T12:00:00Z'});
 for(const options of [{},{pipeline:f.pipeline.id}]){
  const report=f.report(options);assert.equal(report.manual_moves,1);assert.equal(report.automatic_moves,1);const first=report.stages.find(stage=>stage.stage===f.stages[0].name),second=report.stages.find(stage=>stage.stage===f.stages[1].name);assert.equal(first.entered,1);assert.equal(first.exited,1);assert.equal(first.average_minutes,2880);assert.equal(second.entered,1);assert.equal(second.exited,1);assert.equal(second.average_minutes,2880);
 }
});

test('workflow dates honor São Paulo midnight and civil dates for movements, suggestions and SLA alerts',()=>{
 const f=tenant(),d=deal(f),entry=history(f,d,{at:'2026-11-01'});history(f,d,{from:0,to:1,at:'2026-11-02T02:59:59Z',actor:'human'});history(f,d,{from:1,to:2,at:'2026-11-02T03:00:00Z',actor:'human'});
 const event=dead(f,d,'2026-11-01');run("INSERT INTO workflow_suggestions(company_id,contact_id,deal_id,event_id,rule_id,rule_revision,from_stage_id,to_stage_id,expected_version,confidence,reason,created_at) VALUES(?,?,?,?,1,1,?,?,1,1,'Report fixture','2026-11-01')",[f.company,d.contact_id,d.id,event,f.stages[0].id,f.stages[1].id]);run("INSERT INTO workflow_alerts(company_id,contact_id,deal_id,history_id,kind,title,created_at) VALUES(?,?,?,?,'sla_warning','Report fixture','2026-11-01')",[f.company,d.contact_id,d.id,entry]);
 const report=f.report({end:'2026-11-01',pipeline:f.pipeline.id});assert.equal(report.manual_moves,1);assert.equal(report.suggestions.pending,1);assert.equal(report.sla.warnings,1);assert.equal(report.dead_events,1);assert.equal(report.stages.find(stage=>stage.stage===f.stages[0].name).entered,1);assert.equal(report.stages.find(stage=>stage.stage===f.stages[0].name).average_minutes,1440);assert.ok(!report.stages.some(stage=>stage.stage===f.stages[2].name));
});

test('dead events obey the same date, owner, organization and pipeline filters as movement metrics',()=>{
 const f=tenant(),other=tenant(),d=deal(f),unassigned=deal(f,{owner:null}),foreign=deal(other);dead(f,d,'2026-11-01T04:00:00Z');dead(f,d,'2026-11-01T02:59:59Z');dead(f,d,'2026-11-03T04:00:00Z');dead(f,unassigned,'2026-11-01T04:00:00Z');dead(other,foreign,'2026-11-01T04:00:00Z');
 for(const options of [{},{pipeline:f.pipeline.id}])assert.equal(f.report({...options,owner:f.owner,end:'2026-11-01'}).dead_events,1);
 assert.equal(f.report({end:'2026-11-01'}).dead_events,2);assert.throws(()=>f.report({start:'2026-11-31'}),error=>error.statusCode===400);
});

test('foreign pipeline history cannot contribute moves or become a residence predecessor',()=>{
 const f=tenant(),foreign=tenant(),d=deal(f);history(f,d);history(f,d,{from:0,to:1,at:'2026-11-02T12:00:00Z',actor:'human',pipeline:foreign.pipeline.id});history(f,d,{from:0,to:2,at:'2026-11-03T12:00:00Z',actor:'human'});
 for(const options of [{},{pipeline:f.pipeline.id}]){const report=f.report(options);assert.equal(report.manual_moves,1);assert.ok(report.stages.every(stage=>stage.pipeline_id===f.pipeline.id));assert.equal(report.stages.find(stage=>stage.stage===f.stages[0].name).average_minutes,2880);}
});
