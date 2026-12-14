import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const directory=mkdtempSync(join(tmpdir(),'atenva-contact-owner-'));
Object.assign(process.env,{DATABASE_PATH:join(directory,'db'),NODE_ENV:'test'});
for(const name of ['ATENVA_SNAPSHOT_PROVIDER','ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_DELTA_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'])delete process.env[name];
const database=await import('../src/db.js'),{run,get,all,ensureCompanyPipelines}=database;
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {conversationTransferOptions,transferContactOwner}=await import('../src/contact-ownership.js');
const {workflowPipeline,saveWorkflowPolicy}=await import('../src/pipeline-workflow-policy.js');
const {privateOwnerEmail}=await import('../src/private-company.js');
const originalFetch=globalThis.fetch;let network=0;globalThis.fetch=async()=>{network++;throw Error('No external calls in ownership tests');};
after(()=>{globalThis.fetch=originalFetch;assert.equal(network,0);database.closeDatabase();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function person(companyId,role='agent',{active=true,membership=true,master=false}={}){const n=++serial,id=Number(run('INSERT INTO users(name,email,role,is_active,is_master,active_company_id) VALUES(?,?,?,?,?,?)',[`Owner ${n}`,`owner-${n}@transfer.test`,role,active?1:0,master?1:0,companyId]).lastInsertRowid);run('INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(?,?,?,?)',[companyId,id,role,membership?1:0]);return id;}
function fixture(){
 const n=++serial,company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES(?,?,'active')",[`Transfer ${n}`,`transfer-${n}`]).lastInsertRowid);ensureCompanyPipelines(company);const actor=person(company),old=person(company,'manager'),admin=person(company,'admin'),agent=person(company),manager=person(company,'manager');
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,whatsapp_id,custom_fields) VALUES(?,'Original WhatsApp name',?,?,'{\"tracking\":\"keep\"}')",[company,`551199${String(n).padStart(7,'0')}`,`551199${String(n).padStart(7,'0')}`]).lastInsertRowid),stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=? AND p.kind='sales' AND s.is_closed=0 ORDER BY s.local_position,s.id LIMIT 1",[company]).id;
 const conversations=['open','waiting','snoozed','closed'].map(status=>Number(run("INSERT INTO conversations(contact_id,assigned_to,status,mode,summary,customer_window_until) VALUES(?,?,?,'human','Original summary','2099-01-01')",[contact,old,status]).lastInsertRowid));
 const deals=['open','open','won','lost'].map(status=>Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,closed_at) VALUES(?,?,?,'Original business',?,?)",[contact,stage,old,status,status==='open'?null:'2025-01-01']).lastInsertRowid));
 const message=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,sender_id,content,status,metadata) VALUES(?,'outbound','human',?,'Original author history','read','{\"kept\":true}')",[conversations[0],old]).lastInsertRowid);
 const task=(status,fields={})=>Number(run('INSERT INTO tasks(company_id,contact_id,deal_id,conversation_id,assigned_to,title,status) VALUES(?,?,?,?,?,?,?)',[company,fields.contact_id??contact,fields.deal_id??null,fields.conversation_id??null,old,'Original task',status]).lastInsertRowid);
 const tasks=[task('pending'),task('pending',{deal_id:deals[0]}),task('pending',{conversation_id:conversations[3]}),task('completed'),task('cancelled')];
 return {company,actor,old,admin,agent,manager,contact,stage,conversations,deals,message,tasks,task,context:{user:{id:actor,companyId:company,role:'agent'}}};
}
const api=(f,method,path,body={},headers={})=>routeApi({method,headers:{host:'localhost',...headers}},null,new URL('http://localhost'+path),body,f.context);
const reject=(promise,status)=>assert.rejects(promise,error=>!status||error.statusCode===status);
const capture=f=>({contact:get('SELECT * FROM contacts WHERE id=?',[f.contact]),conversations:all('SELECT * FROM conversations WHERE contact_id=? ORDER BY id',[f.contact]),deals:all('SELECT * FROM deals WHERE contact_id=? ORDER BY id',[f.contact]),tasks:all('SELECT * FROM tasks WHERE company_id=? ORDER BY id',[f.company]),messages:all('SELECT m.* FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.contact_id=? ORDER BY m.id',[f.contact]),activities:all('SELECT * FROM activities WHERE contact_id=? ORDER BY id',[f.contact])});
function assertAssigned(f,owner,{explicitClosed=null}={}){for(const id of f.conversations)assert.equal(get('SELECT assigned_to FROM conversations WHERE id=?',[id]).assigned_to,owner);for(const id of f.deals.slice(0,2))assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[id]).owner_id,owner);for(const id of f.deals.slice(2))assert.equal(get('SELECT owner_id FROM deals WHERE id=?',[id]).owner_id,id===explicitClosed?owner:f.old);for(const id of f.tasks.slice(0,3))assert.equal(get('SELECT assigned_to FROM tasks WHERE id=?',[id]).assigned_to,owner);for(const id of f.tasks.slice(3))assert.equal(get('SELECT assigned_to FROM tasks WHERE id=?',[id]).assigned_to,f.old);}

