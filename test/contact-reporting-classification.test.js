import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const directory=mkdtempSync(join(tmpdir(),'atenva-classification-reports-'));
process.env.DATABASE_PATH=join(directory,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {recordRevenueJourney,enqueueRevenueExport}=await import('../src/revenue-ledger.js');
const {relationshipOverview}=await import('../src/relationships.js');
const {applyRevenueSchema}=await import('../src/revenue-schema.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
const day='2026-11-10',instant=day+'T12:00:00Z',period=`start=${day}&end=${day}`;
function tenant(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Report classification',?,'active')",[`classification-report-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(company);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);
 const stages=all("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.local_position LIMIT 2",[company]);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}};
 const api=(method,path,body={})=>routeApi({method},null,new URL(`http://local/api/${path}`),body,context);
 return {company,stages,api,read:path=>api('GET',path+'?'+period)};
}
function fixture(scope,type='lead'){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,created_at) VALUES(?,'Report contact',?,?,?)",[scope.company,`report-person-${++serial}`,type,instant]).lastInsertRowid);
 const conversation=Number(run("INSERT INTO conversations(contact_id,assigned_to,mode,created_at) VALUES(?,1,'human',?)",[contact,instant]).lastInsertRowid);
 for(const [direction,time] of [['inbound',instant],['outbound',day+'T12:05:00Z'],['inbound',day+'T12:06:00Z']])run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,created_at) VALUES(?,?,?,'Report message','sent',?)",[conversation,direction,direction==='inbound'?'contact':'human',time]);
 const deals={};for(const [status,value] of [['open',10000],['won',20000],['lost',30000]])deals[status]=Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,created_at,closed_at,lost_reason,recovery_strategy) VALUES(?,?,1,'Report deal',?,?,?,?, 'Preço','remarketing')",[contact,scope.stages[0].id,status,value,instant,status==='open'?null:instant]).lastInsertRowid);
 run('UPDATE deals SET stage_id=? WHERE id=?',[scope.stages[1].id,deals.open]);
 // Record a past visit as immutable history; the real transition above remains
 // intact at its actual timestamp outside this report's selected day.
 run("INSERT INTO workflow_stage_history(company_id,contact_id,deal_id,original_deal_id,deal_uuid,from_stage_id,to_stage_id,from_name,to_name,from_status,to_status,deal_version,pipeline_id,reason,occurred_at) SELECT ?,?,id,id,workflow_uuid,?,?,'Entrada','Qualificado','open','open',999,?,'Past commercial visit',? FROM deals WHERE id=?",[scope.company,contact,scope.stages[0].id,scope.stages[1].id,scope.stages[0].pipeline_id,instant,deals.open]);
 run("INSERT INTO activities(contact_id,deal_id,actor_type,action,description,created_at) VALUES(?,?,'human','report_fixture','Commercial activity',?)",[contact,deals.open,instant]);
 run("INSERT INTO tasks(company_id,contact_id,deal_id,assigned_to,title,status,due_at,created_at) VALUES(?,?,?,1,'Report task','pending',?,?)",[scope.company,contact,deals.open,instant,instant]);
 recordRevenueJourney({companyId:scope.company,contactId:contact,conversationId:conversation,dealId:deals.open,stageId:scope.stages[0].id,eventName:'qualified_lead',dedupKey:`qualified:${serial}`,occurredAt:instant});
 recordRevenueJourney({companyId:scope.company,contactId:contact,conversationId:conversation,dealId:deals.open,stageId:scope.stages[1].id,eventName:'proposal',dedupKey:`proposal:${serial}`,occurredAt:day+'T12:01:00Z'});
 const sale=recordRevenueJourney({companyId:scope.company,contactId:contact,conversationId:conversation,dealId:deals.won,stageId:scope.stages[0].id,eventName:'sale',valueCents:20000,currency:'BRL',transactionId:`report-sale-${serial}`,dedupKey:`sale:${serial}`,occurredAt:instant});
 return {contact,conversation,deals,sale};
}

