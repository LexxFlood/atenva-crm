import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const folder=mkdtempSync(join(tmpdir(),'pipeline-report-mutations-'));
Object.assign(process.env,{DATABASE_PATH:join(folder,'db'),WHATSAPP_SIMULATE:'true',NODE_ENV:'test'});
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {workflowEtag}=await import('../src/pipeline-workflow.js');
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let serial=0;
async function tenant(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Live pipeline reports',?,'active')",[`live-pipeline-reports-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1),(?,2,'agent',1)",[company,company]);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}};
 const api=(method,path,body={},headers={})=>routeApi({method,headers},null,new URL(`http://fixture/api/${path}`),body,context);
 const pipeline=await api('POST','pipelines',{name:`Processo comercial ${serial}`,stages:['Entrada','Contato','Ganho','Perdido']}),stages=(await api('GET',`pipeline?pipeline_id=${pipeline.id}`)).stages;
 run('UPDATE pipeline_stages SET probability=25 WHERE id=?',[stages[0].id]);run('UPDATE pipeline_stages SET probability=75 WHERE id=?',[stages[1].id]);
 const report=(query='')=>api('GET',`insights/dashboard?start=${today}&end=${today}&pipeline=${pipeline.id}${query}`);
 return {company,context,api,pipeline,stages,report};
}
async function create(scope,{value=40000,contactCreated=null}={}){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,created_at) VALUES(?,'Pessoa do negócio',?,'lead',COALESCE(?,CURRENT_TIMESTAMP))",[scope.company,`live-report-person-${++serial}`,contactCreated]).lastInsertRowid);
 return scope.api('POST','deals',{contact_id:contact,stage_id:scope.stages[0].id,title:`Oportunidade ${serial}`,value_cents:value,expected_close_at:today});
}
async function patch(scope,deal,body){const current=await scope.api('GET',`deals/${deal.id}`);return scope.api('PATCH',`deals/${deal.id}`,body,{'if-match':workflowEtag(current),'idempotency-key':randomUUID()});}
const stageCount=(report,id)=>report.overview.stages.find(stage=>stage.id===id)?.value||0;
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('committed creation, movement, value and owner edits immediately change the same scoped report',async()=>{
 const scope=await tenant(),deal=await create(scope),initial=await scope.report();
 assert.equal(initial.portfolio.count,1);assert.equal(initial.portfolio.value,40000);assert.equal(initial.portfolio.weighted,10000);assert.equal(stageCount(initial,scope.stages[0].id),1);assert.equal(stageCount(initial,scope.stages[1].id),0);
 const moved=await patch(scope,deal,{stage_id:scope.stages[1].id,value_cents:60000,owner_id:2}),next=await scope.report();
 assert.equal(moved.stage_id,scope.stages[1].id);assert.equal(next.portfolio.count,1);assert.equal(next.portfolio.value,60000);assert.equal(next.portfolio.weighted,45000);assert.equal(stageCount(next,scope.stages[0].id),0);assert.equal(stageCount(next,scope.stages[1].id),1);assert.equal(next.stages.find(stage=>stage.id===scope.stages[1].id).value,60000);
 assert.equal((await scope.report('&owner=1')).portfolio.count,0);const owner=await scope.report('&owner=2');assert.equal(owner.portfolio.count,1);assert.equal(owner.portfolio.value,60000);assert.equal(stageCount(owner,scope.stages[1].id),1);
 assert.equal(initial.portfolio.value,40000);assert.equal(stageCount(initial,scope.stages[0].id),1);
});

test('loss, configured reason and reopening update closed outcomes, losses and the open portfolio without waiting',async()=>{
 const scope=await tenant(),deal=await create(scope,{value:30000}),reason=await scope.api('POST','loss-reasons',{name:'Projeto adiado'});
 const lost=await patch(scope,deal,{stage_id:scope.stages[3].id,lost_reason_id:reason.id,recovery_strategy:'arquivar'}),closed=await scope.report();
 assert.equal(lost.status,'lost');assert.equal(closed.portfolio.count,0);assert.equal(closed.closed.lost,1);assert.equal(closed.closed.total,1);assert.equal(stageCount(closed,scope.stages[3].id),1);assert.deepEqual(closed.overview.loss_reasons.map(({label,value})=>({label,value})),[{label:'Projeto adiado',value:1}]);assert.equal(closed.overview.recovery.find(row=>row.label==='arquivar').value,1);
 const reopened=await scope.api('POST',`deals/${deal.id}/reopen`,{to_stage_id:scope.stages[1].id},{'if-match':workflowEtag(lost),'idempotency-key':randomUUID()}),current=await scope.report();
 assert.equal(reopened.deal.status,'open');assert.equal(current.portfolio.count,1);assert.equal(current.portfolio.value,30000);assert.equal(current.closed.total,0);assert.equal(Number(current.closed.lost||0),0);assert.equal(stageCount(current,scope.stages[3].id),0);assert.equal(stageCount(current,scope.stages[1].id),1);assert.deepEqual(current.overview.loss_reasons,[]);assert.deepEqual(current.overview.recovery,[]);
});

