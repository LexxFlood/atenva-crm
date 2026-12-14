import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-permissions-'));process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';process.env.PLATFORM_PRIMARY_ADMIN_EMAIL='general@permissions.test';
const {db,run,get,ensureCompanyPipelines}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {routeApi}=await import('../src/api.js');const {hashPassword,login,authenticate}=await import('../src/auth.js');const {permissionKeys,defaultRolePermissions}=await import('../public/assets/role-permission-policy.js');
run("UPDATE users SET email='general@permissions.test',is_master=1,password_hash=? WHERE id=1",[hashPassword('PreviewPass!2026')]);
const general={user:{id:1,role:'admin',isMaster:true,isGeneralAdmin:true,companyId:1}},agentId=Number(run("INSERT INTO users(name,email,role,is_active,password_hash,active_company_id) VALUES('Atendente','agent@permissions.test','agent',1,?,1)",[hashPassword('PreviewPass!2026')]).lastInsertRowid);run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(1,?,'agent',1)",[agentId]);
function companyActor(name,role){const id=Number(run('INSERT INTO users(name,email,role,is_active,password_hash,active_company_id) VALUES(?,?,?,1,?,1)',[name,`${name}@permissions.test`,role,hashPassword('PreviewPass!2026')]).lastInsertRowid);run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(1,?,?,1)',[id,role==='admin'?'owner':role]);return {user:{id,role,companyRole:role==='admin'?'owner':role,companyId:1}};}
const agent={user:{id:agentId,role:'agent',companyId:1}},manager=companyActor('manager','manager'),admin=companyActor('admin','admin');
const api=(method,path,body={},ctx=general)=>routeApi({method,headers:{}},null,new URL('http://local'+path),body,ctx);
const state=()=>api('GET','/api/company/role-permissions',{},admin);const save=async changes=>{const value=await state();for(const [role,patch] of Object.entries(changes))Object.assign(value.roles[role],patch);return api('PUT','/api/company/role-permissions',value,admin);};
const forbidden=promise=>assert.rejects(promise,e=>e.statusCode===403);
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
test('company administrators manage grants while managers and delegated agents can only read them; administrative levels stay immutable',async()=>{
 for(const context of [agent,manager,{user:{...agent.user,isGeneralAdmin:true,isPlatformAdmin:true,isMaster:true}}])await forbidden(()=>api('PUT','/api/company/role-permissions',{},context));
 for(const context of [agent,{user:{...agent.user,isGeneralAdmin:true}}])await forbidden(()=>api('GET','/api/company/role-permissions',{},context));
 const value=await state();assert.deepEqual(value.roles.manager,defaultRolePermissions('manager'));assert.deepEqual(value.roles.agent,defaultRolePermissions('agent'));
 assert.deepEqual(await api('GET','/api/company/role-permissions',{},manager),value);
 await assert.rejects(()=>api('PUT','/api/company/role-permissions',{...value,roles:{...value.roles,admin:{}}}),e=>e.statusCode===400);
 await assert.rejects(()=>api('PUT','/api/company/role-permissions',{...value,roles:{...value.roles,agent:{...value.roles.agent,'users.manage':true}}}),e=>e.statusCode===400);
 await assert.rejects(()=>api('PUT','/api/company/role-permissions',{...value,roles:{...value.roles,agent:{...value.roles.agent,'deals.delete':'true'}}}),e=>e.statusCode===400);
 const saved=await save({agent:{'deals.create':false}});assert.equal(saved.revision,value.revision+1);await assert.rejects(()=>api('PUT','/api/company/role-permissions',value),e=>e.statusCode===409);
 assert.ok(get("SELECT id FROM security_events WHERE event_type='company_role_permissions_updated'"));
 await save({agent:{'account.view':true}});const readOnly=await state();assert.equal((await api('GET','/api/company/role-permissions',{},agent)).roles.agent['account.view'],true);await forbidden(()=>api('PUT','/api/company/role-permissions',readOnly,agent));
});
test('grants are company scoped, cover bulk routes and remain effective for existing authenticated sessions',async()=>{
 const session=login({email:'agent@permissions.test',password:'PreviewPass!2026',ip:'127.0.0.1',userAgent:'permissions test'});const request={headers:{cookie:session.cookie.split(';')[0]}};assert.equal(session.user.permissions['deals.create'],false);
 const foreign=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Other','permissions-other','active')").lastInsertRowid);ensureCompanyPipelines(foreign);
 const independent=await api('GET','/api/company/role-permissions',{}, {user:{...general.user,companyId:foreign}});assert.equal(independent.roles.agent['deals.create'],true);
 await save({manager:{'tasks.delete':false},agent:{'tasks.delete':false,'deals.delete':false,'deals.edit':false,'conversations.delete':false,'menu.organize':false}});
 const attempts=[['POST','/api/deals',{}],['PATCH','/api/deals/1',{}],['POST','/api/deals/bulk',{action:'delete'}],['POST','/api/deals/bulk',{action:'owner'}],['DELETE','/api/tasks/1',{}],['DELETE','/api/tasks/bulk',{ids:[1]}],['PUT','/api/user/preferences/sidebar-order',{}],['POST','/api/conversations/1/list-actions',{action:'delete',confirm:true}],['POST','/api/conversations/1/list-actions',{action:'clear',confirm:true}]];
 for(const [method,path,body] of attempts)await forbidden(()=>api(method,path,body,agent));await forbidden(()=>api('DELETE','/api/tasks/bulk',{ids:[1]},manager));
 assert.equal(authenticate(request).user.permissions['menu.organize'],false);await save({agent:{'menu.organize':true,'deals.create':true}});assert.equal(authenticate(request).user.permissions['menu.organize'],true);assert.equal(authenticate(request).user.permissions['deals.create'],true);
});
test('catalog create, edit, delete and reorder are independent and cannot grant access to another tenant',async()=>{
 await save({agent:{'loss_reasons.create':true,'task_types.create':true}});
 const reason=await api('POST','/api/loss-reasons',{name:'Allowed creation'},agent);const types=await api('POST','/api/task-types',{name:'Allowed task',icon:'star'},agent);const type=types.find(t=>t.name==='Allowed task');
 for(const [method,path,body] of [['PATCH',`/api/loss-reasons/${reason.id}`,{name:'No'}],['DELETE',`/api/loss-reasons/${reason.id}`,{}],['PUT','/api/loss-reasons/order',{ids:[]}],['PATCH','/api/task-types',{id:type.id,name:'No'}],['DELETE','/api/task-types',{id:type.id}],['PUT','/api/task-types',{ids:[]}]])await forbidden(()=>api(method,path,body,agent));
 await save({agent:{'loss_reasons.edit':true,'loss_reasons.delete':true,'loss_reasons.reorder':true,'task_types.edit':true,'task_types.delete':true,'task_types.reorder':true}});
 await api('PATCH',`/api/loss-reasons/${reason.id}`,{name:'Updated'},agent);const reasons=await api('GET','/api/loss-reasons',{},agent);await api('PUT','/api/loss-reasons/order',{ids:reasons.map(r=>r.id).reverse()},agent);await api('DELETE',`/api/loss-reasons/${reason.id}`,{},agent);
 await api('PATCH','/api/task-types',{id:type.id,name:'Updated task'},agent);await api('PUT','/api/task-types',{ids:types.map(t=>t.id).reverse()},agent);await api('DELETE','/api/task-types',{id:type.id},agent);
 const foreign=get("SELECT id FROM company_profiles WHERE slug='permissions-other'").id;await assert.rejects(()=>api('PATCH',`/api/loss-reasons/${reasons[0].id}`,{name:'Foreign'}, {user:{...general.user,companyId:foreign}}),e=>e.statusCode===404);
});
test('manual conversation creation is isolated, idempotent, sends nothing and never creates a deal',async()=>{
 await save({agent:{'conversations.create':false}});await forbidden(()=>api('POST','/api/conversations',{name:'New person',phone:'5511999988888'},agent));await save({agent:{'conversations.create':true}});
 const before=Number(get('SELECT COUNT(*) AS n FROM deals').n),messages=get('SELECT COUNT(*) AS n FROM messages').n;const first=await api('POST','/api/conversations',{name:'New person',phone:'55 11 99998-8888'},agent),again=await api('POST','/api/conversations',{name:'New person',phone:'+55 (11) 99998-8888'},agent);assert.equal(first.id,again.id);assert.equal(get('SELECT COUNT(*) AS n FROM deals').n,before);assert.equal(get('SELECT COUNT(*) AS n FROM messages').n,messages);
 const foreign=get("SELECT id FROM company_profiles WHERE slug='permissions-other'").id;await assert.rejects(()=>api('POST','/api/conversations',{contact_id:first.contact_id},{user:{...general.user,companyId:foreign}}),e=>e.statusCode===404);
 await api('POST',`/api/conversations/${first.id}/list-actions`,{action:'delete',confirm:true});await save({agent:{'conversations.delete':true}});await api('POST',`/api/conversations/${first.id}/list-actions`,{action:'delete',confirm:true},agent);assert.ok(get('SELECT id FROM conversations WHERE id=?',[first.id]));
});
test('denied task creation cannot bypass policy via Google Agenda or agent proposals',async()=>{
 await save({manager:{'tasks.create':false,'tasks.edit':false}});for(const method of ['POST','PATCH'])await forbidden(()=>api(method,'/api/integrations/google/events',{event_id:'known'},manager));
 const session=Number(run("INSERT INTO agent_command_sessions(company_id,created_by,title) VALUES(1,?,'test')",[agentId]).lastInsertRowid),message=Number(run("INSERT INTO agent_command_messages(session_id,role,content) VALUES(?,'assistant','test')",[session]).lastInsertRowid),proposal=Number(run("INSERT INTO agent_action_proposals(company_id,session_id,message_id,action_type,label,arguments,created_by) VALUES(1,?,?,'create_task','test','{}',?)",[session,message,agentId]).lastInsertRowid);
 await forbidden(()=>api('POST',`/api/agent/command/actions/${proposal}/apply`,{},manager));
});

test('a grant permits deal deletion while a denied cascade preserves linked records',async()=>{
 const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=1 AND p.company_id=1 AND p.kind<>'customers' LIMIT 1").id,created=await api('POST','/api/deals',{title:'Protected deal',stage_id:stage});
 await save({manager:{'deals.delete':false}});await forbidden(()=>api('DELETE','/api/contacts/bulk',{ids:[created.contact_id]},manager));assert.ok(get('SELECT id FROM deals WHERE id=?',[created.id]));
 await save({agent:{'deals.delete':true}});await api('DELETE',`/api/deals/${created.id}`,{},agent);assert.ok(!get('SELECT id FROM deals WHERE id=?',[created.id]));
});

test('delegated pipeline creation and editing include their outcome and conversation rules',async()=>{
 await forbidden(()=>api('POST','/api/pipelines',{name:'Denied'},agent));await save({agent:{'pipelines.create':true,'pipelines.edit':true}});const pipeline=await api('POST','/api/pipelines',{name:'Delegated pipeline',stages:['Entrada','Contrato']},agent),record=await api('GET',`/api/pipeline?pipeline_id=${pipeline.id}`,{},agent);
 await api('PUT',`/api/pipelines/${pipeline.id}/stages`,{name:'Delegated update',stages:record.stages.map(stage=>({id:stage.id,name:stage.name}))},agent);
 await api('PUT','/api/pipeline-outcome-rules',{pipeline_id:pipeline.id,won_target_stage_id:null,lost_target_stage_id:null},agent);await api('PUT','/api/pipeline-conversation-rules',{pipeline_id:pipeline.id,rules:[]},agent);
 await save({agent:{'pipelines.edit':false}});await forbidden(()=>api('PUT','/api/pipeline-outcome-rules',{pipeline_id:pipeline.id},agent));
});
