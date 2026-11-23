import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-task-read-'));process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,all,transaction,ensureCompanyPipelines}=await import('../src/db.js');
const prepare=db.prepare.bind(db),queries=[];
db.prepare=sql=>{const statement=prepare(sql);if(!sql.startsWith('SELECT t.*, CASE WHEN'))return statement;return new Proxy(statement,{get(target,key){const value=Reflect.get(target,key,target);return typeof value!=='function'?value:(...args)=>{if(key==='all')queries.push({sql,args});return value.apply(target,args);};}});};
const {seed}=await import('../src/seed.js');seed();const {routeApi}=await import('../src/api.js');
after(()=>{db.prepare=prepare;db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function tenant(){const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Task read',?,'active')",['task-read-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,1,'owner',1),(?,2,'agent',1)",[company,company]);const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.id LIMIT 1",[company]).id;return {company,stage,context:{user:{id:1,role:'admin',companyRole:'owner',isMaster:true,companyId:company}}};}
function person(scope){const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Task person',?)",[scope.company,'task-person-'+ ++serial]).lastInsertRowid),deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,status) VALUES(?,?,'Own business','open')",[contact,scope.stage]).lastInsertRowid);return {contact,deal};}
function task(scope,{contact=null,deal=null,assigned=1,status='pending',due='2026-11-22T12:00:00Z',google=null,createdBy='human',title='Task fixture'}={}){return Number(run('INSERT INTO tasks(company_id,contact_id,deal_id,assigned_to,title,status,due_at,completed_at,google_event_id,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)',[scope.company,contact,deal,assigned,title,status,due,status==='completed'?'2026-11-22T13:00:00Z':null,google,createdBy]).lastInsertRowid);}
const read=(scope,query)=>routeApi({method:'GET',headers:{}},null,new URL('http://fixture/api/tasks?'+query),{},scope.context);

test('large task reads validate each linked business owner by primary key instead of rebuilding a company contact list per task',async()=>{
 const scope=tenant(),foreign=tenant(),expected=transaction(()=>Array.from({length:320},()=>{const item=person(scope);return task(scope,{contact:item.contact,deal:item.deal});}));
 const other=person(foreign);task(foreign,{contact:other.contact,deal:other.deal});
 queries.length=0;const tasks=await read(scope,'internal_only=1&all_dates=1');assert.equal(tasks.length,320);assert.deepEqual(tasks.map(item=>item.id),expected);assert.ok(tasks.every(item=>item.deal_title==='Own business'&&item.source==='internal'&&item.company_id===scope.company));
 const query=queries.at(-1);assert.ok(query);const plan=prepare('EXPLAIN QUERY PLAN '+query.sql).all(...query.args).map(row=>row.detail).join('\n');assert.doesNotMatch(plan,/CORRELATED LIST SUBQUERY/);assert.match(plan,/SEARCH task_deal_contact USING INTEGER PRIMARY KEY/);assert.match(plan,/idx_tasks_company_status_due/);
});

test('task ownership optimization preserves null relations, foreign title masking, status/date/owner filters and calendar-origin rules',async()=>{
 const scope=tenant(),foreign=tenant(),own=person(scope),other=person(foreign);
 const ids={completed:task(scope,{contact:own.contact,deal:own.deal,status:'completed'}),undated:task(scope,{contact:own.contact,due:null}),dealOnly:task(scope,{deal:own.deal,assigned:2}),unrelated:task(scope,{due:'2026-12-01T12:00:00Z'}),calendar:task(scope,{google:'calendar-fixture',createdBy:'system'}),foreignDeal:task(scope,{contact:own.contact,deal:other.deal,title:'Legacy cross-company reference'})};
 task(foreign,{contact:other.contact,deal:other.deal});
 const internal=await read(scope,'internal_only=1&all_dates=1');assert.equal(internal.length,5);assert.equal(internal.find(item=>item.id===ids.completed).completed_at,'2026-11-22T13:00:00Z');assert.equal(internal.find(item=>item.id===ids.undated).deal_title,null);assert.equal(internal.find(item=>item.id===ids.dealOnly).deal_title,'Own business');assert.equal(internal.find(item=>item.id===ids.dealOnly).contact_name,null);assert.equal(internal.find(item=>item.id===ids.foreignDeal).deal_title,null);assert.ok(!JSON.stringify(internal).includes('calendar-fixture'));
 const dated=await read(scope,'internal_only=1&start=2026-11-22&end=2026-11-22&include_undated=1');assert.deepEqual(dated.map(item=>item.id).sort((a,b)=>a-b),[ids.completed,ids.undated,ids.dealOnly,ids.foreignDeal].sort((a,b)=>a-b));
 assert.deepEqual((await read(scope,'all_dates=1&assigned_to=2')).map(item=>item.id),[ids.dealOnly]);assert.equal((await read(scope,'all_dates=1')).find(item=>item.id===ids.calendar).source,'google');
 const related=await read(scope,'all_dates=1&contact_id='+own.contact);assert.deepEqual(related.map(item=>item.id).sort((a,b)=>a-b),[ids.completed,ids.undated,ids.dealOnly,ids.foreignDeal].sort((a,b)=>a-b));assert.equal(related.find(item=>item.id===ids.foreignDeal).deal_title,null);
 await assert.rejects(()=>read(scope,'all_dates=1&contact_id='+other.contact),error=>error.statusCode===404);
});

test('a malformed persisted foreign contact reference keeps the owned task visible without projecting another company contact',async()=>{
 const scope=tenant(),foreign=tenant(),own=person(scope),other=person(foreign);
 run('UPDATE contacts SET name=?,whatsapp_profile_name=?,company=? WHERE id=?',['Foreign private name','Foreign private WhatsApp profile','Foreign private company',other.contact]);
 const valid=task(scope,{contact:own.contact,deal:own.deal}),malformed=task(scope,{contact:other.contact,deal:other.deal,title:'Owned task with legacy foreign references'}),unrelated=task(scope,{due:null});
 task(foreign,{contact:other.contact,deal:other.deal,title:'Foreign task must remain outside this list'});
 const rows=await read(scope,'all_dates=1&internal_only=1');assert.deepEqual(rows.map(row=>row.id).sort((a,b)=>a-b),[valid,malformed,unrelated].sort((a,b)=>a-b));
 const legacy=rows.find(row=>row.id===malformed);assert.equal(legacy.contact_id,other.contact);assert.equal(legacy.contact_name,null);assert.equal(legacy.whatsapp_profile_name,null);assert.equal(legacy.company,null);assert.equal(legacy.deal_title,null);assert.equal(legacy.source,'internal');assert.equal(legacy.company_id,scope.company);assert.equal(legacy.status,'pending');
 assert.ok(!JSON.stringify(rows).includes('Foreign private'));assert.equal(rows.find(row=>row.id===valid).contact_name,'Task person');assert.equal(rows.find(row=>row.id===valid).deal_title,'Own business');assert.equal(rows.find(row=>row.id===unrelated).contact_name,null);
 const filtered=await read(scope,'all_dates=1&internal_only=1&assigned_to=1');assert.ok(filtered.some(row=>row.id===malformed));assert.ok((await read(scope,'start=2026-11-22&end=2026-11-22&internal_only=1')).some(row=>row.id===malformed));
 await assert.rejects(()=>read(scope,'all_dates=1&contact_id='+other.contact),error=>error.statusCode===404);
});
