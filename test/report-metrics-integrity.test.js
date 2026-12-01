import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const directory=mkdtempSync(join(tmpdir(),'atenva-report-integrity-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'db'),WHATSAPP_SIMULATE:'true',NODE_ENV:'test'});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {workflowEtag}=await import('../src/pipeline-workflow.js');
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const instant=`${today}T12:00:00Z`;
let serial=0;
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
async function tenant(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Report integrity',?,'active')",[`report-integrity-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1),(?,2,'agent',1)",[company,company]);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}};
 const api=(method,path,body={},headers={})=>routeApi({method,headers},null,new URL(`http://fixture/api/${path}`),body,context);
 const pipeline=await api('POST','pipelines',{name:`Integridade ${serial}`,stages:['Entrada','Proposta','Ganho','Perdido']});
 const stages=(await api('GET',`pipeline?pipeline_id=${pipeline.id}`)).stages;
 const report=(query='')=>api('GET',`insights/dashboard?start=${today}&end=${today}${query}`);
 return {company,api,pipeline,stages,report};
}
function person(scope,{type='lead',created=instant}={}){
 return Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,created_at) VALUES(?,'Pessoa',?,?,?)",[scope.company,`report-person-${++serial}`,type,created]).lastInsertRowid);
}
async function deal(scope,{contact=person(scope),stage=scope.stages[0].id,value=10000,owner=1,created=instant}={}){
 const createdDeal=await scope.api('POST','deals',{contact_id:contact,stage_id:stage,title:`Oportunidade ${++serial}`,value_cents:value,owner_id:owner,expected_close_at:today});
 run('UPDATE deals SET created_at=? WHERE id=?',[created,createdDeal.id]);return scope.api('GET',`deals/${createdDeal.id}`);
}
async function patch(scope,business,body){const current=await scope.api('GET',`deals/${business.id}`);return scope.api('PATCH',`deals/${business.id}`,body,{'if-match':workflowEtag(current),'idempotency-key':randomUUID()});}
const count=(report,id)=>report.overview.stages.find(stage=>stage.id===id)?.value||0;
const sum=(rows,key)=>rows.reduce((total,row)=>total+Number(row[key]||0),0);

test('all-funnel distribution uses current businesses, business creation and every owned sales funnel',async()=>{
 const scope=await tenant(),other=await scope.api('POST','pipelines',{name:'Segunda operação',stages:['Recebido','Proposta']}),otherStages=(await scope.api('GET',`pipeline?pipeline_id=${other.id}`)).stages;
 const contact=person(scope,{created:'2001-01-01'}),first=await deal(scope,{contact,value:10000}),second=await deal(scope,{contact,stage:otherStages[0].id,value:20000});
 person(scope); // A person without a business cannot create a stage entry.
 await deal(scope,{created:'2001-01-01'});
 const initial=await scope.report();
 assert.equal(initial.overview.stage_basis,'current_business_stage');
 assert.equal(count(initial,scope.stages[0].id),1);assert.equal(count(initial,otherStages[0].id),1);
 assert.equal(sum(initial.overview.stages,'value'),2);assert.equal(initial.overview.win_rate.total,2);
 assert.equal(sum(initial.overview.stages,'current_value'),initial.portfolio.count);
 assert.equal(sum(initial.overview.stages,'amount'),initial.portfolio.value);
 await patch(scope,first,{stage_id:scope.stages[1].id,value_cents:30000,owner_id:2});
 const moved=await scope.report();assert.equal(count(moved,scope.stages[0].id),0);assert.equal(count(moved,scope.stages[1].id),1);assert.equal(count(moved,otherStages[0].id),1);
 assert.equal(sum(moved.overview.stages,'value'),2);assert.equal(sum(moved.overview.stages,'amount'),50000);
 const mine=await scope.report('&owner=1'),agent=await scope.report('&owner=2');
 assert.equal(sum(mine.overview.stages,'value')+sum(agent.overview.stages,'value'),2);
 assert.equal(sum(mine.overview.stages,'amount')+sum(agent.overview.stages,'amount'),moved.portfolio.value);
 assert.equal(count(await scope.report(`&pipeline=${other.id}`),otherStages[0].id),1);
 assert.ok(second.id);
});

test('successful Lead sale keeps its cohort and configured service history while all manually selected non-Lead types stay excluded',async()=>{
 const scope=await tenant(),entry=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='customers' ORDER BY s.local_position,s.id LIMIT 1",[scope.company]);await scope.api('PUT','pipeline-outcome-rules',{pipeline_id:scope.pipeline.id,won_stage_id:entry.id});const business=await deal(scope,{value:25000});
 await patch(scope,business,{stage_id:scope.stages[2].id});
 const selected=await scope.report(`&pipeline=${scope.pipeline.id}`),global=await scope.report();
 for(const report of [selected,global]){
  assert.equal(sum(report.monthly_started,'total'),1);assert.equal(sum(report.monthly_started,'won'),1);
  assert.equal(sum(report.monthly_started,'open')+sum(report.monthly_started,'won')+sum(report.monthly_started,'lost'),sum(report.monthly_started,'total'));
  assert.equal(sum(report.sources,'total'),1);assert.equal(sum(report.sources,'won'),1);assert.equal(report.tracking.total,1);
  assert.equal(count(report,scope.stages[2].id),1);assert.deepEqual(report.overview.win_rate,{won:1,total:1,percentage:100});
 }
 const customer=get("SELECT d.id,s.pipeline_id FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id WHERE d.contact_id=? AND p.kind='customers'",[business.contact_id]);
 run("UPDATE deals SET status='won',closed_at=?,created_at=? WHERE id=?",[instant,instant,customer.id]);
 const service=await scope.report(`&pipeline=${customer.pipeline_id}`);
 assert.equal(sum(service.monthly_started,'total'),1);assert.equal(sum(service.monthly_started,'won'),1);assert.equal(service.closed.revenue,0);
 await scope.api('PATCH',`contacts/${business.contact_id}/commercial-type`,{commercial_type:'staff'});
 for(const after of [await scope.report(),await scope.report(`&pipeline=${scope.pipeline.id}`)]){assert.equal(sum(after.monthly_started,'total'),0);assert.equal(after.sources.length,0);assert.equal(after.tracking.total,0);assert.equal(after.overview.win_rate.total,0);assert.equal(after.closed.revenue,0);assert.ok(get('SELECT id FROM deals WHERE id=?',[business.id]));}
});

test('forecast buckets use São Paulo civil days for timestamps and preserve all-day close dates',async()=>{
 const scope=await tenant(),a=await deal(scope,{value:10000}),b=await deal(scope,{value:20000}),c=await deal(scope,{value:40000});
 const next=new Date(`${today}T12:00:00Z`);next.setUTCDate(next.getUTCDate()+1);
 run('UPDATE deals SET expected_close_at=? WHERE id=?',[`${next.toISOString().slice(0,10)}T01:30:00Z`,a.id]);
 run('UPDATE deals SET expected_close_at=? WHERE id=?',[today,b.id]);
 run('UPDATE deals SET expected_close_at=? WHERE id=?',[`${today}T01:30:00Z`,c.id]);
 const report=await scope.report();assert.equal(sum(report.forecast,'count'),2);assert.equal(sum(report.forecast,'value'),30000);
 assert.ok(report.forecast.every(row=>row.month===today.slice(0,7)));
});

test('service activity and waiting ignore reactions, failed sends and replay insertion order',async()=>{
 const scope=await tenant(),business=await deal(scope),conversation=Number(run("INSERT INTO conversations(contact_id,assigned_to,status,mode,created_at) VALUES(?,1,'open','human','2001-01-01')",[business.contact_id]).lastInsertRowid);
 const message=(direction,sender,type,status,time)=>run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status,created_at) VALUES(?,?,?,?,'Service fixture',?,?)",[conversation,direction,sender,type,status,time]);
 message('inbound','contact','text','received',`${today}T12:00:00Z`);
 message('outbound','human','text','failed',`${today}T12:01:00Z`);
 message('outbound','human','reaction','sent',`${today}T12:02:00Z`);
 message('outbound','human','text','sent',`${today}T11:00:00Z`); // An older replay receives a newer database ID.
 const current=await scope.report(),selected=await scope.report(`&pipeline=${scope.pipeline.id}`);
 for(const report of [current,selected]){assert.equal(report.service.active,1);assert.equal(report.service.awaiting,1);assert.equal(report.service.human,1);}
 message('outbound','human','text','sent',`${today}T12:03:00Z`);
 const answered=await scope.report();assert.equal(answered.service.active,1);assert.equal(answered.service.awaiting,0);
 run("UPDATE messages SET type='reaction' WHERE conversation_id=?",[conversation]);
 assert.equal((await scope.report()).service.active,0);
});

