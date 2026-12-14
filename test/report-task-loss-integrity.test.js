import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const directory=mkdtempSync(join(tmpdir(),'atenva-task-loss-integrity-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'db'),WHATSAPP_SIMULATE:'true',NODE_ENV:'test'});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {workflowEtag}=await import('../src/pipeline-workflow.js');
const {lossReasonMetrics}=await import('../src/loss-reasons.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());

async function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Tasks and losses',?,'active')",[`task-loss-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1),(?,2,'agent',1)",[company,company]);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}};
 const api=(method,path,body={},headers={})=>routeApi({method,headers},null,new URL(`http://fixture/api/${path}`),body,context);
 const pipeline=await api('POST','pipelines',{name:`Funil ${serial}`,stages:['Entrada','Proposta','Perdido']});
 const stages=(await api('GET',`pipeline?pipeline_id=${pipeline.id}`)).stages;
 const reason=(await api('GET','loss-reasons')).find(row=>!row.requires_details);
 const report=(day=today,extra='')=>api('GET',`insights/dashboard?start=${day}&end=${day}${extra}`);
 const create=async({owner=1,stage=stages[0].id}={})=>{
  const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Contato',?,'lead')",[company,`task-loss-person-${++serial}`]).lastInsertRowid);
  const business=await api('POST','deals',{contact_id:contact,stage_id:stage,title:`Negócio ${serial}`,value_cents:10000});
  return patch(business.id,{owner_id:owner});
 };
 const patch=async(id,body)=>{const current=await api('GET',`deals/${id}`);return api('PATCH',`deals/${id}`,body,{'if-match':workflowEtag(current),'idempotency-key':randomUUID()});};
 return {company,api,pipeline,stages,reason,report,create,patch};
}
const sum=(rows,key)=>rows.reduce((total,row)=>total+Number(row[key]||0),0);

test('dated loss reasons reconcile with closed losses and retain an undated legacy loss only in lifetime views',async()=>{
 const f=await fixture(),foreign=await fixture(),deal=await f.create();
 await f.patch(deal.id,{status:'lost',lost_reason_id:f.reason.id,recovery_strategy:'arquivar'});
 run("UPDATE deals SET closed_at='2026-11-02T02:59:59Z',updated_at='2026-12-01T12:00:00Z' WHERE id=?",[deal.id]);
 const undated=await f.create();
 await f.patch(undated.id,{status:'lost',lost_reason_id:f.reason.id,recovery_strategy:'arquivar'});
 run("UPDATE deals SET closed_at=NULL,updated_at='2026-11-01T12:00:00Z' WHERE id=?",[undated.id]);
 const second=await f.create({owner:2});
 await f.patch(second.id,{status:'lost',lost_reason_id:f.reason.id,recovery_strategy:'arquivar'});
 run("UPDATE deals SET closed_at='2026-11-01' WHERE id=?",[second.id]);
 const other=await foreign.create();
 await foreign.patch(other.id,{status:'lost',lost_reason_id:foreign.reason.id,recovery_strategy:'arquivar'});
 run("UPDATE deals SET closed_at='2026-11-01' WHERE id=?",[other.id]);
 const q=`&pipeline=${f.pipeline.id}&owner=1`;
 const before=await f.report('2026-11-01',q);
 assert.equal(before.closed.lost,1);assert.equal(sum(before.overview.loss_reasons,'value'),1);assert.equal(sum(before.overview.loss_reasons,'amount_cents'),10000);
 assert.equal(sum(before.overview.recovery,'value'),1);
 assert.equal(sum(lossReasonMetrics(f.company,{owner:1,pipelineId:f.pipeline.id}),'value'),2);
 assert.equal(sum((await f.report('2026-11-01',`&pipeline=${f.pipeline.id}`)).overview.loss_reasons,'value'),2);
 await f.patch(deal.id,{value_cents:25000});
 await f.api('PATCH',`loss-reasons/${f.reason.id}`,{name:'Projeto adiado'});
 const edited=await f.report('2026-11-01',q);
 assert.equal(edited.closed.lost,1);assert.deepEqual(edited.overview.loss_reasons.map(({label,value,amount_cents})=>({label,value,amount_cents})),[{label:'Projeto adiado',value:1,amount_cents:25000}]);
 assert.equal(sum((await f.report(today,q)).overview.loss_reasons,'value'),0);
 const reopened=await f.api('POST',`deals/${deal.id}/reopen`,{to_stage_id:f.stages[0].id},{'if-match':workflowEtag(await f.api('GET',`deals/${deal.id}`)),'idempotency-key':randomUUID()});
 assert.equal(reopened.deal.status,'open');
 const after=await f.report('2026-11-01',q);assert.equal(after.closed.total,0);assert.equal(sum(after.overview.loss_reasons,'value'),0);
 assert.equal(sum(lossReasonMetrics(f.company,{owner:1,pipelineId:f.pipeline.id}),'value'),1);
 assert.equal(get('SELECT closed_at FROM deals WHERE id=?',[undated.id]).closed_at,null);
});

test('task report counts follow real completion, due-date and business-funnel mutations without counting imported calendar-only events',async()=>{
 const f=await fixture(),business=await f.create();
 const task=await f.api('POST','tasks',{deal_id:business.id,title:'Conferir proposta',assigned_to:1,due_at:`${today}T12:00:00-03:00`,type:'followup'});
 run("INSERT INTO tasks(company_id,title,assigned_to,due_at,created_by,google_event_id) VALUES(?,'Evento externo',1,?,'system','calendar-only')",[f.company,`${today}T12:00:00-03:00`]);
 const q=`&pipeline=${f.pipeline.id}&owner=1`;
 assert.equal((await f.report(today,q)).tasks.pending_in_period,1);
 assert.equal((await f.report()).tasks.pending_in_period,1);
 await f.api('PATCH','tasks/bulk',{ids:[task.id],action:'complete'});
 const completed=await f.report(today,q);assert.equal(completed.tasks.completed,1);assert.equal(Number(completed.tasks.pending_in_period||0),0);
 const overview=await f.api('GET',`dashboard?start=${today}&end=${today}`);assert.equal(overview.metrics.completed_tasks,1);assert.equal(overview.metrics.pending_tasks,0);
 const next=new Date(`${today}T12:00:00Z`);next.setUTCDate(next.getUTCDate()+1);const nextDay=next.toISOString().slice(0,10);
 await f.api('PATCH','tasks/bulk',{ids:[task.id],action:'update',due_at:`${nextDay}T01:30:00Z`});
 run("UPDATE tasks SET status='pending',completed_at=NULL,google_event_id='crm-linked',created_by='system' WHERE id=?",[task.id]);
 assert.equal((await f.report(today,q)).tasks.pending_in_period,1); // 22:30 in São Paulo on the selected day.
 const other=await f.api('POST','pipelines',{name:'Destino',stages:['Entrada','Proposta']});
 const stages=(await f.api('GET',`pipeline?pipeline_id=${other.id}`)).stages;
 await f.patch(business.id,{pipeline_id:other.id,stage_id:stages[0].id});
 assert.equal(Number((await f.report(today,q)).tasks.pending_in_period||0),0);
 assert.equal((await f.report(today,`&pipeline=${other.id}&owner=1`)).tasks.pending_in_period,1);
 assert.equal((await f.report()).tasks.pending_in_period,1);
 await f.api('DELETE','tasks/bulk',{ids:[task.id]});
 assert.equal(Number((await f.report()).tasks.pending_in_period||0),0);
});

test('pending, rejected and commercially excluded lost cards cannot inflate the eligible closing cohort',async()=>{
 const f=await fixture();
 for(const state of ['approved','pending','rejected','commercially-excluded']){
  const business=await f.create();
  await f.patch(business.id,{status:'lost',lost_reason_id:f.reason.id,recovery_strategy:'arquivar'});
  run("UPDATE deals SET closed_at='2026-11-01',admission_status=?,commercial_excluded=? WHERE id=?",[state==='commercially-excluded'?'approved':state,state==='commercially-excluded'?1:0,business.id]);
 }
 for(const query of ['',`&owner=1&pipeline=${f.pipeline.id}`]){
  const report=await f.report('2026-11-01',query);
  assert.equal(report.closed.total,1);assert.equal(report.closed.lost,1);
  assert.equal(sum(report.overview.loss_reasons,'value'),1);assert.equal(sum(report.overview.loss_reasons,'amount_cents'),10000);
  assert.equal(sum(report.overview.recovery,'value'),1);
 }
 assert.equal(sum(lossReasonMetrics(f.company),'value'),1);
 const overview=await f.api('GET','dashboard?start=2026-11-01&end=2026-11-01');
 assert.equal(sum(overview.loss_reasons,'value'),1);
});
