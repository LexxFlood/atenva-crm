import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {overviewOperationalBlocks,migrateOverviewOperations} from '../public/assets/overview-layout-model.js';
import {normalizeInsightsLayout} from '../public/assets/insights-layout-model.js';
import {insightsReports} from '../public/assets/insights-dashboard.js';
import {insightPresentationModels,overviewPresentationModels} from '../public/assets/dashboard-presentations.js';

const directory=mkdtempSync(join(tmpdir(),'atenva-operation-results-'));
process.env.DATABASE_PATH=join(directory,'db.sqlite');process.env.WHATSAPP_SIMULATE='true';
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|SNAPSHOT_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
const {db,run,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function tenant(){const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Operation results',?,'active')",['operation-results-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1)",[company]);const stages=all("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY p.is_default DESC,s.local_position",[company]);return {company,stages,context:{user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}}};}
const call=(f,path)=>routeApi({method:'GET'},null,new URL('http://test/api/'+path),{},f.context);
const contact=(f,name='Person',type='lead')=>Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type,created_at) VALUES(?,?,?,?, '2026-11-01T12:00:00Z')",[f.company,name,'manual:'+ ++serial,type]).lastInsertRowid);
const task=(f,{title='Activity',status='pending',due='2026-11-04',created='2026-11-01',completed=null,contactId=null,google=null,by='human'}={})=>Number(run('INSERT INTO tasks(company_id,title,status,due_at,created_at,completed_at,contact_id,google_event_id,created_by) VALUES(?,?,?,?,?,?,?,?,?)',[f.company,title,status,due,created,completed,contactId,google,by]).lastInsertRowid);

test('daily operation uses the selected São Paulo period for active conversations, task deadlines and recorded activity',async()=>{
 const f=tenant(),foreign=tenant(),person=contact(f),foreignPerson=contact(foreign,'FOREIGN PRIVATE');
 const active=Number(run("INSERT INTO conversations(contact_id,created_at,last_message_at,status) VALUES(?,'2026-11-01','2026-11-04T03:00:00Z','open')",[person]).lastInsertRowid);
 run("INSERT INTO messages(conversation_id,direction,sender_type,content,created_at) VALUES(?,'inbound','contact','Within São Paulo day','2026-11-04T03:00:00Z')",[active]);
 const boundary=Number(run("INSERT INTO conversations(contact_id,created_at,status) VALUES(?,'2026-11-01','open')",[person]).lastInsertRowid);run("INSERT INTO messages(conversation_id,direction,sender_type,content,created_at) VALUES(?,'inbound','contact','Previous São Paulo day','2026-11-04T02:59:59Z')",[boundary]);
 const future=Number(run("INSERT INTO conversations(contact_id,created_at,status) VALUES(?,'2026-11-05','open')",[person]).lastInsertRowid);
 const due=task(f,{title:'Deadline in period'}),undated=task(f,{title:'Created undated',due:null,created:'2026-11-04'});
 task(f,{title:'Completion in period',status:'completed',completed:'2026-11-04',due:'2026-11-01'});task(f,{title:'Future deadline',due:'2026-11-05'});task(f,{title:'Calendar event',google:'event',by:'system'});task(f,{title:'Foreign relation',contactId:foreignPerson});task(foreign,{title:'FOREIGN PRIVATE'});
 run("INSERT INTO activities(contact_id,actor_type,action,description,created_at) VALUES(?,'human','changed','In-period activity','2026-11-04T03:00:00Z'),(?,'human','changed','Outside activity','2026-11-04T02:59:59Z')",[person,person]);
 const d=await call(f,'dashboard?start=2026-11-04&end=2026-11-04');
 assert.equal(d.metrics.open_conversations,1);assert.equal(d.metrics.unanswered_conversations,1);assert.equal(d.metrics.pending_tasks,2);assert.equal(d.metrics.completed_tasks,1);assert.equal(d.metrics.overdue_tasks,1);
 assert.deepEqual(d.conversations.map(row=>row.id),[active]);assert.deepEqual(d.tasks.map(row=>row.id),[due,undated]);assert.deepEqual(d.recentActivities.map(row=>row.description),['In-period activity']);assert.equal(d.metricDetails.open_conversations.length,1);assert.equal(d.metricDetails.unanswered_conversations.length,1);assert.equal(d.metricDetails.pending_tasks.length,2);assert.ok(!JSON.stringify(d).includes('FOREIGN PRIVATE'));assert.ok(!d.conversations.some(row=>[boundary,future].includes(row.id)));
 const empty=await call(f,'dashboard?start=2026-10-01&end=2026-10-01');assert.equal(empty.metrics.pending_tasks,0);assert.equal(empty.metrics.open_conversations,0);assert.deepEqual(empty.tasks,[]);assert.deepEqual(empty.recentActivities,[]);
});