test('stage and source breakdowns conserve the complete matching population beyond former display limits',async()=>{
 const scope=await tenant();
 for(let index=0;index<13;index++){
  const pipeline=await scope.api('POST','pipelines',{name:`Canal ${index}`,stages:['Entrada','Proposta']}),stage=(await scope.api('GET',`pipeline?pipeline_id=${pipeline.id}`)).stages[0].id;
  const source=Number(run("INSERT INTO company_lead_sources(company_id,code,name,name_key,position) VALUES(?,?,?,?,?)",[scope.company,`integrity-${index}`,`Origem ${index}`,`origem-${index}`,index+100]).lastInsertRowid),business=await deal(scope,{stage});
  run('UPDATE deals SET lead_source_id=? WHERE id=?',[source,business.id]);
 }
 const report=await scope.report();assert.equal(report.portfolio.count,13);assert.equal(sum(report.stages,'count'),13);assert.equal(report.sources.length,13);assert.equal(sum(report.sources,'total'),13);assert.equal(report.tracking.total,13);
});

test('stale business counts measure seven elapsed days without dropping the threshold day',async()=>{
 const scope=await tenant(),stale=await deal(scope),recent=await deal(scope);
 run("UPDATE deals SET updated_at=datetime('now','-7 days','-1 minute') WHERE id=?",[stale.id]);
 run("UPDATE deals SET updated_at=datetime('now','-7 days','+1 minute') WHERE id=?",[recent.id]);
 const report=await scope.report(`&pipeline=${scope.pipeline.id}`);assert.equal(report.portfolio.stale,1);assert.equal(sum(report.stages,'stale'),1);assert.equal(sum(report.overview.stages,'stale'),1);
});

