import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-deal-hydration-task-'));process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,run,ensureCompanyPipelines}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {routeApi}=await import('../src/api.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
function fixture(name){const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[name,name]).lastInsertRowid);ensureCompanyPipelines(company);const stage=get("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.id LIMIT 1",[company]);const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Hydration person',?)",[company,'hydration-person:'+name]).lastInsertRowid),deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,status) VALUES(?,?,'Hydrated business','open')",[contact,stage.id]).lastInsertRowid);return {company,contact,deal,pipeline:stage.pipeline_id,context:{user:{id:1,role:'admin',companyRole:'owner',isMaster:true,companyId:company}}};}
const api=(scope,path)=>routeApi({method:'GET',headers:{}},null,new URL('http://fixture/api/'+path),{},scope.context);

test('individual deal hydration returns the same scoped automatic/contact task activity as the full Pipeline read',async()=>{
 const own=fixture('task-hydration-own'),foreign=fixture('task-hydration-foreign');
 run("INSERT INTO tasks(company_id,contact_id,deal_id,title,status,due_at,created_by) VALUES(?,?,?,'Automatic overdue task','pending','2000-01-01T12:00:00Z','ai')",[own.company,own.contact,own.deal]);
 run("INSERT INTO tasks(company_id,contact_id,title,status,due_at,created_by) VALUES(?,?,'Contact followup task','pending','2099-01-01T12:00:00Z','human')",[own.company,own.contact]);
 run("INSERT INTO tasks(company_id,deal_id,title,status,due_at,created_by,completed_at) VALUES(?,?,'Completed task','completed','2000-01-01T12:00:00Z','ai','2000-01-01T13:00:00Z')",[own.company,own.deal]);
 run("INSERT INTO tasks(company_id,contact_id,deal_id,title,status,due_at,created_by) VALUES(?,?,?,'Other company task','pending','2000-01-01T11:00:00Z','ai')",[foreign.company,foreign.contact,foreign.deal]);
 const detail=await api(own,'deals/'+own.deal),board=await api(own,'pipeline?pipeline_id='+own.pipeline),card=board.deals.find(row=>row.id===own.deal);
 assert.deepEqual(detail.task_activity,card.task_activity);assert.deepEqual(detail.task_activity,{total:3,pending:2,completed:1,overdue:1,next_due_at:'2000-01-01T12:00:00.000Z'});
 const task=get("SELECT id FROM tasks WHERE deal_id=? AND title='Automatic overdue task'",[own.deal]);run("UPDATE tasks SET status='completed',completed_at='2026-11-23T12:00:00Z' WHERE id=?",[task.id]);
 const refreshed=await api(own,'deals/'+own.deal);assert.equal(refreshed.task_activity.pending,1);assert.equal(refreshed.task_activity.overdue,0);assert.equal(refreshed.task_activity.next_due_at,'2099-01-01T12:00:00.000Z');assert.deepEqual(refreshed.task_activity,(await api(own,'pipeline?pipeline_id='+own.pipeline)).deals.find(row=>row.id===own.deal).task_activity);
 await assert.rejects(()=>api(foreign,'deals/'+own.deal),error=>error.statusCode===404);
});