for(const type of ['staff','partner','other','customer'])test(`${type}: classification removes commercial activity and losses while preserving genuine won finances and conversations`,async()=>{
 const scope=tenant(),item=fixture(scope),foreign=tenant();fixture(foreign);
 const before=await scope.read('dashboard');assert.equal(before.metrics.new_contacts,1);assert.equal(before.metrics.open_conversations,1);assert.equal(before.metrics.pipeline_value,10000);assert.equal(before.metrics.won_deals,1);assert.equal(before.metrics.sales_value_cents,20000);assert.ok(Math.abs(before.metrics.response_minutes-5)<.001);assert.equal(before.loss_reasons[0].value,1);
 const priorRevenue=await scope.read('revenue/analytics');assert.equal(priorRevenue.overview.conversations,1);assert.equal(priorRevenue.overview.revenue_cents,20000);assert.equal(priorRevenue.overview.qualified_leads,1);
 assert.ok(priorRevenue.stage_history.length>0);assert.ok(before.recentActivities.length>0);assert.equal(before.tasks.length,1);
 const priorInsights=await scope.read('insights/dashboard');assert.equal(priorInsights.workflow.automatic_moves,1);assert.equal(priorInsights.sources[0].total,3);assert.equal(priorInsights.tasks.pending_in_period,1);
 await scope.api('PATCH',`contacts/${item.contact}/commercial-type`,{commercial_type:type});
 const after=await scope.read('dashboard');assert.equal(after.metrics.new_contacts,0);assert.equal(after.metrics.open_conversations,0);assert.equal(after.metrics.unanswered_conversations,0);assert.equal(after.metrics.pipeline_value,0);assert.equal(after.metrics.won_deals,1);assert.equal(after.metrics.sales_value_cents,20000);assert.equal(after.metrics.response_minutes,null);assert.equal(after.metrics.response_samples,0);assert.deepEqual(after.loss_reasons,[]);assert.equal(after.recentActivities.length,0);assert.equal(after.tasks.length,0);assert.equal(after.conversations.length,0);assert.equal(after.trend[0].contacts,0);assert.equal(after.trend[0].inbound,0);assert.equal(after.trend[0].outbound,0);
 const insights=await scope.api('GET',`insights/dashboard?${period}&owner=1`);assert.equal(insights.closed.won,1);assert.equal(insights.closed.revenue,20000);assert.equal(Number(insights.closed.lost||0),0);assert.equal(insights.portfolio.count,0);assert.equal(insights.service.active,0);assert.equal(Number(insights.tasks.pending_in_period||0),0);assert.equal(insights.overview.win_rate.total,type==='customer'?1:0);assert.equal(insights.sources.length,type==='customer'?1:0);assert.equal(insights.tracking.total,type==='customer'?1:0);assert.deepEqual(insights.overview.loss_reasons,[]);assert.equal(insights.workflow.automatic_moves,0);assert.equal(insights.workflow.manual_moves,0);assert.equal(insights.team[0].revenue,20000);
 const revenue=await scope.read('revenue/analytics');assert.equal(revenue.overview.conversations,type==='customer'?1:0);assert.equal(revenue.overview.conversion_rate,type==='customer'?100:0);assert.equal(revenue.overview.revenue_cents,20000);assert.equal(revenue.overview.sales,1);assert.equal(revenue.overview.qualified_leads,0);assert.equal(revenue.stages.length,0);assert.equal(revenue.stage_history.length,type==='customer'?1:0);assert.equal(revenue.losses.length,0);assert.equal(revenue.untracked.length,type==='customer'?1:0);assert.equal(revenue.recent_sales.length,1);assert.equal(revenue.sources.reduce((sum,row)=>sum+(row.conversations||0),0),type==='customer'?1:0);
 assert.equal(relationshipOverview(scope.company).summary.total,type==='customer'?1:0);
 assert.equal((await scope.api('GET','conversations')).some(row=>row.id===item.conversation),true);assert.equal(get('SELECT COUNT(*) AS n FROM messages WHERE conversation_id=?',[item.conversation]).n,3);assert.ok(get('SELECT id FROM deals WHERE id=?',[item.deals.won]));assert.equal(get('SELECT financial_eligible FROM revenue_journey_events WHERE id=?',[item.sale.id]).financial_eligible,1);
 assert.equal((await foreign.read('dashboard')).metrics.new_contacts,1);
 const outside=await scope.api('GET','insights/dashboard?start=2026-11-11&end=2026-11-11&owner=1');assert.equal(outside.closed.revenue,0);
 if(type==='customer'){
  const portfolio=get("SELECT d.id,d.stage_id FROM approved_deals d JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id WHERE d.contact_id=? AND p.kind='customers'",[item.contact]);assert.ok(portfolio);
  run("UPDATE deals SET status='won',closed_at=? WHERE id=?",[instant,portfolio.id]);
  const serviceSale=recordRevenueJourney({companyId:scope.company,contactId:item.contact,dealId:portfolio.id,eventName:'sale',valueCents:90000,currency:'BRL',transactionId:'customer-service-'+serial,dedupKey:'customer-service:'+serial,occurredAt:instant});assert.equal(serviceSale.financial_eligible,0);assert.equal((await scope.read('revenue/analytics')).overview.revenue_cents,20000);assert.equal((await scope.read('insights/dashboard')).closed.revenue,20000);
  // Legacy startup code relocated real wins to the customer pipeline. The
  // persisted financial fact still counts; the newer service card never does.
  run('UPDATE deals SET stage_id=? WHERE id=?',[portfolio.stage_id,item.deals.won]);assert.equal((await scope.read('insights/dashboard')).closed.revenue,20000);assert.equal((await scope.read('dashboard')).metrics.won_deals,1);assert.equal((await scope.read('dashboard')).metrics.sales_value_cents,20000);
 }
});

