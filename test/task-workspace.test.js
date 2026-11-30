import {taskLocalDateTime,taskDateTimeISO} from '../public/assets/task-cell-editor.js';
import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {taskDeadlineRange,taskMatchesDeadline,taskDefinition,taskIcon} from '../public/assets/task-policy.js';
const folder=mkdtempSync(join(tmpdir(),'task-workspace-'));process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';const {db,get,run,ensureCompanyPipelines}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {routeApi}=await import('../src/api.js');run("INSERT OR IGNORE INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(1,1,'owner',1)");after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});const ctx={user:{id:1,companyId:1,role:'admin'}},api=(method,path,body={},context=ctx)=>routeApi({method},null,new URL('http://local'+path),body,context);
test('deadline filters use Sao Paulo dates, Monday weeks, future/overdue boundaries and undated tasks',()=>{
 const now=new Date('2026-11-14T02:30:00Z');assert.deepEqual(taskDeadlineRange('today',{},now),{start:'2026-11-13',end:'2026-11-13'});assert.deepEqual(taskDeadlineRange('tomorrow',{},now),{start:'2026-11-14',end:'2026-11-14'});assert.deepEqual(taskDeadlineRange('week',{},now),{start:'2026-11-09',end:'2026-11-15'});assert.deepEqual(taskDeadlineRange('next_week',{},now),{start:'2026-11-16',end:'2026-11-22'});
 assert.deepEqual(taskDeadlineRange('completed',{},now),{start:'0001-01-01',end:'9999-12-31'});
 for(const due_at of [null,'2020-01-01T12:00:00Z','2026-11-14T02:00:00Z']){const done={status:'completed',due_at};assert.ok(taskMatchesDeadline(done,'completed',{},now));for(const period of ['todo','overdue','today','tomorrow','week','next_week','custom'])assert.ok(!taskMatchesDeadline(done,period,{start:'2020-01-01',end:'2030-01-01'},now));}
 assert.ok(!taskMatchesDeadline({status:'pending'},'completed',{},now));assert.ok(!taskMatchesDeadline({status:'cancelled'},'completed',{},now));
 const task={status:'pending',due_at:'2026-11-14T02:00:00Z'};assert.ok(taskMatchesDeadline(task,'today',{},now));assert.ok(taskMatchesDeadline(task,'overdue',{},now));assert.ok(!taskMatchesDeadline({...task,due_at:'2026-11-14T03:30:00Z'},'today',{},now));assert.ok(taskMatchesDeadline({...task,due_at:'2026-11-14T03:30:00Z'},'tomorrow',{},now));assert.ok(taskMatchesDeadline({status:'pending'},'todo',{},now));assert.ok(!taskMatchesDeadline({status:'pending'},'today',{},now));assert.ok(!taskMatchesDeadline({...task,status:'completed'},'overdue',{},now));assert.ok(!taskMatchesDeadline({...task,status:'cancelled'},'today',{},now));assert.ok(taskMatchesDeadline(task,'custom',{start:'2026-11-13',end:'2026-11-14'},now));
});
test('tenant task type catalog supports names/icons, stable IDs, archived history and role isolation',async()=>{
 const types=await api('GET','/api/task-types');for(const id of ['call','whatsapp','email','meeting','other'])assert.ok(types.some(type=>type.id===id));
 const foreign=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Task foreign','task-foreign','active')").lastInsertRowid);
 await assert.rejects(()=>api('POST','/api/task-types',{name:'Custom',icon:'file'},{user:{...ctx.user,role:'agent'}}),e=>e.statusCode===403);
 let catalog=await api('POST','/api/task-types',{name:'Enviar proposta',icon:'file'});const type=catalog.find(type=>type.name==='Enviar proposta');assert.ok(type.id.startsWith('custom_'));assert.ok(!(await api('GET','/api/task-types',{}, {user:{...ctx.user,companyId:foreign}})).some(item=>item.id===type.id));
 const task=await api('POST','/api/tasks',{title:'Proposta task',type:type.id,assigned_to:1,due_at:'2026-11-16T12:00:00Z'});assert.equal(task.type,type.id);
 catalog=await api('PATCH','/api/task-types',{id:type.id,name:'Orçamento',icon:'star'});assert.equal(taskDefinition(task,catalog).name,'Orçamento');assert.equal(taskDefinition(task,catalog).icon,'star');assert.equal(get('SELECT type FROM tasks WHERE id=?',[task.id]).type,type.id);
 await api('DELETE','/api/task-types',{id:type.id});
 assert.ok(!(await api('GET','/api/task-types')).some(item=>item.id===type.id));
 const history=await api('GET','/api/task-types?include_inactive=1');assert.equal(taskDefinition(task,history).name,'Orçamento');assert.equal(taskDefinition(task,history).is_active,false);
 await api('PATCH',`/api/tasks/${task.id}`,{title:'Historical type still editable',type:type.id});
 await assert.rejects(()=>api('POST','/api/tasks',{title:'New archived type',type:type.id}),e=>e.statusCode===400);
 await api('PATCH','/api/tasks/bulk',{ids:[task.id],action:'move',type:'whatsapp'});assert.equal(get('SELECT type FROM tasks WHERE id=?',[task.id]).type,'whatsapp');
 await assert.rejects(()=>api('PATCH',`/api/tasks/${task.id}`,{type:type.id}),e=>e.statusCode===400);
 await assert.rejects(()=>api('PATCH',`/api/tasks/${task.id}`,{type:'unknown-foreign-type'}),e=>e.statusCode===400);await assert.rejects(()=>api('POST','/api/task-types',{name:'Evil',icon:'<script>'}),e=>e.statusCode===400);await api('DELETE','/api/task-types',{id:'meeting'});assert.ok(!(await api('GET','/api/task-types')).some(item=>item.id==='meeting'));assert.ok((await api('GET','/api/task-types',{}, {user:{...ctx.user,companyId:foreign}})).some(item=>item.id==='meeting'));assert.ok(!taskIcon('<script>').includes('<script>'));
});
test('task cell edits preserve completion history and validate tenant relations and owners',async()=>{
 const first=get('SELECT id,contact_id FROM deals ORDER BY id LIMIT 1'),other=get('SELECT id FROM contacts WHERE company_id=1 AND id!=? LIMIT 1',[first.contact_id]);
 const task=await api('POST','/api/tasks',{title:'Editable task',type:'email',deal_id:first.id,assigned_to:1});
 await api('PATCH',`/api/tasks/${task.id}`,{status:'completed'});const completed=get('SELECT completed_at FROM tasks WHERE id=?',[task.id]).completed_at;
 await api('PATCH',`/api/tasks/${task.id}`,{title:'Renamed',type:'whatsapp',priority:'high',due_at:'2026-11-20T12:30:00Z'});
 assert.deepEqual({...get('SELECT title,type,priority,completed_at FROM tasks WHERE id=?',[task.id])},{title:'Renamed',type:'whatsapp',priority:'high',completed_at:completed});
 await api('PATCH',`/api/tasks/${task.id}`,{contact_id:other.id});assert.equal(get('SELECT deal_id FROM tasks WHERE id=?',[task.id]).deal_id,null);
 await api('PATCH',`/api/tasks/${task.id}`,{deal_id:first.id});assert.equal(get('SELECT contact_id FROM tasks WHERE id=?',[task.id]).contact_id,first.contact_id);
 const foreign=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Cell foreign','cell-foreign','active')").lastInsertRowid),foreignContact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Foreign','5511888880011')",[foreign]).lastInsertRowid),foreignOwner=Number(run("INSERT INTO users(name,email,password_hash,role) VALUES('Foreign owner','cell-owner@example.test','unused','agent')").lastInsertRowid),foreignDeal=(()=>{ensureCompanyPipelines(foreign);const foreignStage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=? AND p.company_id=? AND p.kind='sales' ORDER BY s.id LIMIT 1",[foreign,foreign]);assert.ok(foreignStage);return Number(run("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Foreign deal')",[foreignContact,foreignStage.id]).lastInsertRowid);})();
 run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,'agent',1)",[foreign,foreignOwner]);
 for(const patch of [{contact_id:foreignContact},{deal_id:foreignDeal},{assigned_to:foreignOwner},{due_at:'invalid'},{title:'  '},{priority:'unknown'},{status:'unknown'},{deal_id:first.id,contact_id:other.id}])await assert.rejects(()=>api('PATCH',`/api/tasks/${task.id}`,patch),e=>e.statusCode===400);
 await assert.rejects(()=>api('PATCH',`/api/tasks/${task.id}`,{title:'Foreign edit'},{user:{...ctx.user,companyId:foreign}}),e=>e.statusCode===404);
 assert.equal(get('SELECT title FROM tasks WHERE id=?',[task.id]).title,'Renamed');
 await api('PATCH',`/api/tasks/${task.id}`,{status:'pending',due_at:null,assigned_to:null,deal_id:null,contact_id:null});const result=get('SELECT completed_at,due_at,assigned_to,deal_id,contact_id FROM tasks WHERE id=?',[task.id]);assert.ok(Object.values(result).every(value=>value===null));
});

