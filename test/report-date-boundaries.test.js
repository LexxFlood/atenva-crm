import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-report-dates-'));
process.env.DATABASE_PATH=join(directory,'app.sqlite');
const {db,run,get,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {reportDateRange}=await import('../src/dashboard-customization.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});

let serial=0;
const boundaries={before:'2026-11-01T02:59:59Z',first:'2026-11-01T03:00:00Z',last:'2026-11-02 02:59:59',after:'2026-11-02T03:00:00Z',day:'2026-11-01',offset:'2026-11-01T23:30:00-03:00'};
function tenant(){
 const id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Report dates',?,'active')",[`report-dates-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(id);
 const owner=Number(run("INSERT INTO users(name,email,role,is_active) VALUES ('Report owner',?,'agent',1)",[`report-owner-${++serial}@atenva.test`]).lastInsertRowid);
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES (?,?,'agent',1)",[id,owner]);
 const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.local_position,s.id LIMIT 1",[id]).id;
 const context={user:{id:1,role:'admin',isMaster:true,companyId:id,companyRole:'owner'}};
 return {id,owner,stage,read:(path,query='start=2026-11-01&end=2026-11-01')=>routeApi({method:'GET'},null,new URL(`http://local/api/${path}?${query}`),{},context)};
}
function contact(company,created,commercial='lead'){
 return Number(run('INSERT INTO contacts(company_id,name,phone,created_at,commercial_type) VALUES (?,?,?,?,?)',[company,`Contact ${++serial}`,`date-fixture-${serial}`,created,commercial]).lastInsertRowid);
}
function message(conversation,direction,created){
 run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,created_at) VALUES (?,?,?,'Boundary fixture','sent',?)",[conversation,direction,direction==='inbound'?'contact':'human',created]);
}

test('Overview counts, details and daily messages use the same São Paulo day at both midnight boundaries',async()=>{
 const company=tenant(),foreign=tenant(),included=[];
 for(const [key,time] of Object.entries(boundaries)){
  const id=contact(company.id,time);if(!['before','after'].includes(key))included.push(id);
  const conversation=Number(run('INSERT INTO conversations(contact_id,created_at) VALUES (?,?)',[id,time]).lastInsertRowid);
  message(conversation,'inbound',time);message(conversation,'outbound',time);
 }
 contact(company.id,'2026-11-01T12:00:00Z','customer');
 const other=contact(foreign.id,boundaries.first),conversation=Number(run('INSERT INTO conversations(contact_id) VALUES (?)',[other]).lastInsertRowid);message(conversation,'inbound',boundaries.first);
 const report=await company.read('dashboard');
 assert.equal(report.metrics.new_contacts,4);
 assert.deepEqual(report.metricDetails.new_contacts.map(row=>row.id).sort((a,b)=>a-b),included.sort((a,b)=>a-b));
 assert.deepEqual(report.trend.map(row=>({...row})),[{day:'2026-11-01',contacts:4,inbound:4,outbound:4}]);
 const october=await company.read('dashboard','start=2026-10-31&end=2026-10-31');assert.equal(october.metrics.new_contacts,1);assert.equal(october.trend[0].inbound,1);
 const november=await company.read('dashboard','start=2026-11-02&end=2026-11-02');assert.equal(november.metrics.new_contacts,1);assert.equal(november.trend[0].outbound,1);
});

test('Overview counts daily messages at the end of the supported calendar',async()=>{
 const company=tenant(),day='9999-12-31',id=contact(company.id,day);
 const conversation=Number(run('INSERT INTO conversations(contact_id,created_at) VALUES (?,?)',[id,day]).lastInsertRowid);
 message(conversation,'inbound',day);
 message(conversation,'outbound','9999-12-31T20:00:00Z');
 const report=await company.read('dashboard',`start=${day}&end=${day}`);
 assert.deepEqual(report.trend.map(row=>({...row})),[{day,contacts:1,inbound:1,outbound:1}]);
});

test('Insights close, loss, monthly and task facts preserve all-day values and filter by local timestamp, owner and tenant',async()=>{
 const company=tenant(),foreign=tenant();
 const addDeal=(scope,closed,{status='won',value=10000,owner=scope.owner}={})=>{
  const ct=contact(scope.id,'2026-11-01');
  return Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,currency,created_at,closed_at,lost_reason,recovery_strategy) VALUES (?,?,?,'Boundary sale',?,?,'BRL','2026-11-01',?,'Preço','remarketing')",[ct,scope.stage,owner,status,value,closed]).lastInsertRowid);
 };
 for(const [index,key] of ['first','last','day','offset'].entries())addDeal(company,boundaries[key],{value:(index+1)*11000});
 addDeal(company,boundaries.before,{value:999999});addDeal(company,boundaries.after,{value:999999});
 addDeal(company,boundaries.last,{status:'lost',value:5000});addDeal(company,boundaries.before,{status:'lost',value:999999});
 const undatedClosed=addDeal(company,null,{status:'lost',value:6000});run('UPDATE deals SET updated_at=? WHERE id=?',[boundaries.last,undatedClosed]);
 addDeal(company,boundaries.last,{value:99000,owner:null});addDeal(foreign,boundaries.last,{value:999999});
 const addTask=(scope,status,date,owner=scope.owner)=>run('INSERT INTO tasks(company_id,assigned_to,title,status,due_at,completed_at,created_at) VALUES (?,?,?,?,?,?,?)',[scope.id,owner,'Boundary task',status,date,status==='completed'?date:null,'2026-11-01']);
 for(const status of ['pending','completed'])for(const time of Object.values(boundaries))addTask(company,status,time);
 addTask(company,'pending',boundaries.last,null);addTask(foreign,'completed',boundaries.last);
 const report=await company.read('insights/dashboard',`start=2026-11-01&end=2026-11-01&owner=${company.owner}`);
 assert.equal(report.closed.total,5);assert.equal(report.closed.won,4);assert.equal(report.closed.lost,1);assert.equal(report.closed.revenue,110000);
 assert.deepEqual(report.monthly_revenue.map(row=>({...row})),[{month:'2026-11',value:110000,count:4}]);
 assert.equal(report.team.length,1);assert.equal(report.team[0].closed,5);assert.equal(report.team[0].revenue,110000);
 assert.equal(report.tasks.completed,4);assert.equal(report.tasks.pending_in_period,4);
 assert.equal(report.overview.loss_reasons.reduce((sum,row)=>sum+row.value,0),1);assert.equal(report.overview.loss_reasons.reduce((sum,row)=>sum+row.amount_cents,0),5000);
 assert.deepEqual(report.overview.recovery.map(row=>({...row})),[{label:'remarketing',value:1}]);
 const overview=await company.read('dashboard');assert.deepEqual(overview.loss_reasons,report.overview.loss_reasons);
 assert.equal(overview.metrics.sales_value_cents,209000);
 assert.equal(overview.metricDetails.sales_value_cents.length,5);
 assert.equal(overview.metricDetails.sales_value_cents.reduce((sum,row)=>sum+row.value_cents,0),209000);
 assert.equal((await company.read('dashboard','start=2026-10-31&end=2026-10-31')).metrics.sales_value_cents,999999);
 const unscoped=await company.read('insights/dashboard');assert.equal(unscoped.closed.revenue,209000);assert.equal(unscoped.tasks.pending_in_period,5);
 const october=await company.read('insights/dashboard',`start=2026-10-31&end=2026-10-31&owner=${company.owner}`);assert.equal(october.closed.revenue,999999);assert.equal(october.monthly_revenue[0].month,'2026-10');assert.equal(october.monthly_revenue[0].value,999999);assert.equal(october.tasks.completed,1);
 const bothMonths=await company.read('insights/dashboard',`start=2026-10-31&end=2026-11-01&owner=${company.owner}`);assert.deepEqual(bothMonths.monthly_revenue.map(({month,value})=>({month,value})),[{month:'2026-10',value:999999},{month:'2026-11',value:110000}]);
});

