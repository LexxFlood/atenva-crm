import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {taskIntentSql} from '../src/task-intent.js';
import {taskTable} from '../public/assets/task-table.js';
const folder=mkdtempSync(join(tmpdir(),'atenva-task-intention-'));process.env.DATABASE_PATH=join(folder,'fixture.db');
for(const key of Object.keys(process.env))if(key.startsWith('ORACLE_')||key.startsWith('SUPABASE_')||key.startsWith('SNAPSHOT_'))delete process.env[key];
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
const contact=company=>Number(run('INSERT INTO contacts(company_id,name,phone) VALUES(?,?,?)',[company,'Pessoa '+(++serial),'task-intent-'+serial]).lastInsertRowid);
const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Task intention','task-intention','active')").lastInsertRowid);ensureCompanyPipelines(company);
const stage=companyId=>get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=? AND p.kind='sales' ORDER BY s.id LIMIT 1",[companyId]).id;
const person=contact(1),otherPerson=contact(1),foreignPerson=contact(company);
const deal=(person,companyId,temperature)=>Number(run("INSERT INTO deals(contact_id,stage_id,title,lead_temperature) VALUES(?,?,'Business intention',?)",[person,stage(companyId),temperature]).lastInsertRowid);
const hot=deal(person,1,'hot'),cold=deal(person,1,'cold'),foreign=deal(foreignPerson,company,'warm');
const task=(contactId,dealId,priority='urgent')=>Number(run("INSERT INTO tasks(company_id,contact_id,deal_id,title,priority) VALUES(1,?,?,'Task intention',?)",[contactId,dealId,priority]).lastInsertRowid);
const read=id=>get(`SELECT t.priority,${taskIntentSql('t')} AS deal_intent FROM tasks t WHERE t.id=?`,[id]);

test('intention follows the explicitly linked business live while task priority stays independent',()=>{
 const linked=task(person,cold),unboundContact=task(null,hot);
 assert.deepEqual({...read(linked)},{priority:'urgent',deal_intent:'cold'});assert.equal(read(unboundContact).deal_intent,'hot');
 run("UPDATE deals SET lead_temperature='warm' WHERE id=?",[cold]);assert.equal(read(linked).deal_intent,'warm');assert.equal(read(linked).priority,'urgent');
 run('UPDATE deals SET lead_temperature=NULL WHERE id=?',[cold]);assert.equal(read(linked).deal_intent,null);
});

test('contact-only, ambiguous, mismatched and foreign-company relationships never inherit another business intention',()=>{
 for(const id of [task(person,null),task(null,null),task(otherPerson,hot),task(person,foreign),task(null,foreign)])assert.equal(read(id).deal_intent,null);
 assert.throws(()=>taskIntentSql('t; DELETE FROM tasks'),/Alias/);
});

test('task table displays business intention instead of the independent internal priority',()=>{
 const html=taskTable([{id:1,title:'Urgent task with low business intent',priority:'urgent',deal_intent:'cold'},{id:2,title:'Unlinked task',priority:'high',deal_intent:null}],{types:[]});
 assert.match(html,/<th>Intenção<\/th>/);assert.match(html,/Intenção do negócio: Baixa/);assert.match(html,/>Baixa<\/span>/);assert.match(html,/Intenção do negócio: Não definida/);assert.doesNotMatch(html,/<th>Prioridade<\/th>|data-task-field="priority"|>Urgente<\/span>/);
});

test('the real tasks route projects the linked intention and reflects business edits without updating task priority',async()=>{
 const id=task(person,hot,'low'),readApi=companyId=>routeApi({method:'GET'},null,new URL('http://fixture/api/tasks?all_dates=1&include_undated=1'),{},{user:{id:1,role:'admin',companyRole:'owner',companyId,isMaster:true}});
 let tasks=await readApi(1);assert.equal(tasks.find(row=>row.id===id).deal_intent,'hot');assert.equal(tasks.find(row=>row.id===id).priority,'low');
 run("UPDATE deals SET lead_temperature='cold' WHERE id=?",[hot]);tasks=await readApi(1);assert.equal(tasks.find(row=>row.id===id).deal_intent,'cold');assert.equal(tasks.find(row=>row.id===id).priority,'low');
 assert.equal((await readApi(company)).some(row=>row.id===id),false);
});