test('transfer candidates include active organization roles and exclude platform, inactive, removed and foreign identities',async()=>{
 const f=fixture(),other=fixture(),inactive=person(f.company,'agent',{active:false}),revoked=person(f.company,'manager',{membership:false}),master=person(f.company,'admin',{master:true});
 const result=await api(f,'GET',`/api/conversations/${f.conversations[0]}/transfer`);assert.equal(result.contact_id,f.contact);assert.equal(result.owner_id,f.old);assert.ok([f.admin,f.agent,f.manager].every(id=>result.owners.some(owner=>owner.id===id)));for(const id of [inactive,revoked,other.agent,master])assert.ok(!result.owners.some(owner=>owner.id===id));assert.deepEqual(Object.keys(result.owners[0]).sort(),['id','name','role']);assert.ok(!JSON.stringify(result).includes('@transfer.test'));
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`platform-admin-team:${master}`,String(f.company)]);const explicit=conversationTransferOptions(f.context,f.conversations[0]);assert.ok(!explicit.owners.some(owner=>owner.id===master));
 await reject(api(f,'GET',`/api/conversations/${other.conversations[0]}/transfer`),404);
});
test('a guarded combined owner and stage edit does not conflict with its own transfer version update',async()=>{
 const f=fixture(),deal=get('SELECT * FROM deals WHERE id=?',[f.deals[0]]),stage=get('SELECT pipeline_id FROM pipeline_stages WHERE id=?',[deal.stage_id]),policy=workflowPipeline(f.company,stage.pipeline_id),target=policy.stages.find(item=>item.id!==deal.stage_id&&!item.is_closed&&!['WON','LOST','ARCHIVED'].includes(item.policy.stage_type));assert.ok(target);
 saveWorkflowPolicy(f.company,stage.pipeline_id,f.admin,{revision:policy.revision,enabled:true,config:{manual_policy:'none'},stages:{},rules:[]});const etag=`${deal.workflow_uuid}:${deal.workflow_version}`;
 const result=await api(f,'PATCH',`/api/deals/${deal.id}`,{owner_id:f.admin,stage_id:target.id,workflow_expected_version:etag,expected_deal_uuid:deal.workflow_uuid,expected_version:etag,expected_updated_at:deal.updated_at},{'idempotency-key':randomUUID(),'if-match':etag});assert.equal(result.stage_id,target.id);assert.equal(result.owner_id,f.admin);assert.ok(result.workflow_version>deal.workflow_version);assertAssigned(f,f.admin);assert.deepEqual(result,await api(f,'GET',`/api/deals/${deal.id}`));
});
test('conversation transfer atomically synchronizes all conversations, open businesses and pending tasks while preserving history',async()=>{
 const f=fixture(),other=fixture(),before=capture(f),foreignBefore=capture(other);run('INSERT INTO settings(key,value) VALUES(?,?)',[`company-role-permissions:${f.company}`,JSON.stringify({roles:{agent:{'deals.edit':false}}})]);
 const result=await api(f,'POST',`/api/conversations/${f.conversations[0]}/transfer`,{owner_id:f.admin});assert.equal(result.owner_id,f.admin);assert.equal(result.conversation.assigned_to,f.admin);assert.equal(result.transfer.changed,true);assert.deepEqual(result.transfer.conversation_ids,f.conversations);assert.deepEqual(result.transfer.deal_ids,f.deals.slice(0,2));assertAssigned(f,f.admin);assert.deepEqual(capture(other),foreignBefore);
 const after=capture(f);assert.deepEqual(after.messages,before.messages);assert.deepEqual(after.conversations.map(({assigned_to,updated_at,...row})=>row),before.conversations.map(({assigned_to,updated_at,...row})=>row));assert.equal(after.contact.name,before.contact.name);assert.equal(after.contact.custom_fields,before.contact.custom_fields);assert.deepEqual(after.deals.slice(2),before.deals.slice(2));assert.deepEqual(after.tasks.slice(3),before.tasks.slice(3));assert.equal(after.activities.filter(item=>item.action==='contact_transferred').length,1);
 const replay=await api(f,'POST',`/api/conversations/${f.conversations[0]}/transfer`,{owner_id:f.admin});assert.equal(replay.transfer.changed,false);assert.deepEqual(capture(f),after);
});
test('compact conversation transfer leaves history in place and preserves the complete legacy response',async()=>{
 const f=fixture(),path=`/api/conversations/${f.conversations[0]}/transfer`,body={owner_id:f.admin};
 const messagesBefore=capture(f).messages;
 const compact=await api(f,'POST',path+'?compact=1',body);
 assert.equal(compact.transfer.changed,true);
 assert.equal(compact.conversation.assigned_to,f.admin);
 assert.equal(Object.hasOwn(compact.conversation,'messages'),false);
 assert.equal(Object.hasOwn(compact.conversation,'message_page'),false);
 assert.deepEqual(capture(f).messages,messagesBefore);
 const legacy=await api(f,'POST',path,body);
 assert.equal(legacy.transfer.changed,false);
 const {messages,...profile}=legacy.conversation;
 assert.deepEqual(messages.map(message=>message.id),[f.message]);
 assert.deepEqual(compact.conversation,profile);
});

