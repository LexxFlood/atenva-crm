import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-report-pipeline-'));
process.env.DATABASE_PATH=join(directory,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {workflowAnalytics}=await import('../src/pipeline-workflow.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
const day='2026-11-10',instant=day+'T12:00:00Z';let serial=0;
function tenant(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Pipeline reports',?,'active')",[`pipeline-reports-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}};
 const api=(path,query='')=>{const url=new URL(`http://fixture/api/${path}?start=${day}&end=${day}`);for(const [key,value] of new URLSearchParams(query.replace(/^&/,'')))url.searchParams.set(key,value);return routeApi({method:'GET',headers:{}},null,url,{},context);};
 return {company,context,api,report:(pipeline,query='')=>api('insights/dashboard',(pipeline===undefined?'':`&pipeline=${pipeline}`)+query)};
}
function pipeline(scope,name='Custom',kind='custom'){
 const id=Number(run('INSERT INTO pipelines(company_id,name,kind) VALUES(?,?,?)',[scope.company,name,kind]).lastInsertRowid),stages=[];
 for(const [position,label] of [[1,'Entrada'],[2,'Proposta'],[3,'Sem negócios']]){
  const global=Number(get('SELECT COALESCE(MAX(position),0)+1 AS n FROM pipeline_stages').n);
  const stage=Number(run('INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color,probability) VALUES(?,?,?,?,?,?,?,50)',[scope.company,id,`reports-${++serial}`,label,global,position,['#246044','#5dba8f','#aaaaaa'][position-1]]).lastInsertRowid);
  run('INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position) VALUES(?,?,?,?)',[scope.company,stage,label,position]);stages.push(stage);
 }
 return {id,stages};
}
function contact(scope,type='lead'){
 return Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,created_at) VALUES(?,'Pipeline person',?,?,?)",[scope.company,`pipeline-person-${++serial}`,type,instant]).lastInsertRowid);
}
function deal(scope,pipeline,contactId,{stage=0,status='open',value=10000,owner=1,created=instant}={}){
 return Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,created_at,closed_at,expected_close_at,updated_at,lost_reason,recovery_strategy) VALUES(?,?,?,'Pipeline deal',?,?,?,?,?,?, 'Preço','remarketing')",[contactId,pipeline.stages[stage],owner,status,value,created,status==='open'?null:instant,day,instant]).lastInsertRowid);
}
function conversation(scope,contactId,dealId=null){
 const id=Number(run("INSERT INTO conversations(contact_id,assigned_to,status,mode,created_at) VALUES(?,1,'open','human',?)",[contactId,instant]).lastInsertRowid);
 if(dealId)run('INSERT INTO workflow_conversation_deals(company_id,conversation_id,deal_id,is_primary,selected_by) VALUES(?,?,?,1,1)',[scope.company,id,dealId]);
 run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,created_at) VALUES(?,'inbound','contact','Question','received',?)",[id,instant]);return id;
}
function task(scope,{contactId=null,dealId=null,conversationId=null,status='pending',owner=1}={}){
 return Number(run("INSERT INTO tasks(company_id,contact_id,deal_id,conversation_id,assigned_to,title,status,due_at,created_at,completed_at) VALUES(?,?,?,?,?,'Scoped task',?,?,?,?)",[scope.company,contactId,dealId,conversationId,owner,status,instant,instant,status==='completed'?instant:null]).lastInsertRowid);
}

test('pipeline validation and catalog expose only owned pipelines, and clearing selection preserves the global report',async()=>{
 const scope=tenant(),a=pipeline(scope),foreign=tenant(),foreignPipeline=pipeline(foreign);
 for(const value of ['0','-1','1.5','1e2','wat','9007199254740992'])await assert.rejects(()=>scope.report(value),error=>error.statusCode===400);
 await assert.rejects(()=>scope.report(foreignPipeline.id),error=>error.statusCode===404);
 const selected=await scope.report(a.id);assert.equal(selected.range.pipeline,a.id);assert.ok(selected.pipelines.some(row=>row.id===a.id));assert.ok(!selected.pipelines.some(row=>row.id===foreignPipeline.id));
 const global=await scope.report(),cleared=await scope.report('');assert.equal(global.range.pipeline,null);assert.deepEqual(cleared.overview,global.overview);
 assert.throws(()=>workflowAnalytics(scope.company,new URL(`http://fixture?pipeline=${foreignPipeline.id}`)),error=>error.statusCode===404);
});