test('cold prospects enter sales activity only through an explicit deal and never increase inbound lead counts',async()=>{
 const scope=tenant(),item=fixture(scope,'prospect');
 const overview=await scope.read('dashboard');assert.equal(overview.metrics.new_contacts,0);assert.equal(overview.trend[0].contacts,0);assert.equal(overview.metrics.open_conversations,1);assert.equal(overview.metrics.pipeline_value,10000);assert.equal(overview.metricDetails.new_contacts.length,0);
 const insights=await scope.read('insights/dashboard');assert.equal(insights.portfolio.count,1);assert.equal(insights.overview.win_rate.total,3);assert.equal(insights.closed.revenue,20000);
 await scope.api('PATCH',`contacts/${item.contact}/commercial-type`,{commercial_type:'partner'});assert.equal((await scope.read('dashboard')).metrics.pipeline_value,0);
});

test('quarantined legacy wins referencing another tenant stage never enter financial totals or owner reports',async()=>{
 const scope=tenant(),genuine=fixture(scope),foreign=tenant(),secret='Foreign stage must remain private';
 run('UPDATE pipeline_stages SET display_name=? WHERE id=?',[secret,foreign.stages[0].id]);
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,created_at) VALUES(?,'Own legacy contact',?,'lead',?)",[scope.company,`cross-scope-${++serial}`,instant]).lastInsertRowid);
 // Simulate a quarantined pre-upgrade record: retain its original foreign
 // stage and financial values without making that malformed row reportable.
 const invalid=Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,created_at,closed_at,commercial_excluded,historical_commercial_won) VALUES(?,?,1,?,'won',99999999,?,?,1,1)",[contact,foreign.stages[0].id,secret,instant,instant]).lastInsertRowid);
 const legacyEvents=[];for(const originalStage of [foreign.stages[0].id,null])legacyEvents.push(Number(run("INSERT INTO revenue_journey_events(company_id,contact_id,deal_id,stage_id,event_name,event_value_cents,currency,transaction_id,dedup_key,occurred_at,financial_eligible) VALUES(?,?,?,?,'sale',99999999,'BRL',?,?,?,1)",[scope.company,contact,invalid,originalStage,`legacy-foreign-sale-${++serial}`,`legacy-foreign-sale:${serial}`,instant]).lastInsertRowid));
 const newlyRecorded=recordRevenueJourney({companyId:scope.company,contactId:contact,dealId:invalid,eventName:'sale',valueCents:99999999,currency:'BRL',transactionId:`new-foreign-sale-${++serial}`,dedupKey:`new-foreign-sale:${serial}`,occurredAt:instant});assert.equal(newlyRecorded.financial_eligible,0);
 assert.ok(get('SELECT id FROM deals WHERE id=?',[invalid]));assert.equal(get('SELECT id FROM approved_deals WHERE id=?',[invalid]),undefined);
 const overview=await scope.read('dashboard');assert.equal(overview.metrics.won_deals,1);assert.equal(overview.metrics.sales_value_cents,20000);assert.equal(overview.metrics.pipeline_value,10000);assert.ok(!JSON.stringify(overview).includes(secret));
 for(const suffix of ['', '&owner=1']){const insights=await scope.api('GET',`insights/dashboard?${period}${suffix}`);assert.equal(insights.closed.won,1);assert.equal(insights.closed.revenue,20000);assert.equal(insights.monthly_revenue[0].value,20000);assert.equal(insights.team[0].revenue,20000);assert.ok(!JSON.stringify(insights).includes(secret));}
 const revenue=await scope.read('revenue/analytics');assert.equal(revenue.overview.sales,1);assert.equal(revenue.overview.revenue_cents,20000);assert.equal(revenue.sources.reduce((sum,row)=>sum+(row.revenue_cents||0),0),20000);assert.equal(revenue.team.reduce((sum,row)=>sum+(row.revenue_cents||0),0),20000);assert.equal(revenue.recent_sales.length,1);assert.ok(!JSON.stringify(revenue).includes(secret));for(const dimension of Object.values(revenue.dimensions))assert.equal(dimension.reduce((sum,row)=>sum+(row.revenue_cents||0),0),20000);
 enqueueRevenueExport(scope.company,genuine.sale.id,{destination:'meta',validateOnly:true});assert.equal(get('SELECT COUNT(*) AS n FROM revenue_conversion_exports WHERE journey_event_id=?',[genuine.sale.id]).n,1);
 for(const id of legacyEvents){enqueueRevenueExport(scope.company,id,{destination:'meta',validateOnly:true});assert.equal(get('SELECT COUNT(*) AS n FROM revenue_conversion_exports WHERE journey_event_id=?',[id]).n,0);}
 assert.equal(get('SELECT value_cents FROM deals WHERE id=?',[genuine.deals.won]).value_cents,20000);assert.equal(get('SELECT stage_id,value_cents FROM deals WHERE id=?',[invalid]).stage_id,foreign.stages[0].id);assert.equal(get('SELECT value_cents FROM deals WHERE id=?',[invalid]).value_cents,99999999);
});