test('changing a business owner uses the same transfer with only its entry permission and includes an explicitly edited closed business',async()=>{
 const f=fixture();run('INSERT INTO settings(key,value) VALUES(?,?)',[`company-role-permissions:${f.company}`,JSON.stringify({roles:{agent:{'conversations.edit':false}}})]);
 const selected=get('SELECT * FROM deals WHERE id=?',[f.deals[2]]),body={owner_id:f.manager,expected_deal_uuid:selected.workflow_uuid,expected_version:`${selected.workflow_uuid}:${selected.workflow_version}`,expected_updated_at:selected.updated_at};
 const result=await api(f,'PATCH',`/api/deals/${selected.id}`,body);assert.equal(result.owner_id,f.manager);assertAssigned(f,f.manager,{explicitClosed:selected.id});assert.equal(result.status,'won');assert.equal(result.closed_at,'2025-01-01');assert.deepEqual(result,await api(f,'GET',`/api/deals/${selected.id}`));
 const snapshots=capture(f);await reject(api(f,'PATCH',`/api/deals/${selected.id}`,{...body,owner_id:f.agent}),409);assert.deepEqual(capture(f),snapshots);
});
test('legacy conversation assignment PATCH follows the full transfer and preserves status/mode fields',async()=>{
 const f=fixture(),result=await api(f,'PATCH',`/api/conversations/${f.conversations[0]}`,{assigned_to:f.agent,priority:'urgent'});assert.equal(result.assigned_to,f.agent);assert.equal(result.priority,'urgent');assertAssigned(f,f.agent);assert.equal(get('SELECT status FROM conversations WHERE id=?',[f.conversations[3]]).status,'closed');
 await api(f,'PATCH',`/api/deals/${f.deals[0]}`,{owner_id:f.admin});assertAssigned(f,f.admin);await api(f,'PATCH',`/api/conversations/${f.conversations[0]}`,{assigned_to:null});assertAssigned(f,null);
});
test('foreign targets, inactive memberships, revoked actors and forged authority never partially transfer data',async()=>{
 const f=fixture(),foreign=fixture(),inactive=person(f.company,'agent',{active:false}),removed=person(f.company,'manager',{membership:false});const before=capture(f);
 for(const owner_id of [foreign.agent,inactive,removed,true,{},'1e2',-1,1.5]){await reject(api(f,'POST',`/api/conversations/${f.conversations[0]}/transfer`,{owner_id}),400);assert.deepEqual(capture(f),before);}
 await reject(api(f,'POST',`/api/conversations/${foreign.conversations[0]}/transfer`,{owner_id:f.admin}),404);assert.deepEqual(capture(f),before);
 await reject(api(f,'POST',`/api/conversations/${f.conversations[0]}/transfer`,{owner_id:f.admin,company_id:foreign.company}),400);assert.deepEqual(capture(f),before);
 const forged={...f,context:{user:{...f.context.user,role:'admin',isMaster:true,isPlatformAdmin:true}}};run("UPDATE user_company_memberships SET is_active=0 WHERE user_id=? AND company_id=?",[f.actor,f.company]);await reject(api(forged,'POST',`/api/conversations/${f.conversations[0]}/transfer`,{owner_id:f.admin}),403);assert.deepEqual(capture(f),before);
});
test('later validation failure rolls back assignments, tasks, versions and transfer audit in both legacy mutation paths',async()=>{
 const f=fixture(),before=capture(f);await reject(api(f,'PATCH',`/api/deals/${f.deals[0]}`,{owner_id:f.admin,contact:{email:'invalid email'}}),400);assert.deepEqual(capture(f),before);
 await reject(api(f,'PATCH',`/api/conversations/${f.conversations[0]}`,{assigned_to:f.admin,priority:'invalid-priority'}));assert.deepEqual(capture(f),before);
});
test('pending task propagation rejects forged foreign/mismatched relations and does not rewrite excluded business history',async()=>{
 const f=fixture(),foreign=fixture(),otherContact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Other contact',?)",[f.company,'manual:'+ ++serial]).lastInsertRowid),bad1=f.task('pending',{deal_id:foreign.deals[0]}),bad2=f.task('pending',{conversation_id:foreign.conversations[0]}),bad3=f.task('pending',{contact_id:otherContact,deal_id:f.deals[0]});
 const foreignTask=Number(run("INSERT INTO tasks(company_id,contact_id,assigned_to,title,status) VALUES(?,?,?,'Forged company task','pending')",[foreign.company,f.contact,f.old]).lastInsertRowid);
 const bad=[bad1,bad2,bad3,foreignTask],before=bad.map(id=>get('SELECT * FROM tasks WHERE id=?',[id]));transferContactOwner(f.context,{contactId:f.contact,ownerId:f.agent,conversationId:f.conversations[0]});for(let i=0;i<bad.length;i++)assert.deepEqual(get('SELECT * FROM tasks WHERE id=?',[bad[i]]),before[i]);assertAssigned(f,f.agent);assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
});
test('private workspace ownership stays exclusive even when a platform operator has an active membership',async()=>{
 const f=fixture();run("UPDATE company_profiles SET slug='padock-camiseteria' WHERE id=?",[f.company]);run("UPDATE users SET email=?,role='admin' WHERE id=?",[privateOwnerEmail,f.actor]);run("UPDATE user_company_memberships SET role='owner' WHERE company_id=? AND user_id=?",[f.company,f.actor]);
 const options=await api(f,'GET',`/api/conversations/${f.conversations[0]}/transfer`);assert.deepEqual(options.owners.map(row=>row.id),[f.actor]);const operator=person(f.company,'admin',{master:true}),intruder={...f,context:{user:{id:operator,companyId:f.company,role:'admin',isMaster:true,isPlatformAdmin:true}}};
 const before=capture(f);await reject(api(intruder,'GET',`/api/conversations/${f.conversations[0]}/transfer`),403);await reject(api(intruder,'POST',`/api/conversations/${f.conversations[0]}/transfer`,{owner_id:f.actor}),403);assert.deepEqual(capture(f),before);await api(f,'POST',`/api/conversations/${f.conversations[0]}/transfer`,{owner_id:f.actor});assertAssigned(f,f.actor);
});
test('excluded open businesses retain their historical owner while pending linked work transfers',async()=>{
 const f=fixture(),excluded=Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,commercial_excluded) VALUES(?,?,?,'Excluded historical business','open',1)",[f.contact,f.stage,f.old]).lastInsertRowid),linkedTask=f.task('pending',{deal_id:excluded}),before=get('SELECT * FROM deals WHERE id=?',[excluded]);assert.equal(get('SELECT 1 FROM approved_deals WHERE id=?',[excluded]),undefined);
 const result=await api(f,'POST',`/api/conversations/${f.conversations[0]}/transfer`,{owner_id:f.admin});assert.ok(!result.deal_ids.includes(excluded));assert.deepEqual(get('SELECT * FROM deals WHERE id=?',[excluded]),before);assert.equal(get('SELECT assigned_to FROM tasks WHERE id=?',[linkedTask]).assigned_to,f.admin);assertAssigned(f,f.admin);
});