test('selected funnels use real display order and zero stages, and scope all deal aggregates to their actual pipeline',async()=>{
 const scope=tenant(),a=pipeline(scope,'A'),b=pipeline(scope,'B');
 run("UPDATE pipeline_stage_settings SET display_name='Primeira proposta',local_position=0 WHERE company_id=? AND stage_id=?",[scope.company,a.stages[1]]);
 deal(scope,a,contact(scope),{stage:0,value:10000});deal(scope,a,contact(scope),{stage:1,value:20000});deal(scope,a,contact(scope),{status:'lost',value:30000});deal(scope,b,contact(scope),{value:990000});deal(scope,b,contact(scope),{status:'won',value:880000});
 const r=await scope.report(a.id);assert.equal(r.overview.stage_basis,'current_business_stage');assert.deepEqual(r.overview.stages.map(({id,label,value})=>({id,label,value})),[{id:a.stages[1],label:'Primeira proposta',value:1},{id:a.stages[0],label:'Entrada',value:2},{id:a.stages[2],label:'Sem negócios',value:0}]);
 assert.deepEqual(r.stages.map(row=>row.id),[a.stages[1],a.stages[0],a.stages[2]]);assert.equal(r.stages[2].count,0);assert.equal(r.portfolio.count,2);assert.equal(r.portfolio.value,30000);assert.equal(r.forecast[0].value,30000);assert.equal(r.monthly_started[0].total,3);assert.equal(r.closed.total,1);assert.equal(r.closed.revenue,0);assert.equal(r.sources.reduce((sum,row)=>sum+row.total,0),3);assert.equal(r.tracking.total,3);assert.equal(r.overview.loss_reasons[0].value,1);assert.equal(r.overview.recovery[0].value,1);
 const empty=await scope.report(a.id,'&start=2026-11-11&end=2026-11-11');assert.equal(empty.portfolio.count,0);assert.equal(empty.overview.stages.length,3);assert.ok(empty.overview.stages.every(row=>row.value===0));
});

test('canonical conversation binding and exact task deal win over an overlapping contact relationship',async()=>{
 const scope=tenant(),a=pipeline(scope,'A'),b=pipeline(scope,'B'),both=contact(scope),onlyA=contact(scope),onlyB=contact(scope);
 const aDeal=deal(scope,a,both),bDeal=deal(scope,b,both),otherA=deal(scope,a,onlyA);deal(scope,b,onlyB);
 const boundB=conversation(scope,both,bDeal);conversation(scope,both);conversation(scope,onlyA,otherA);conversation(scope,onlyB);
 task(scope,{contactId:both,dealId:aDeal});task(scope,{contactId:both,dealId:bDeal});task(scope,{contactId:both});task(scope,{contactId:both,conversationId:boundB});task(scope,{contactId:onlyA,status:'completed'});task(scope);
 const r=await scope.report(a.id);assert.equal(r.service.active,2);assert.equal(r.service.awaiting,2);assert.equal(r.tasks.pending_in_period,2);assert.equal(r.tasks.completed,1);assert.equal(Number(r.tasks.undated||0),0);
 const other=await scope.report(b.id);assert.equal(other.service.active,3);assert.equal(other.tasks.pending_in_period,3);assert.equal(Number(other.tasks.completed||0),0);
 const global=await scope.report();assert.equal(global.service.active,4);assert.equal(global.tasks.pending_in_period,5);
});

test('owner/date filters compose with selected pipeline and manual customer selection excludes preserved sale and service history',async()=>{
 const scope=tenant(),a=pipeline(scope,'A'),b=pipeline(scope,'B'),person=contact(scope);
 const sale=deal(scope,a,person,{status:'won',value:75000});deal(scope,a,contact(scope),{owner:null,value:5000});deal(scope,b,contact(scope),{status:'won',value:999999});
 const customerPipeline=pipeline(scope,'Service','customers'),customer=Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,created_at,closed_at,commercial_excluded) VALUES(?,?,1,'Preserved service','won',999000,?,?,1)",[person,customerPipeline.stages[0],instant,instant]).lastInsertRowid);
 conversation(scope,person,customer);task(scope,{contactId:person,dealId:customer});
 await routeApi({method:'PATCH',headers:{}},null,new URL(`http://fixture/api/contacts/${person}/commercial-type`),{commercial_type:'customer'},scope.context);
 const sales=await scope.report(a.id,'&owner=1');assert.equal(Number(sales.closed.won||0),0);assert.equal(sales.closed.revenue,0);assert.equal(sales.portfolio.count,0);assert.equal(sales.overview.win_rate.won,0);assert.equal(sales.overview.stages[0].value,0);assert.equal(sales.service.active,0);assert.equal(Number(sales.tasks.pending_in_period||0),0);
 const service=await scope.report(customerPipeline.id);assert.equal(service.service.active,0);assert.equal(Number(service.tasks.pending_in_period||0),0);assert.equal(service.closed.revenue,0);assert.equal(service.overview.win_rate.won,0);assert.equal(service.overview.stages.reduce((sum,row)=>sum+row.value,0),0);
 assert.equal(get('SELECT historical_commercial_won FROM deals WHERE id=?',[sale]).historical_commercial_won,1);assert.ok(get('SELECT id FROM deals WHERE id=?',[customer]));
 await routeApi({method:'PATCH',headers:{}},null,new URL(`http://fixture/api/contacts/${person}/commercial-type`),{commercial_type:'lead'},scope.context);
 const restored=await scope.report(a.id,'&owner=1');assert.equal(restored.closed.won,1);assert.equal(restored.closed.revenue,75000);assert.equal(restored.overview.stages[0].value,1);assert.equal((await scope.report(customerPipeline.id)).closed.revenue,0);
});

