import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root=mkdtempSync(join(tmpdir(),'atenva-notices-'));
process.env.DATABASE_PATH=join(root,'fixture.sqlite');
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {run,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');
const {routeApi}=await import('../src/api.js');
const {agendaTasks,buildAgendaNotices}=await import('../src/agenda-notices.js');
seed();test.after(()=>{closeDatabase();rmSync(root,{recursive:true,force:true});});
const clock=Date.parse('2026-11-09T12:00:00Z'),iso=hours=>new Date(clock+hours*3600000).toISOString();
test('agenda notices distinguish overdue tasks and upcoming meetings without holidays or duplicate mirrors',()=>{
 const tasks=[{id:1,title:'Late',due_at:iso(-2),status:'pending',created_by:'human'},{id:2,title:'Undated',due_at:null,status:'pending'},{id:3,title:'Done',due_at:iso(1),status:'completed'},{id:4,title:'Synced task',due_at:iso(2),status:'pending',created_by:'human',google_event_id:'mirror',google_calendar_id:'primary'},{id:5,title:'Imported holiday',due_at:iso(2),status:'pending',created_by:'system',google_event_id:'holiday'}];
 const events=[{id:'meeting',title:'Meeting',due_at:iso(1),end_at:iso(2)},{id:'holiday',title:'Holiday',due_at:iso(1),all_day:true},{id:'past',title:'Past',due_at:iso(-3),end_at:iso(-2)},{id:'ongoing',title:'Ongoing',due_at:iso(-1),end_at:iso(1)},{id:'future',title:'Future',due_at:iso(25)},{id:'mirror',google_event_id:'mirror',google_calendar_id:'owner@example.test',primary_calendar:true,due_at:iso(2)}];
 const result=buildAgendaNotices(tasks,events,clock);
 assert.equal(result.pending_count,3);assert.equal(result.total,4);
 assert.deepEqual(result.items.map(x=>x.title),['Late','Ongoing','Meeting','Synced task']);
 assert.equal(result.items[0].overdue,true);assert.equal(result.items[1].ongoing,true);assert.equal(result.items[2].kind,'meeting');
});
test('task-only lists include undated tasks and preserve company isolation',async()=>{
 run("INSERT INTO company_profiles(id,name,slug,status) VALUES(42,'Other','other-notices','active')");
 run("INSERT INTO tasks(company_id,title,due_at,status,created_by) VALUES(1,'Undated team task',NULL,'pending','human')");
 run("INSERT INTO tasks(company_id,title,due_at,status,created_by,google_event_id) VALUES(1,'Imported fixture','2026-11-09','pending','system','imported-fixture')");
 run("INSERT INTO tasks(company_id,title,due_at,status,created_by) VALUES(42,'Private other task','2026-11-09','pending','human')");
 const request=(path,id=1)=>routeApi({method:'GET'},null,new URL('http://fixture'+path),{},{user:{id:1,companyId:id,role:'admin'}});
 const list=await request('/api/tasks?internal_only=1&include_undated=1&all_dates=1');
 assert.ok(list.some(x=>x.title==='Undated team task'));assert.ok(!list.some(x=>['Imported fixture','Private other task'].includes(x.title)));
 const other=await request('/api/notifications/agenda',42);assert.equal(other.pending_count,1);assert.ok(other.items.every(x=>x.title==='Private other task'));
});
test('the local agenda skips imports and completed history while the Google view keeps CRM mirrors for deduplication',()=>{
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Agenda fixtures','agenda-fixtures','active')").lastInsertRowid);
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Pessoa fictícia','agenda-fixture')",[company]).lastInsertRowid);
 const insert=(title,status,actor,event,contactId=null)=>Number(run(
  'INSERT INTO tasks(company_id,title,due_at,status,created_by,google_event_id,contact_id) VALUES(?,?,?,?,?,?,?)',
  [company,title,iso(1),status,actor,event,contactId]
 ).lastInsertRowid);
 const completed=insert('Completed CRM mirror','completed','human','mirror');
 const linked=insert('CRM reminder','pending','system','linked',contact);
 const legacy=insert('Empty event identifier','pending','system','');
 insert('Imported agenda event','pending','system','imported');
 const local=agendaTasks(company,{includeSyncedHistory:false});
 const synced=agendaTasks(company);
 assert.deepEqual(local.map(row=>row.id),[linked,legacy]);
 assert.deepEqual(synced.map(row=>row.id),[completed,linked,legacy]);
 const events=[{id:'mirror',google_event_id:'mirror',due_at:iso(1)},{id:'imported',google_event_id:'imported',due_at:iso(1)}];
 const result=buildAgendaNotices(synced,events,clock);
 assert.equal(result.pending_count,2);
 assert.deepEqual(result.items.map(row=>row.id),[linked,legacy,'imported']);
});
