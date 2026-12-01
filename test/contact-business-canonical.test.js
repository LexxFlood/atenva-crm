import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const directory=mkdtempSync(join(tmpdir(),'atenva-contact-business-'));
for(const key of Object.keys(process.env))if(/^(?:ORACLE_|SUPABASE_|AI_|WHATSAPP_)/.test(key))delete process.env[key];
Object.assign(process.env,{DATABASE_PATH:join(directory,'fixture.sqlite'),NODE_ENV:'test',WHATSAPP_SIMULATE:'true'});
const {db,all,get,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {updateContactDetails}=await import('../src/contact-details.js');
const {conversationBusinessContext,updateConversationBusiness,attachConversationBusinesses}=await import('../src/inbox-business.js');
const {editContactTypes}=await import('../src/contact-types.js');
const {defaultDealTitle}=await import('../src/deal-title.js');
const {routeApi}=await import('../src/api.js');
const {bindWorkflowDeal,resolveWorkflowDeal}=await import('../src/pipeline-workflow.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
let serial=0;
function fixture(){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Canonical account',?,'active')",['canonical-business-'+(++serial)]).lastInsertRowid);ensureCompanyPipelines(company);
 const stages=all("SELECT s.id,s.pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.local_position,s.id LIMIT 3",[company]);
 const contact=Number(run("INSERT INTO contacts(company_id,name,whatsapp_profile_name,phone,commercial_type) VALUES(?,'Original CRM name','WhatsApp identity',?,'lead')",[company,'manual:canonical-'+serial]).lastInsertRowid),conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact]).lastInsertRowid);
 const create=(stage=stages[0].id,status='open')=>Number(run("INSERT INTO deals(contact_id,stage_id,title,status) VALUES(?,?,'Same project title',?)",[contact,stage,status]).lastInsertRowid);
 const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}};
 return {company,contact,conversation,stages,create,context};
}

test('contact edits advance every primary and linked business version while preserving independent titles and history',()=>{
 const f=fixture(),primary=[f.create(),f.create(f.stages[1].id),f.create(f.stages[0].id,'won')],other=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Other primary',?)",[f.company,'manual:linked-'+serial]).lastInsertRowid),linked=Number(run("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Linked independent project')",[other,f.stages[0].id]).lastInsertRowid);
 run('INSERT INTO deal_people(company_id,deal_id,contact_id,created_by) VALUES(?,?,?,1)',[f.company,linked,f.contact]);const ids=[...primary,linked],before=new Map(ids.map(id=>[id,get('SELECT * FROM deals WHERE id=?',[id])]));
 const history=get('SELECT count(*) total FROM workflow_stage_history WHERE contact_id=?',[f.contact]).total;
 const saved=updateContactDetails(f.company,f.contact,{name:'Canonical manual name',email:'NEW@EXAMPLE.TEST',job_title:'Director'});
 assert.equal(saved.display_name,'Canonical manual name');assert.equal(saved.whatsapp_profile_name,'WhatsApp identity');assert.equal(saved.email,'new@example.test');assert.equal(defaultDealTitle(saved),'Canonical manual name');
 for(const id of ids){const current=get('SELECT * FROM deals WHERE id=?',[id]);assert.equal(current.workflow_version,before.get(id).workflow_version+1);for(const key of ['title','status','stage_id','workflow_uuid','contact_id'])assert.equal(current[key],before.get(id)[key]);}
 assert.equal(get('SELECT count(*) total FROM workflow_stage_history WHERE contact_id=?',[f.contact]).total,history);
 const second=updateContactDetails(f.company,f.contact,{address:'New personal address',expected_updated_at:saved.updated_at});assert.ok(second.updated_at>saved.updated_at);
 assert.throws(()=>updateContactDetails(f.company,f.contact,{email:'stale@example.test',expected_updated_at:saved.updated_at}),error=>error.statusCode===409);
});

test('source business owns its version increment and company changes never double-touch other businesses',()=>{
 const f=fixture(),source=f.create(),second=f.create(),before=get('SELECT workflow_version FROM deals WHERE id=?',[second]).workflow_version;
 updateContactDetails(f.company,f.contact,{name:'Changed via source business'},{sourceDealId:source});assert.equal(get('SELECT workflow_version FROM deals WHERE id=?',[source]).workflow_version,1);assert.equal(get('SELECT workflow_version FROM deals WHERE id=?',[second]).workflow_version,before+1);
 const first=updateContactDetails(f.company,f.contact,{company_record:{name:'First employer'}}),versions=new Map([source,second].map(id=>[id,get('SELECT workflow_version FROM deals WHERE id=?',[id]).workflow_version]));
 updateContactDetails(f.company,f.contact,{name:'Updated person',company_record:{id:first.organization_id,name:'Renamed employer'}});
 for(const id of [source,second])assert.equal(get('SELECT workflow_version FROM deals WHERE id=?',[id]).workflow_version,versions.get(id)+1);
});

