import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
process.env.DATABASE_PATH=join(process.cwd(),'data','insights-dashboard.test.db');
for(const suffix of ['','-wal','-shm'])if(existsSync(process.env.DATABASE_PATH+suffix))unlinkSync(process.env.DATABASE_PATH+suffix);
const {db,get,run}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const masterId=Number(run("INSERT INTO users(name,email,role,is_master,is_active) VALUES('Analytics Platform Operator','analytics-platform@atenva.test','admin',1,1)").lastInsertRowid);
const master={user:{id:masterId,role:'admin',isMaster:true,companyId:1,companyRole:'owner'}};
const company=await routeApi({method:'POST'},null,new URL('http://local/api/companies'),{name:'Analytics Test'},master);
const context={user:{...master.user,companyId:company.id}};
const user=Number(run("INSERT INTO users(name,email,role) VALUES ('Vendedora','analytics@atenva.test','agent')").lastInsertRowid);
run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[company.id,user]);
const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.position LIMIT 1",[company.id]).id;
run('UPDATE pipeline_stages SET probability=50 WHERE id=?',[stage]);
const report=query=>routeApi({method:'GET'},null,new URL(`http://local/api/insights/dashboard?start=2026-10-01&end=2026-11-30${query||''}`),{},context);
after(()=>{db.close();for(const suffix of ['','-wal','-shm'])if(existsSync(process.env.DATABASE_PATH+suffix))unlinkSync(process.env.DATABASE_PATH+suffix);});
function deal({status='open',value=10000,owner=user,currency='BRL',created='2026-10-01',closed=null,companyId=company.id,stageId=stage}={}){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,source) VALUES (?,'Teste',?,'whatsapp')",[companyId,`+55119${Math.random().toString().slice(2,11)}`]).lastInsertRowid);
 const id=Number(run('INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,currency,created_at,closed_at,expected_close_at,updated_at) VALUES (?,?,?,\'Oportunidade\',?,?,?,?,?,\'2026-11-20\',\'2026-10-01\')',[contact,stageId,owner,status,value,currency,created,closed]).lastInsertRowid);return {id,contact};
}
test('relatórios vazios retornam zeros e meses completos sem inventar ticket ou ciclo',async()=>{
 const r=await report();assert.equal(r.closed.total,0);assert.equal(r.closed.win_rate,0);assert.equal(r.closed.ticket,null);assert.equal(r.closed.cycle_days,null);assert.equal(r.monthly_started.length,2);assert.equal(r.monthly_started[1].total,0);assert.equal(r.portfolio.value,0);
});
test('período, responsável, valores e estimativas usam fatos de cada empresa',async()=>{
 deal({status:'won',value:20000,closed:'2026-10-11'});deal({status:'lost',closed:'2026-10-15'});deal();deal({status:'won',value:99000,closed:'2026-09-30',created:'2026-09-01'});deal({value:40000,owner:null});deal({status:'won',currency:'USD',value:30000,closed:'2026-11-01'});
 const otherStage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=1 AND p.kind='sales' ORDER BY s.id LIMIT 1").id;deal({companyId:1,stageId:otherStage,status:'won',value:9999999,closed:'2026-10-10'});
 run("INSERT INTO tasks(company_id,assigned_to,title,status,completed_at,due_at) VALUES (?,?,'Concluída','completed','2026-10-20','2026-10-19')",[company.id,user]);
 run("INSERT INTO tasks(company_id,assigned_to,title,status,due_at) VALUES (?,?,'Atrasada','pending','2026-10-19')",[company.id,user]);
 run("INSERT INTO tasks(company_id,assigned_to,title,status,due_at) VALUES (1,?,'Outra empresa','pending','2026-10-19')",[user]);
 const r=await report();assert.equal(r.closed.total,3);assert.equal(r.closed.won,2);assert.equal(r.closed.revenue,20000);assert.equal(r.closed.ticket,20000);assert.equal(r.portfolio.value,50000);assert.equal(r.portfolio.weighted,25000);assert.equal(r.forecast[0].weighted,25000);assert.equal(r.tasks.completed,1);assert.equal(r.tasks.overdue,1);assert.equal(r.monthly_started[0].total,5);assert.equal(r.monthly_revenue[0].value,20000);
 const scoped=await report(`&owner=${user}`);assert.equal(scoped.portfolio.value,10000);assert.equal(scoped.portfolio.weighted,5000);assert.equal(scoped.team.length,1);assert.equal(scoped.members.some(member=>member.id===user),true);
 const november=await routeApi({method:'GET'},null,new URL('http://local/api/insights/dashboard?start=2026-11-01&end=2026-11-30'),{},context);assert.equal(november.closed.won,1);assert.equal(november.closed.revenue,0);assert.equal(november.monthly_started[0].total,0);
});
test('recusa filtros de outro cliente e períodos inválidos',async()=>{
 for(const query of ['owner=999999','owner=1.5','start=2026-11-30&end=2026-10-01','start=2026-02-30','start=2020-01-01','end=invalid']){
 await assert.rejects(()=>routeApi({method:'GET'},null,new URL(`http://local/api/insights/dashboard?${query}`),{},context),error=>error.statusCode===400);
 }
});