test('results by funnel count the same closed financial facts once and retain owner and period filters',async()=>{
 const f=tenant(),foreign=tenant(),person=contact(f),foreignPerson=contact(foreign),stage=f.stages[0],own=[10000,20000,30000,90000];
 for(const [index,status] of ['won','lost','open','won'].entries())run('INSERT INTO deals(contact_id,stage_id,title,status,value_cents,created_at,closed_at,owner_id) VALUES(?,?,?,?,?,?,?,1)',[person,stage.id,'Commercial '+index,status,own[index],index===2?'2026-11-04':'2026-10-20',status==='open'?null:index===3?'2026-11-05':'2026-11-04']);
 run("INSERT INTO deals(contact_id,stage_id,title,status,value_cents,created_at,closed_at) VALUES(?,?,'FOREIGN PRIVATE','won',999999,'2026-10-20','2026-11-04')",[foreignPerson,foreign.stages[0].id]);
 const report=await call(f,'insights/dashboard?start=2026-11-04&end=2026-11-04'),totals=report.pipeline_results.reduce((sum,row)=>({won:sum.won+row.won,lost:sum.lost+row.lost,revenue:sum.revenue+row.revenue,open:sum.open+row.open_count}),{won:0,lost:0,revenue:0,open:0});
 assert.equal(totals.won,report.closed.won);assert.equal(totals.won,1);assert.equal(totals.lost,1);assert.equal(totals.revenue,10000);assert.equal(totals.revenue,report.closed.revenue);assert.equal(totals.open,report.portfolio.count);assert.equal(totals.open,1);assert.ok(!JSON.stringify(report).includes('FOREIGN PRIVATE'));
 const selected=await call(f,`insights/dashboard?start=2026-11-04&end=2026-11-04&pipeline=${stage.pipeline_id}&owner=1`);assert.equal(selected.pipeline_results.length,1);assert.equal(selected.pipeline_results[0].revenue,10000);assert.equal(selected.pipeline_results[0].open_count,1);
});

test('operational and results catalogs stay distinct while legacy personalized layouts are migrated without losing data',()=>{
 assert.ok(overviewOperationalBlocks.includes('pending_tasks'));assert.ok(overviewOperationalBlocks.includes('operations'));for(const retired of ['pipeline_value','funnel','won_deals','loss_reasons'])assert.ok(!overviewOperationalBlocks.includes(retired));
 const prior={pipeline_value:{span:18,height:220,title:'Carteira customizada',hidden:false,order:3},funnel:{span:36,height:450,title:'Meu funil',presentation:'bars',x:10,y:40}},migrated=migrateOverviewOperations(prior);
 assert.deepEqual(migrated.pipeline_value,prior.pipeline_value);assert.deepEqual(migrated.funnel,prior.funnel);assert.equal(migrated.pending_tasks.span,18);assert.equal(migrated.operations.height,450);assert.equal(migrated.operations.x,10);assert.equal(migrated.operations.title,undefined);assert.equal(migrated.operations.presentation,undefined);assert.deepEqual(migrateOverviewOperations(migrated),migrated);
 const definitions=[{id:'funnel-chart',name:'Funil',kind:'funnel',span:30},{id:'report-ciclo-medio-de-venda',kind:'metric',span:15},{id:'report-resultados-por-funil',kind:'distribution',span:60}],old={version:4,order:['report-atencao-ao-atendimento','funnel-chart','report-atividades-e-ciclo-de-venda'],blocks:{'report-atencao-ao-atendimento':{span:40,height:350,title:'Minha fila',hidden:true},'report-atividades-e-ciclo-de-venda':{span:20,height:220,title:'Minhas atividades'}}},next=normalizeInsightsLayout(old,definitions);
 assert.equal(next.blocks['report-resultados-por-funil'].span,40);assert.equal(next.blocks['report-resultados-por-funil'].hidden,true);assert.equal(next.blocks['report-ciclo-medio-de-venda'].height,220);assert.equal(next.blocks['report-resultados-por-funil'].title,'');assert.deepEqual(next.retired_operational_blocks['report-atencao-ao-atendimento'],old.blocks['report-atencao-ao-atendimento']);assert.deepEqual(next.order,['report-resultados-por-funil','funnel-chart','report-ciclo-medio-de-venda']);assert.deepEqual(normalizeInsightsLayout(next,definitions),next);
 const models=overviewPresentationModels({metrics:{pending_tasks:3,completed_tasks:4},tasks:[]});assert.equal(models.pending_tasks.rows[0].values[0],3);assert.equal(models.operations.rows.find(row=>row.label==='Tarefas concluídas').values[0],4);
 const report={range:{},closed:{revenue:10000,won:1,total:2,win_rate:50,cycle_days:3},portfolio:{count:1,value:20000,weighted:10000},team:[],sources:[],stages:[],monthly_started:[],monthly_revenue:[],forecast:[],pipeline_results:[{name:'Comercial <teste>',won:1,lost:1,open_count:1,revenue:10000}]},html=insightsReports(report,value=>String(value??'').replaceAll('<','&lt;'));
 assert.match(html,/data-insight-name="Ciclo médio de venda"/);assert.match(html,/data-insight-name="Resultados por funil"/);assert.ok(!html.includes('data-insight-name="Atenção ao atendimento"'));assert.ok(!html.includes('data-insight-name="Atividades e ciclo de venda"'));assert.ok(!html.includes('Comercial <teste>'));
 const resultModels=insightPresentationModels(report);assert.equal(resultModels['report-atencao-ao-atendimento'],undefined);assert.equal(resultModels['report-atividades-e-ciclo-de-venda'],undefined);assert.equal(resultModels['report-ciclo-medio-de-venda'].rows[0].values[0],3);
});
