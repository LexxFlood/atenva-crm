import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'inbox-three-fields-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,run,all,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {classifyContact}=await import('../src/contact-classification.js');
const {bindWorkflowDeal}=await import('../src/pipeline-workflow.js');
const {sourceByCode}=await import('../src/lead-sources.js');
const context={user:{id:1,companyId:1,role:'admin',isMaster:true}};
const api=(method,path,body={},ctx=context)=>routeApi({method,headers:{}},null,new URL('http://fixture'+path),body,ctx);
const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=1 AND s.company_id=1 AND p.kind='sales' AND s.is_closed=0 ORDER BY s.id LIMIT 1").id;
const source=sourceByCode(1,'site');let sequence=0;
async function fixture(count=1){
 const contactId=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(1,?,?,'lead')",[`Pessoa ${++sequence}`,`manual:three-fields-${sequence}`]).lastInsertRowid);
 const conversationId=Number(run("INSERT INTO conversations(contact_id,mode,status) VALUES(?,'human','open')",[contactId]).lastInsertRowid),deals=[];
 for(let i=0;i<count;i++)deals.push(await api('POST','/api/deals',{title:`Negócio ${sequence}-${i}`,contact_id:contactId,stage_id:stage}));
 return {contactId,conversationId,deals,path:`/api/conversations/${conversationId}/business-fields`};
}
const body=(f,extra={})=>({deal_id:f.deals[0].id,expected_deal_uuid:f.deals[0].workflow_uuid,lead_source_id:source.id,lead_temperature:'hot',commercial_type:'lead',...extra});
const snapshot=f=>({contact:get('SELECT commercial_type,lifecycle,qualification FROM contacts WHERE id=?',[f.contactId]),deals:all('SELECT id,title,owner_id,updated_at,lead_source_id,lead_temperature,commercial_excluded FROM deals WHERE contact_id=? ORDER BY id',[f.contactId]),binding:all('SELECT deal_id,is_primary FROM workflow_conversation_deals WHERE conversation_id=?',[f.conversationId]),audit:get('SELECT COUNT(*) AS n FROM activities WHERE contact_id=?',[f.contactId]).n,attribution:get('SELECT COUNT(*) AS n FROM revenue_attributions WHERE contact_id=?',[f.contactId]).n});
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('one save updates origin, intent and type on exactly the selected business',async()=>{
 const f=await fixture(2),result=await api('PATCH',f.path,body(f));
 assert.equal(result.commercial_type,'lead');assert.equal(result.lifecycle,'lead');assert.equal(result.business_deal_id,f.deals[0].id);assert.equal(result.lead_source_id,source.id);assert.equal(result.lead_temperature,'hot');
 assert.equal(get('SELECT lead_temperature FROM deals WHERE id=?',[f.deals[1].id]).lead_temperature,null);
 const current=await api('GET',`/api/conversations/${f.conversationId}/business-context`);assert.equal(current.contact.commercial_type,'lead');assert.equal(current.selected_deal_id,f.deals[0].id);
});
test('manual prospect classification removes current cards while preserving exact selected metadata and independent history',async()=>{
 const f=await fixture(2),ids=f.deals.map(deal=>deal.id),result=await api('PATCH',f.path,body(f,{commercial_type:'prospect',deal_title:'Histórico do prospect selecionado'}));
 assert.equal(result.commercial_type,'prospect');assert.equal(result.business,null);assert.equal(result.business_deal_id,null);assert.equal(result.lead_source_id,null);assert.equal(result.lead_temperature,null);assert.deepEqual(result.funnel_positions,[]);
 const original=get('SELECT title,lead_source_id,lead_temperature,commercial_excluded FROM deals WHERE id=?',[ids[0]]);assert.equal(original.title,'Histórico do prospect selecionado');assert.equal(original.lead_source_id,source.id);assert.equal(original.lead_temperature,'hot');assert.equal(original.commercial_excluded,1);
 assert.equal(get('SELECT title FROM deals WHERE id=?',[ids[1]]).title,f.deals[1].title);assert.equal(get('SELECT COUNT(*) n FROM approved_deals WHERE contact_id=?',[f.contactId]).n,0);assert.deepEqual(all('SELECT id FROM deals WHERE contact_id=? ORDER BY id',[f.contactId]).map(deal=>deal.id),ids);
 const current=await api('GET',`/api/conversations/${f.conversationId}/business-context`);assert.deepEqual(current.deals,[]);assert.equal(current.selected_deal_id,null);assert.ok(get('SELECT id FROM contacts WHERE id=?',[f.contactId]));assert.ok(get('SELECT id FROM conversations WHERE id=?',[f.conversationId]));
});
test('business name is distinct from the person and is shared by the exact selected business across inbox and pipeline',async()=>{
 const f=await fixture(2),name='Renovação · Plano Anual';
 const result=await api('PATCH',f.path,body(f,{deal_title:`  ${name}  `}));
 assert.equal(result.business.title,name);assert.equal(get('SELECT name FROM contacts WHERE id=?',[f.contactId]).name,`Pessoa ${sequence}`);
 assert.notEqual(get('SELECT title FROM deals WHERE id=?',[f.deals[1].id]).title,name);
 const detail=await api('GET',`/api/deals/${f.deals[0].id}`),context=await api('GET',`/api/conversations/${f.conversationId}/business-context`);
 assert.equal(detail.title,name);assert.equal(context.deals.find(d=>d.id===detail.id).title,name);
 const updated=await api('PATCH',f.path,{deal_id:detail.id,expected_deal_uuid:detail.workflow_uuid,deal_title:'A'.repeat(180)});assert.equal(updated.business.title.length,180);
 for(const title of ['', '   ', null, 12, true, [], {}, 'A'.repeat(181)]){const before=snapshot(f);await assert.rejects(()=>api('PATCH',f.path,body(f,{deal_title:title,commercial_type:'staff'})),e=>e.statusCode===400);assert.deepEqual(snapshot(f),before);}
 const empty=await fixture(0),saved=await api('PATCH',empty.path,{deal_title:'Nome para este contato',commercial_type:'partner'});assert.equal(saved.preferred_deal_title,'Nome para este contato');assert.equal(saved.business,null);assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[empty.contactId]).n,0);
});
test('business owner names follow actual tenant assignment including historical members, never the logged-in user or another tenant',async()=>{
 const f=await fixture(),owner=Number(run("INSERT INTO users(name,email,password_hash,role,is_active) VALUES('Responsável real','actual-owner@fixture.test','fixture','agent',1)").lastInsertRowid);
 run("INSERT INTO user_company_memberships(user_id,company_id,role,is_active) VALUES(?,1,'agent',0)",[owner]);run('UPDATE deals SET owner_id=? WHERE id=?',[owner,f.deals[0].id]);
 let current=await api('GET',`/api/conversations/${f.conversationId}/business-context`);assert.equal(current.deals[0].owner_name,'Responsável real');
 let saved=await api('PATCH',f.path,body(f));assert.equal(saved.business.owner_name,'Responsável real');assert.equal(saved.business.owner_id,owner);
 run("UPDATE users SET name='Novo nome responsável' WHERE id=?",[owner]);saved=await api('PATCH',f.path,body(f));assert.equal(saved.business.owner_name,'Novo nome responsável');
 run('DELETE FROM user_company_memberships WHERE user_id=? AND company_id=1',[owner]);saved=await api('PATCH',f.path,body(f));assert.equal(saved.business.owner_name,null);
 run('UPDATE deals SET owner_id=NULL WHERE id=?',[f.deals[0].id]);saved=await api('PATCH',f.path,body(f));assert.equal(saved.business.owner_id,null);assert.equal(saved.business.owner_name,null);
});
test('an open metadata form cannot overwrite a later full-page edit',async()=>{
 const f=await fixture(),context=await api('GET',`/api/conversations/${f.conversationId}/business-context`),selected=context.deals[0];
 run("UPDATE deals SET title='Nome atualizado em outra tela',updated_at='2026-11-22T21:00:00.123Z' WHERE id=?",[selected.id]);
 const before=snapshot(f);await assert.rejects(()=>api('PATCH',f.path,body(f,{deal_title:'Nome antigo do formulário',expected_deal_updated_at:selected.updated_at})),e=>e.statusCode===409);assert.deepEqual(snapshot(f),before);
 const fresh=await api('GET',`/api/conversations/${f.conversationId}/business-context`);const saved=await api('PATCH',f.path,body(f,{deal_title:'Nome atual confirmado',expected_deal_updated_at:fresh.deals[0].updated_at}));assert.equal(saved.business.title,'Nome atual confirmado');
});
test('customer conversion preserves selected historical fields and repeated edits create no customer card or portfolio',async()=>{
 const f=await fixture(2);run('UPDATE deals SET value_cents=34500 WHERE id=?',[f.deals[0].id]);
 const result=await api('PATCH',f.path,body(f,{commercial_type:'customer',deal_title:'Carteira personalizada'}));
 assert.equal(result.commercial_type,'customer');assert.equal(result.lifecycle,'customer');assert.equal(result.business_deal_id,null);assert.equal(result.business,null);assert.equal(result.lead_source_id,null);assert.equal(result.lead_temperature,null);
 const historical=get('SELECT * FROM deals WHERE id=?',[f.deals[0].id]);assert.equal(historical.title,'Carteira personalizada');assert.equal(historical.value_cents,34500);assert.equal(historical.lead_source_id,source.id);assert.equal(historical.lead_temperature,'hot');assert.equal(historical.commercial_excluded,1);assert.equal(historical.source_deal_id,null);assert.equal(get('SELECT title FROM deals WHERE id=?',[f.deals[1].id]).title,f.deals[1].title);
 const count=get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[f.contactId]).n;
 const repeat=await api('PATCH',f.path,{deal_title:'Nome escolhido para uma oportunidade futura',commercial_type:'customer',expected_contact_type:'customer'});
 assert.equal(repeat.business,null);assert.equal(repeat.preferred_deal_title,'Nome escolhido para uma oportunidade futura');assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[f.contactId]).n,count);assert.equal(get('SELECT title FROM deals WHERE id=?',[historical.id]).title,'Carteira personalizada');
 const before=snapshot(f);await assert.rejects(()=>api('PATCH',f.path,{deal_id:historical.id,expected_deal_uuid:historical.workflow_uuid,lead_temperature:'cold',commercial_type:'customer',expected_contact_type:'customer'}),error=>error.statusCode===409);assert.deepEqual(snapshot(f),before);
 assert.equal(get('SELECT COUNT(*) AS n FROM approved_deals WHERE contact_id=?',[f.contactId]).n,0);assert.equal(get('SELECT COUNT(*) AS n FROM contact_customer_portfolio WHERE contact_id=?',[f.contactId]).n,0);
});
test('invalid fields, types and identities roll back classification, metadata, selection and audit together',async()=>{
 const f=await fixture(2),other=await fixture(),foreignCompany=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Other three fields','other-three-fields')").lastInsertRowid);ensureCompanyPipelines(foreignCompany);
 const foreignSource=sourceByCode(foreignCompany,'site'),foreignContact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Foreign','manual:foreign-three','lead')",[foreignCompany]).lastInsertRowid),foreignStage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE s.company_id=? AND p.company_id=? AND p.kind='sales' AND s.is_closed=0 LIMIT 1",[foreignCompany,foreignCompany]).id;
 const foreignId=Number(run("INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,'Foreign')",[foreignContact,foreignStage]).lastInsertRowid),foreignDeal=get('SELECT workflow_uuid FROM deals WHERE id=?',[foreignId]);
 for(const [extra,status] of [[{commercial_type:'invalid'},400],[{deal_id:true},400],[{lead_source_id:[source.id]},400],[{lead_temperature:'invalid'},400],[{expected_deal_uuid:'stale'},409],[{lead_source_id:foreignSource.id},400],[{deal_id:other.deals[0].id,expected_deal_uuid:other.deals[0].workflow_uuid},400],[{deal_id:foreignId,expected_deal_uuid:foreignDeal.workflow_uuid},404]]){
  const before=snapshot(f);await assert.rejects(()=>api('PATCH',f.path,body(f,extra)),error=>error.statusCode===status);assert.deepEqual(snapshot(f),before);
 }
});
test('conversation-only types clear all current business fields and remain editable without creating a sales business',async()=>{
 const f=await fixture(),staff=await api('PATCH',f.path,body(f,{commercial_type:'staff'}));
 assert.equal(staff.commercial_type,'staff');assert.equal(staff.business,null);assert.equal(staff.stage_id,null);assert.deepEqual(staff.funnel_positions,[]);
 const current=await api('GET',`/api/conversations/${f.conversationId}/business-context`);assert.equal(current.contact.commercial_type,'staff');assert.equal(current.selected_deal_id,null);assert.deepEqual(current.deals,[]);
 const restored=await api('PATCH',f.path,{commercial_type:'lead',expected_contact_type:'staff'});assert.equal(restored.business_deal_id,f.deals[0].id);assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[f.contactId]).n,1);
 const empty=await fixture(0);await api('PATCH',empty.path,{commercial_type:'partner'});await api('PATCH',empty.path,{commercial_type:'prospect'});assert.equal(get('SELECT COUNT(*) AS n FROM deals WHERE contact_id=?',[empty.contactId]).n,0);
});
test('automatic selection is authoritative and does not require conversation-edit permission for unchanged business',async()=>{
 const f=await fixture(),ambiguous=await fixture(2),key='company-role-permissions:1',prior=get('SELECT value FROM settings WHERE key=?',[key]);
 run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[key,JSON.stringify({roles:{agent:{'deals.edit':true,'conversations.edit':false}}})]);
 const agent={user:{id:2,companyId:1,role:'agent'}};
 try{
  const current=await api('GET',`/api/conversations/${f.conversationId}/business-context`);assert.equal(current.selected_deal_id,f.deals[0].id);
  const result=await api('PATCH',f.path,body(f),agent);assert.equal(result.commercial_type,'lead');assert.equal(get('SELECT COUNT(*) AS n FROM workflow_conversation_deals WHERE conversation_id=?',[f.conversationId]).n,0);
  const before=snapshot(ambiguous);await assert.rejects(()=>api('PATCH',ambiguous.path,body(ambiguous),agent),error=>error.statusCode===403);assert.deepEqual(snapshot(ambiguous),before);
 }finally{if(prior)run('UPDATE settings SET value=? WHERE key=?',[prior.value,key]);else run('DELETE FROM settings WHERE key=?',[key]);}
});
test('stale classification and excluded bound businesses cannot overwrite current contact data',async()=>{
 const f=await fixture();bindWorkflowDeal(1,f.conversationId,f.deals[0].id,1);classifyContact(1,1,f.contactId,'prospect');
 let before=snapshot(f);await assert.rejects(()=>api('PATCH',f.path,body(f,{expected_contact_type:'lead'})),error=>error.statusCode===409);assert.deepEqual(snapshot(f),before);
 classifyContact(1,1,f.contactId,'staff');run('UPDATE workflow_conversation_deals SET is_primary=1 WHERE conversation_id=?',[f.conversationId]);
 before=snapshot(f);await assert.rejects(()=>api('PATCH',f.path,body(f,{commercial_type:'lead'})),error=>error.statusCode===409);assert.deepEqual(snapshot(f),before);
});
test('type-only customer conversion excludes every card without selecting a source and foreign edits remain rejected',async()=>{
 const f=await fixture(2),originals=all('SELECT id,title,value_cents,lead_source_id,lead_temperature FROM deals WHERE contact_id=? ORDER BY id',[f.contactId]),result=await api('PATCH',f.path,{commercial_type:'customer'});
 assert.equal(result.commercial_type,'customer');assert.equal(result.business,null);assert.deepEqual(all('SELECT id,title,value_cents,lead_source_id,lead_temperature FROM deals WHERE contact_id=? ORDER BY id',[f.contactId]),originals);assert.equal(get('SELECT COUNT(*) n FROM approved_deals WHERE contact_id=?',[f.contactId]).n,0);assert.equal(get('SELECT COUNT(*) n FROM contact_customer_portfolio WHERE contact_id=?',[f.contactId]).n,0);
 const before=snapshot(f);
 const foreign=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Other type only','other-type-only')").lastInsertRowid);ensureCompanyPipelines(foreign);
 await assert.rejects(()=>api('PATCH',f.path,{commercial_type:'staff'},{user:{...context.user,companyId:foreign}}),error=>error.statusCode===404);assert.deepEqual(snapshot(f),before);
});