test('deleting a card removes it from current stage and portfolio aggregates while preserving its archive',async()=>{
 const scope=await tenant(),deal=await create(scope,{value:80000}),other=await create(scope,{value:10000});
 assert.equal((await scope.report()).portfolio.value,90000);
 await scope.api('DELETE',`deals/${deal.id}`,{},{'if-match':workflowEtag(deal),'idempotency-key':randomUUID()});
 const current=await scope.report();assert.equal(current.portfolio.count,1);assert.equal(current.portfolio.value,10000);assert.equal(stageCount(current,scope.stages[0].id),1);assert.equal(current.monthly_started.reduce((sum,row)=>sum+row.total,0),1);assert.ok(get('SELECT id FROM deals WHERE id=?',[other.id]));
 const archived=await scope.api('GET',`pipeline?pipeline_id=${scope.pipeline.id}&status=deleted`);assert.equal(archived.deals.length,1);assert.equal(archived.deals[0].workflow_uuid,deal.workflow_uuid);
});

test('won changes preserve the selected Lead, configured service follow-up and genuine revenue',async()=>{
 const scope=await tenant(),entry=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='customers' ORDER BY s.local_position,s.id LIMIT 1",[scope.company]);await scope.api('PUT','pipeline-outcome-rules',{pipeline_id:scope.pipeline.id,won_stage_id:entry.id});const deal=await create(scope,{value:125000}),won=await patch(scope,deal,{stage_id:scope.stages[2].id,owner_id:1}),sales=await scope.report();
 assert.equal(won.commercial_type,'lead');assert.equal(won.historical_commercial_won,1);assert.equal(won.commercial_excluded,0);assert.equal(sales.portfolio.count,0);assert.equal(sales.closed.won,1);assert.equal(sales.closed.revenue,125000);assert.equal(sales.overview.win_rate.won,1);assert.equal(stageCount(sales,scope.stages[2].id),1);assert.equal(sales.monthly_revenue.reduce((sum,row)=>sum+row.value,0),125000);assert.equal(sales.team.find(row=>row.owner_id===1).revenue,125000);
 const customer=get("SELECT d.*,s.pipeline_id FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id WHERE d.contact_id=? AND p.company_id=? AND p.kind='customers'",[deal.contact_id,scope.company]);assert.ok(customer);
 const customerReport=await scope.api('GET',`insights/dashboard?start=${today}&end=${today}&pipeline=${customer.pipeline_id}`);assert.equal(customerReport.portfolio.count,1);assert.equal(customerReport.closed.revenue,0);assert.equal(customerReport.overview.win_rate.won,0);
 const ledger=await scope.api('GET',`revenue/analytics?start=${today}&end=${today}&pipeline=${scope.pipeline.id}`);assert.equal(ledger.overview.revenue_cents,125000);
 await scope.api('DELETE',`deals/${deal.id}`,{},{'if-match':workflowEtag(won),'idempotency-key':randomUUID()});
 assert.equal((await scope.report()).closed.revenue,0);assert.equal((await scope.api('GET',`revenue/analytics?start=${today}&end=${today}&pipeline=${scope.pipeline.id}`)).overview.revenue_cents,125000);
});