test('financial snapshots survive deal deletion and additive legacy-ledger migration without read-time rewrites',async()=>{
 const scope=tenant(),item=fixture(scope);await scope.api('PATCH',`contacts/${item.contact}/commercial-type`,{commercial_type:'staff'});
 const foreign=tenant();run('UPDATE deals SET stage_id=? WHERE id=?',[foreign.stages[0].id,item.deals.won]);assert.equal((await scope.read('revenue/analytics')).overview.revenue_cents,20000);
 run('DELETE FROM deals WHERE id=?',[item.deals.won]);assert.equal(get('SELECT deal_id FROM revenue_journey_events WHERE id=?',[item.sale.id]).deal_id,null);assert.equal((await scope.read('revenue/analytics')).overview.revenue_cents,20000);
 // A removed original stage clears its FK too; the durable owned-sale
 // snapshot remains valid after both original references are gone.
 run('UPDATE revenue_journey_events SET stage_id=NULL WHERE id=?',[item.sale.id]);assert.equal((await scope.read('revenue/analytics')).overview.revenue_cents,20000);
 db.exec('ALTER TABLE revenue_journey_events DROP COLUMN financial_eligible');applyRevenueSchema(db);assert.equal(get('SELECT financial_eligible FROM revenue_journey_events WHERE id=?',[item.sale.id]).financial_eligible,1);
 const changes=get('SELECT total_changes() AS n').n;applyRevenueSchema(db);assert.equal(get('SELECT total_changes() AS n').n,changes);
});