test('the inbox chooser omits historical or unavailable cards and retains legitimate same-name open opportunities',()=>{
 const f=fixture(),active=f.create(),second=f.create(f.stages[1].id),historical=[f.create(f.stages[0].id,'won'),f.create(f.stages[0].id,'lost')],hidden=f.create(f.stages[2].id),pending=f.create(),excluded=f.create();run('UPDATE deals SET commercial_excluded=1 WHERE id=?',[excluded]);
 run("INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position,is_visible) VALUES(?,?,'Hidden historical stage',3,0) ON CONFLICT(company_id,stage_id) DO UPDATE SET is_visible=0",[f.company,f.stages[2].id]);run("UPDATE deals SET admission_status='pending' WHERE id=?",[pending]);
 const archivedPipeline=Number(run("INSERT INTO pipelines(company_id,name,kind) VALUES(?,'Archived commercial','custom')",[f.company]).lastInsertRowid),position=get('SELECT MAX(position)+1 AS next FROM pipeline_stages').next,archivedStage=Number(run("INSERT INTO pipeline_stages(name,position,color,probability,is_closed,pipeline_id,company_id) VALUES(?,?,'#51806B',0,0,?,?)",['archived-stage-'+serial,position,archivedPipeline,f.company]).lastInsertRowid),archived=f.create(archivedStage);run('UPDATE pipelines SET archived_at=CURRENT_TIMESTAMP WHERE id=?',[archivedPipeline]);
 run('INSERT INTO workflow_conversation_deals(company_id,conversation_id,deal_id,is_primary) VALUES(?,?,?,1)',[f.company,f.conversation,historical[0]]);
 const context=conversationBusinessContext(f.company,f.conversation);assert.deepEqual(new Set(context.deals.map(deal=>deal.id)),new Set([active,second]));assert.equal(context.selected_deal_id,null);
 assert.equal(resolveWorkflowDeal(f.company,f.contact,f.conversation),null,'a closed historical binding cannot authorize current events');
 const row=attachConversationBusinesses(f.company,[{id:f.conversation,contact_id:f.contact}])[0];assert.equal(row.business_count,2);assert.equal(row.business_deal_id,null);
 for(const id of [...historical,hidden,pending,excluded,archived]){const before=get('SELECT * FROM deals WHERE id=?',[id]);assert.throws(()=>updateConversationBusiness(f.context,f.conversation,{deal_id:id,expected_deal_uuid:before.workflow_uuid,deal_title:'Must not modify history'}),error=>error.statusCode===409);assert.throws(()=>bindWorkflowDeal(f.company,f.conversation,id,1),error=>error.statusCode===409);assert.deepEqual(get('SELECT * FROM deals WHERE id=?',[id]),before);}
 bindWorkflowDeal(f.company,f.conversation,active,1);assert.equal(resolveWorkflowDeal(f.company,f.contact,f.conversation).id,active);
 assert.equal(get('SELECT count(*) total FROM deals WHERE contact_id=?',[f.contact]).total,8);
});

test('inbox classification validates the current company catalog and preserves records when selecting a custom type',()=>{
 const f=fixture(),deal=f.create(),catalog=editContactTypes(db,f.company,'POST',null,{label:'Investor'}),custom=catalog.find(item=>item.label==='Investor'),other=fixture(),foreign=editContactTypes(db,other.company,'POST',null,{label:'External custom'}).find(item=>item.label==='External custom');
 assert.throws(()=>updateConversationBusiness(f.context,f.conversation,{commercial_type:foreign.key}),error=>error.statusCode===400);
 const saved=updateConversationBusiness(f.context,f.conversation,{commercial_type:custom.key,expected_contact_type:'lead'});assert.equal(saved.commercial_type,custom.key);assert.equal(saved.business_count,0);assert.equal(get('SELECT title FROM deals WHERE id=?',[deal]).title,'Same project title');assert.ok(get('SELECT id FROM conversations WHERE id=?',[f.conversation]));
});

test('manual business creation replays one durable identity per request while independent same-name opportunities remain separate',async()=>{
 const f=fixture(),key=randomUUID(),body={contact_id:f.contact,stage_id:f.stages[0].id,title:'Identical title'},call=(scope,input,requestKey=key)=>routeApi({method:'POST',headers:{'idempotency-key':requestKey}},null,new URL('http://fixture/api/deals'),input,scope.context);
 const first=await call(f,body),replay=await call(f,body);assert.equal(replay.id,first.id);assert.equal(replay.workflow_uuid,first.workflow_uuid);assert.equal(get('SELECT COUNT(*) total FROM deals WHERE contact_id=?',[f.contact]).total,1);assert.equal(get("SELECT COUNT(*) total FROM activities WHERE contact_id=? AND action='deal_created'",[f.contact]).total,1);
 await assert.rejects(()=>call(f,{...body,stage_id:f.stages[1].id}),error=>error.statusCode===409);assert.equal(get('SELECT COUNT(*) total FROM deals WHERE contact_id=?',[f.contact]).total,1);
 const distinct=await call(f,body,randomUUID());assert.notEqual(distinct.id,first.id);assert.notEqual(distinct.workflow_uuid,first.workflow_uuid);assert.equal(conversationBusinessContext(f.company,f.conversation).deals.length,2);
 const other=fixture(),external=await call(other,{...body,contact_id:other.contact,stage_id:other.stages[0].id});assert.notEqual(external.id,first.id);assert.equal(get('SELECT COUNT(*) total FROM workflow_idempotency WHERE key=?',[key]).total,2);assert.equal(conversationBusinessContext(other.company,other.conversation).deals[0].id,external.id);assert.ok(!conversationBusinessContext(f.company,f.conversation).deals.some(deal=>deal.id===external.id));
});