test('hidden stages keep their factual businesses without introducing empty hidden stages',async()=>{
 const scope=await tenant();await deal(scope);
 for(const stage of [scope.stages[0].id,scope.stages[1].id])run('INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) SELECT ?,id,display_name,local_position,0 FROM pipeline_stages WHERE id=?',[scope.company,stage]);
 for(const report of [await scope.report(),await scope.report(`&pipeline=${scope.pipeline.id}`)]){
  assert.equal(count(report,scope.stages[0].id),1);assert.equal(report.overview.stages.some(stage=>stage.id===scope.stages[1].id),false);
  assert.equal(sum(report.overview.stages,'value'),report.overview.win_rate.total);assert.equal(sum(report.overview.stages,'current_value'),report.portfolio.count);
 }
});

test('qualification retains genuinely converted acquisition customers once per person within contact date, funnel and owner',async()=>{
 const scope=await tenant(),contact=person(scope),business=await deal(scope,{contact}),selected=`&pipeline=${scope.pipeline.id}`;
 for(const report of [await scope.report(),await scope.report(selected)])assert.deepEqual({...report.overview.totals},{lead:1,mql:0,sql:0,customer:0});
 await patch(scope,business,{stage_id:scope.stages[2].id,owner_id:1});
 for(const report of [await scope.report(),await scope.report(selected),await scope.report(selected+'&owner=1')])assert.deepEqual({...report.overview.totals},{lead:0,mql:0,sql:0,customer:1});
 // Multiple genuine historical sales are two businesses and one qualified person.
 run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,created_at,closed_at,commercial_excluded,historical_commercial_won) SELECT contact_id,stage_id,owner_id,'Outra venda histórica','won',value_cents,created_at,closed_at,1,1 FROM deals WHERE id=?",[business.id]);
 assert.equal((await scope.report(selected)).overview.totals.customer,1);
 assert.equal((await scope.report(selected)).overview.win_rate.won,2);
 const manual=person(scope,{type:'customer'}),customerStage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='customers' ORDER BY s.id LIMIT 1",[scope.company]).id;
 run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,created_at,closed_at,commercial_excluded) VALUES(?,?,1,'Atendimento concluído','won',900000,?,?,1)",[manual,customerStage,instant,instant]);
 assert.equal((await scope.report()).overview.totals.customer,1,'A customer service result cannot create an acquisition conversion.');
 const other=await scope.api('POST','pipelines',{name:'Outra qualificação',stages:['Entrada','Ganho']}),otherStages=(await scope.api('GET',`pipeline?pipeline_id=${other.id}`)).stages,otherContact=person(scope),otherBusiness=await deal(scope,{contact:otherContact,stage:otherStages[0].id,owner:2});
 await patch(scope,otherBusiness,{stage_id:otherStages[1].id,owner_id:2});
 assert.equal((await scope.report()).overview.totals.customer,2);
 assert.equal((await scope.report('&owner=1')).overview.totals.customer,1);assert.equal((await scope.report('&owner=2')).overview.totals.customer,1);
 assert.equal((await scope.report(selected+'&owner=2')).overview.totals.customer,0);assert.equal((await scope.report(`&pipeline=${other.id}&owner=1`)).overview.totals.customer,0);
 const old=person(scope,{created:'2001-01-01'}),oldBusiness=await deal(scope,{contact:old});await patch(scope,oldBusiness,{stage_id:scope.stages[2].id,owner_id:1});
 assert.equal((await scope.report(selected)).overview.totals.customer,1,'A new sale does not change the contact creation date cohort.');
 const foreign=await tenant(),foreignBusiness=await deal(foreign);await patch(foreign,foreignBusiness,{stage_id:foreign.stages[2].id});
 assert.equal((await scope.report()).overview.totals.customer,2);
 for(const type of ['customer','prospect','staff','partner','other']){
  await scope.api('PATCH',`contacts/${contact}/commercial-type`,{commercial_type:type});
  assert.equal((await scope.report(selected)).overview.totals.customer,0);assert.equal((await scope.report('&owner=1')).overview.totals.customer,0);
 }
});