test('filtros globais alcançam funil, qualificação, perdas, carteira, tarefas e conversas',async()=>{
 const c=await routeApi({method:'POST'},null,new URL('http://local/api/companies'),{name:'Filtros Globais'},master);
 const ctx={user:{...master.user,companyId:c.id}};
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[c.id,user]);
 const other=Number(run("INSERT INTO users(name,email,role) VALUES ('Outro','outro-insights@atenva.test','agent')").lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[c.id,other]);
 const stageId=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.position LIMIT 1",[c.id]).id;
 const add=(date,assigned,status,qualification)=>{
 const ct=Number(run("INSERT INTO contacts(company_id,name,phone,created_at,qualification) VALUES (?,'Filtro',?,?,?)",[c.id,`+55119${String(++serial).padStart(9,'0')}`,date,qualification==='customer'?'lead':qualification]).lastInsertRowid);
 run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,created_at,closed_at,lost_reason,recovery_strategy) VALUES (?,?,?,'Filtro',?,10000,?,'2026-10-20','Preço','remarketing')",[ct,stageId,assigned,status,date]);
 if(qualification==='customer')run("UPDATE contacts SET commercial_type='customer',qualification='customer',lifecycle='customer' WHERE id=?",[ct]);
 run("INSERT INTO conversations(contact_id,assigned_to,created_at,mode) VALUES (?,?,?,'human')",[ct,assigned,date]);return ct;
 };
 let serial=0;
 add('2026-10-01',user,'won','customer');add('2026-10-01',user,'lost','mql');add('2026-10-01',user,'open','sql');
 add('2026-09-01',user,'open','lead');add('2026-10-01',other,'lost','lead');
 for(const due of ['2026-09-01','2026-10-01'])run("INSERT INTO tasks(company_id,assigned_to,title,due_at,status) VALUES (?,?,'Filtro',?,'pending')",[c.id,user,due]);
 const read=(start,end,owner=user)=>routeApi({method:'GET'},null,new URL(`http://local/api/insights/dashboard?start=${start}&end=${end}&owner=${owner}`),{},ctx);
 const r=await read('2026-10-01','2026-10-31');
 assert.deepEqual(r.overview.win_rate,{won:1,total:3,percentage:1/3*100});assert.equal(r.overview.stages[0].value,3);
 assert.deepEqual({...r.overview.totals},{lead:0,mql:1,sql:1,customer:1});
 // The successful business remains in its acquisition cohort after conversion;
 // its customer conversation is outside active commercial service.
 assert.equal(r.closed.won,1);assert.equal(r.closed.revenue,10000);
 assert.deepEqual(r.overview.loss_reasons.map(({label,value})=>({label,value})),[{label:'Preço',value:1}]);assert.deepEqual(r.overview.recovery.map(row=>({...row})),[{label:'remarketing',value:1}]);
 assert.equal(r.portfolio.count,1);assert.equal(r.portfolio.value,10000);assert.equal(r.stages[0].count,1);assert.equal(r.service.active,2);assert.equal(r.service.human,2);assert.equal(r.tasks.overdue,1);
 const blank=await read('2026-08-01','2026-08-31');assert.equal(blank.overview.win_rate.total,0);assert.equal(blank.overview.stages[0].value,0);assert.equal(blank.overview.loss_reasons.length,0);assert.equal(blank.portfolio.count,0);assert.equal(blank.stages.length,0);assert.equal(blank.service.active,0);assert.equal(Number(blank.tasks.overdue||0),0);
 const otherReport=await read('2026-10-01','2026-10-31',other);assert.equal(otherReport.overview.win_rate.total,1);assert.equal(otherReport.overview.totals.lead,1);assert.equal(otherReport.portfolio.count,0);assert.equal(otherReport.service.active,1);
});