test('Overview sales includes only approved BRL wins closed in the selected period',async()=>{
 const company=tenant(),foreign=tenant();
 const add=(scope,{status='won',currency='BRL',closed=boundaries.first,value=10000,stage=scope.stage}={})=>{
  const ct=contact(scope.id,'2026-09-01');
  return Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,currency,created_at,closed_at) VALUES (?,?,?,'Sales metric fixture',?,?,?,'2026-09-01',?)",[ct,stage,scope.owner,status,value,currency,closed]).lastInsertRowid);
 };
 const won=add(company);
 add(company,{currency:'USD',value:90000});add(company,{status:'open',value:80000});add(company,{status:'lost',value:70000});add(company,{closed:null,value:60000});add(company,{closed:boundaries.after,value:50000});add(foreign,{value:40000});
 const overview=await company.read('dashboard');
 assert.equal(overview.metrics.sales_value_cents,10000);
 assert.deepEqual(overview.metricDetails.sales_value_cents.map(row=>row.id),[won]);
 assert.equal(overview.metricDetails.sales_value_cents[0].closed_at,boundaries.first);
});

test('report ranges default to São Paulo and reject impossible days before database queries',async()=>{
 const OriginalDate=globalThis.Date;
 class FixedDate extends OriginalDate{constructor(...args){super(...(args.length?args:['2026-11-02T01:30:00Z']));}static now(){return OriginalDate.parse('2026-11-02T01:30:00Z');}}
 try{globalThis.Date=FixedDate;assert.deepEqual(reportDateRange(new URL('http://local')),{start:'2026-10-03',end:'2026-11-01'});}finally{globalThis.Date=OriginalDate;}
 const company=tenant();
 for(const path of ['dashboard','insights/dashboard'])for(const query of ['start=2026-02-30&end=2026-03-01','end=2026-02-30','start=2026-11-02&end=2026-11-01','start=2024-01-01&end=2026-11-01'])await assert.rejects(()=>company.read(path,query),error=>error.statusCode===400);
});

test('Overview, Insights and response trend accept a leap year of 366 days and reject 367 inclusive days',async()=>{
 const company=tenant();
 for(const path of ['dashboard','insights/dashboard','dashboard/response-trend']){
  const accepted=await company.read(path,'start=2024-01-01&end=2024-12-31');
  assert.equal(accepted.range.start,'2024-01-01');assert.equal(accepted.range.end,'2024-12-31');
  await assert.rejects(()=>company.read(path,'start=2024-01-01&end=2025-01-01'),error=>error.statusCode===400);
 }
});