test('pipeline mutations never enter another tenant, another funnel or another civil-day range',async()=>{
 const scope=await tenant(),foreign=await tenant(),deal=await create(scope,{value:12000});await create(foreign,{value:999999});
 const another=await scope.api('POST','pipelines',{name:'Outro processo independente',stages:['Entrada','Contato']}),otherStage=(await scope.api('GET',`pipeline?pipeline_id=${another.id}`)).stages[0].id,otherPerson=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Outra pessoa',?,'lead')",[scope.company,`live-report-other-${++serial}`]).lastInsertRowid);await scope.api('POST','deals',{contact_id:otherPerson,stage_id:otherStage,title:'Outro funil',value_cents:888888});
 await patch(scope,deal,{stage_id:scope.stages[1].id,value_cents:18000});const current=await scope.report();assert.equal(current.portfolio.value,18000);assert.equal(current.portfolio.count,1);assert.equal((await foreign.report()).portfolio.value,999999);
 const outside=await scope.api('GET',`insights/dashboard?start=2001-01-01&end=2001-01-01&pipeline=${scope.pipeline.id}`);assert.equal(outside.portfolio.count,0);assert.ok(outside.overview.stages.every(stage=>stage.value===0));
 await assert.rejects(()=>scope.report(`&owner=999999`),error=>error.statusCode===400);await assert.rejects(()=>scope.api('GET',`insights/dashboard?start=${today}&end=${today}&pipeline=${foreign.pipeline.id}`),error=>error.statusCode===404);
});

test('staff classification removes commercial counts immediately without deleting the contact or its messages',async()=>{
 const scope=await tenant(),deal=await create(scope,{value:4000}),conversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'human')",[deal.contact_id]).lastInsertRowid);run("INSERT INTO messages(conversation_id,direction,sender_type,content,status) VALUES(?,'inbound','contact','Mensagem preservada','received')",[conversation]);assert.equal((await scope.report()).portfolio.count,1);
 await scope.api('PATCH',`contacts/${deal.contact_id}/commercial-type`,{commercial_type:'staff'});const current=await scope.report();assert.equal(current.portfolio.count,0);assert.equal(current.overview.win_rate.total,0);assert.ok(current.overview.stages.every(stage=>stage.value===0));assert.equal(current.closed.revenue,0);assert.equal(all('SELECT id FROM messages WHERE conversation_id=?',[conversation]).length,1);assert.ok(get('SELECT id FROM contacts WHERE id=?',[deal.contact_id]));
});

test('workflow movement, conversation fields and bulk updates feed the same report without endpoint-specific synchronization',async()=>{
 const scope=await tenant(),first=await create(scope,{value:10000}),second=await create(scope,{value:20000});
 await scope.api('POST',`deals/${first.id}/move`,{to_stage_id:scope.stages[1].id},{'if-match':workflowEtag(first),'idempotency-key':randomUUID()});
 const moved=await scope.report();assert.equal(stageCount(moved,scope.stages[0].id),1);assert.equal(stageCount(moved,scope.stages[1].id),1);
 const conversation=Number(run("INSERT INTO conversations(contact_id,mode) VALUES(?,'human')",[second.contact_id]).lastInsertRowid);
 await scope.api('PATCH',`conversations/${conversation}/business-fields`,{deal_id:second.id,expected_deal_uuid:second.workflow_uuid,expected_version:workflowEtag(second),expected_contact_type:'lead',stage_id:scope.stages[1].id},{'if-match':workflowEtag(second),'idempotency-key':randomUUID()});
 const fromConversation=await scope.report();assert.equal(stageCount(fromConversation,scope.stages[0].id),0);assert.equal(stageCount(fromConversation,scope.stages[1].id),2);assert.equal(fromConversation.portfolio.value,30000);
 const ids=[first.id,second.id];await scope.api('POST','deals/bulk',{ids,pipeline_id:scope.pipeline.id,action:'stage',stage_id:scope.stages[0].id},{'idempotency-key':randomUUID()});const bulk=await scope.report();assert.equal(stageCount(bulk,scope.stages[0].id),2);assert.equal(stageCount(bulk,scope.stages[1].id),0);
 const reason=(await scope.api('GET','loss-reasons')).find(reason=>!reason.requires_details);await scope.api('POST','deals/bulk',{ids,pipeline_id:scope.pipeline.id,action:'lost',lost_reason_id:reason.id},{'idempotency-key':randomUUID()});const lost=await scope.report();assert.equal(lost.portfolio.count,0);assert.equal(lost.closed.lost,2);assert.equal(lost.closed.total,2);assert.equal(lost.overview.loss_reasons.reduce((sum,row)=>sum+row.value,0),2);
});