test('inline task dates match the table timezone independently of device timezone',()=>{assert.equal(taskLocalDateTime('2026-11-20T17:30:00Z'),'2026-11-20T14:30');assert.equal(taskDateTimeISO('2026-11-20T14:30'),'2026-11-20T17:30:00.000Z');assert.equal(taskLocalDateTime('2026-11-20T02:30:00Z'),'2026-11-19T23:30');});

test('task preference colors and complete ordering persist with tenant validation',async()=>{
 const items=await api('POST','/api/task-types',{name:'Contrato final',icon:'flag',color:'#844CB8'}),item=items.find(type=>type.name==='Contrato final');
 assert.equal(item.color,'#844CB8');const ids=items.map(type=>type.id).reverse();
 assert.deepEqual((await api('PUT','/api/task-types',{ids})).map(type=>type.id),ids);
 assert.deepEqual((await api('GET','/api/task-types')).map(type=>type.id),ids);
 await api('PATCH','/api/task-types',{id:item.id,color:'#177DA3',icon:'star'});
 const changed=(await api('GET','/api/task-types')).find(type=>type.id===item.id);assert.equal(changed.color,'#177DA3');assert.equal(changed.icon,'star');
 for(const body of [{ids:ids.slice(1)},{ids:ids.map(()=>ids[0])},{ids:[...ids.slice(1),'foreign']}])await assert.rejects(()=>api('PUT','/api/task-types',body),e=>e.statusCode===400);
 await assert.rejects(()=>api('PATCH','/api/task-types',{id:item.id,color:'red; display:none'}),e=>e.statusCode===400);
 await assert.rejects(()=>api('PUT','/api/task-types',{ids},{user:{...ctx.user,role:'agent'}}),e=>e.statusCode===403);
 const snapshot=JSON.parse(get('SELECT value FROM settings WHERE key=?',['task-types:1']).value);assert.equal(snapshot.find(type=>type.id===item.id).icon,'star');assert.ok(snapshot.some(type=>type.is_active===false));
});