test('workflow history, SLA and dead events respect selected pipeline, owner and event period without leaking previous stages',async()=>{
 const scope=tenant(),a=pipeline(scope,'A'),b=pipeline(scope,'B'),person=contact(scope),dealId=deal(scope,a,person),other=deal(scope,b,contact(scope));
 const addHistory=(id,pipelineId,fromStage,toStage,time)=>run("INSERT INTO workflow_stage_history(company_id,contact_id,deal_id,original_deal_id,deal_uuid,from_stage_id,to_stage_id,from_name,to_name,from_status,to_status,deal_version,pipeline_id,reason,occurred_at) SELECT ?,contact_id,id,id,workflow_uuid,?,?,'Previous stage',?,'open','open',999,?,'Report visit',? FROM deals WHERE id=?",[scope.company,fromStage,toStage,pipelineId===a.id?'A entry':'B entry',pipelineId,time,id]);
 addHistory(dealId,b.id,b.stages[0],b.stages[1],day+'T11:00:00Z');addHistory(dealId,a.id,b.stages[1],a.stages[0],instant);addHistory(other,b.id,b.stages[0],b.stages[1],instant);addHistory(dealId,b.id,a.stages[0],b.stages[1],day+'T12:30:00Z');
 for(const [id,kind] of [[dealId,'sla_breach'],[other,'sla_warning']])run("INSERT INTO workflow_alerts(company_id,contact_id,deal_id,kind,title,created_at) SELECT ?,contact_id,id,?,'Report SLA',? FROM deals WHERE id=?",[scope.company,kind,instant,id]);
 for(const [id,stage,time] of [[dealId,a.stages[0],instant],[other,b.stages[0],instant],[dealId,a.stages[0],'2026-11-09T12:00:00Z']])run("INSERT INTO workflow_events(company_id,contact_id,deal_id,expected_stage_id,event_type,source,source_event_id,status,occurred_at) SELECT ?,contact_id,id,?,'MESSAGE_RECEIVED','CRM',?,'dead',? FROM deals WHERE id=?",[scope.company,stage,`report-dead-${++serial}`,time,id]);
 const r=await scope.report(a.id);assert.equal(r.workflow.automatic_moves,1);assert.equal(r.workflow.sla.breaches,1);assert.equal(r.workflow.sla.warnings,0);assert.equal(r.workflow.dead_events,1);assert.ok(r.workflow.stages.every(row=>row.pipeline_id===a.id));assert.ok(!r.workflow.stages.some(row=>row.stage==='B entry'));assert.equal(r.workflow.stages.find(row=>row.stage==='A entry').average_minutes,30);
 const otherReport=await scope.report(b.id);assert.equal(otherReport.workflow.automatic_moves,3);assert.equal(otherReport.workflow.sla.warnings,1);assert.equal(otherReport.workflow.dead_events,1);
});
test('workflow residence keeps the immediate recorded predecessor across period boundaries and backdated entries',()=>{
 const scope=tenant(),a=pipeline(scope,'A'),b=pipeline(scope,'B'),person=contact(scope),business=deal(scope,a,person),uuid=get('SELECT workflow_uuid FROM deals WHERE id=?',[business]).workflow_uuid;
 run('DELETE FROM workflow_stage_history WHERE company_id=? AND deal_uuid=?',[scope.company,uuid]);
 const add=(pipelineId,from,to,name,time,initial=0,actor='system')=>run("INSERT INTO workflow_stage_history(company_id,contact_id,deal_id,original_deal_id,deal_uuid,from_stage_id,to_stage_id,to_name,from_status,to_status,deal_version,pipeline_id,reason,initial,initiated_by_type,occurred_at) VALUES(?,?,?,?,?,?,?,?,'open','open',1,?,'Fixture predecessor',?,?,?)",[scope.company,person,business,business,uuid,from,to,name,pipelineId,initial,actor,time]);
 add(a.id,null,a.stages[0],'A entrada','2026-11-09T22:00:00Z',1);
 add(a.id,a.stages[0],a.stages[1],'A proposta','2026-11-10T12:00:00Z',0,'human');
 add(b.id,a.stages[1],b.stages[0],'B entrada','2026-11-11T10:00:00Z');
 add(a.id,b.stages[0],a.stages[0],'A entrada','2026-11-10T15:00:00Z');
 const query=id=>new URL(`http://fixture?pipeline=${id}&start=${day}&end=${day}`),first=workflowAnalytics(scope.company,query(a.id)),second=workflowAnalytics(scope.company,query(b.id));
 assert.equal(first.manual_moves,1);assert.equal(first.automatic_moves,1);assert.deepEqual(first.stages.find(row=>row.stage==='A entrada'),{stage:'A entrada',pipeline_id:a.id,entered:1,exited:1,average_minutes:840});
 assert.ok(first.stages.every(row=>row.pipeline_id===a.id));assert.deepEqual(second.stages,[{stage:'B entrada',pipeline_id:b.id,entered:0,exited:1,average_minutes:0}]);assert.equal(second.automatic_moves,0);
 assert.deepEqual(first.suggestions,{pending:0,approved:0,rejected:0,approval_rate:null});assert.deepEqual(first.sla,{warnings:0,breaches:0,open:0});
});
