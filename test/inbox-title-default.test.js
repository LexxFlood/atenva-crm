import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'inbox-title-default-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,get,all,run,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');
const {classifyContact}=await import('../src/contact-classification.js');
const {defaultDealTitle,preferredDealTitle}=await import('../src/deal-title.js');
const context={user:{id:1,companyId:1,role:'admin',isMaster:true}},api=(method,path,body={},ctx=context)=>routeApi({method,headers:{}},null,new URL('http://fixture'+path),body,ctx);
const stage=get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=1 AND p.kind='sales' AND s.is_closed=0 ORDER BY s.id LIMIT 1").id;
let sequence=0;
const fields={tracking_context:{gclid:'keep-click'},commercial:{need:{value:'keep-evidence'}},objective:'Keep objective'};
async function fixture(type='other',withHistory=false){
 const id=++sequence,contactId=Number(run("INSERT INTO contacts(company_id,name,whatsapp_profile_name,phone,custom_fields,commercial_type) VALUES(1,'Nome antigo',?,?,?,'lead')",[`Maria Luiza ${id} 🌹`,`manual:title-default-${id}`,JSON.stringify(fields)]).lastInsertRowid),conversationId=Number(run("INSERT INTO conversations(contact_id,mode,status) VALUES(?,'human','open')",[contactId]).lastInsertRowid);
 if(withHistory)await api('POST','/api/deals',{title:'Proposta histórica independente',contact_id:contactId,stage_id:stage,value_cents:12500});
 classifyContact(1,1,contactId,type);return {contactId,conversationId,path:`/api/conversations/${conversationId}/business-fields`,contextPath:`/api/conversations/${conversationId}/business-context`};
}
const snapshot=f=>({deals:all('SELECT * FROM deals WHERE contact_id=? ORDER BY id',[f.contactId]),bindings:all('SELECT * FROM workflow_conversation_deals WHERE conversation_id=?',[f.conversationId]),events:all('SELECT * FROM revenue_journey_events WHERE contact_id=?',[f.contactId]),tasks:all('SELECT * FROM tasks WHERE contact_id=?',[f.contactId]),activities:all('SELECT * FROM activities WHERE contact_id=?',[f.contactId])});
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('the default title uses a saved preference or the real WhatsApp name without exposing synthetic identities',()=>{
 assert.equal(defaultDealTitle({name:'Nome antigo',whatsapp_profile_name:'Maria 🌹'}),'Maria 🌹');
 assert.equal(defaultDealTitle({name:'Nome antigo',whatsapp_profile_name:'Maria',custom_fields:'{"preferred_deal_title":" Projeto Maria "}'}),'Projeto Maria');
 for(const custom_fields of ['invalid','[]','null','{"preferred_deal_title":true}',JSON.stringify({preferred_deal_title:'A'.repeat(181)})])assert.equal(defaultDealTitle({name:'Pessoa',custom_fields}),'Pessoa');
 assert.equal(defaultDealTitle({name:'~',phone:'+5511999990000'}),'+5511999990000');assert.equal(defaultDealTitle({phone:'manual:internal-id'}),'Contato sem nome');assert.equal(preferredDealTitle({custom_fields:{preferred_deal_title:'A'.repeat(180)}}).length,180);
});
test('conversation-only contacts can save a title without changing WhatsApp identity, history, metrics or business eligibility',async()=>{
 for(const type of ['other','staff','partner']){
  const f=await fixture(type,true),current=await api('GET',f.contextPath),before=snapshot(f);assert.equal(current.contact.whatsapp_profile_name,`Maria Luiza ${sequence} 🌹`);assert.equal(current.contact.preferred_deal_title,null);assert.deepEqual(current.deals,[]);assert.equal(current.selected_deal_id,null);
  const saved=await api('PATCH',f.path,{deal_title:'  Projeto personalizado 🌹  ',commercial_type:type,expected_contact_type:type,expected_contact_updated_at:current.contact.updated_at});
  assert.equal(saved.preferred_deal_title,'Projeto personalizado 🌹');assert.equal(saved.business,null);assert.equal(saved.stage_id,null);assert.deepEqual(saved.funnel_positions,[]);assert.deepEqual(snapshot(f),before);
  const person=get('SELECT * FROM contacts WHERE id=?',[f.contactId]);assert.equal(person.name,'Nome antigo');assert.equal(person.whatsapp_profile_name,current.contact.whatsapp_profile_name);assert.deepEqual(JSON.parse(person.custom_fields),{...fields,preferred_deal_title:'Projeto personalizado 🌹'});assert.equal(get('SELECT COUNT(*) AS n FROM approved_deals WHERE contact_id=?',[f.contactId]).n,0);
  const reopened=await api('GET',f.contextPath);assert.equal(reopened.contact.preferred_deal_title,'Projeto personalizado 🌹');assert.notEqual(reopened.contact.updated_at,current.contact.updated_at);
 }
});
test('invalid or stale no-business title writes are atomic and cannot choose an eligible business implicitly',async()=>{
 const f=await fixture(),opened=await api('GET',f.contextPath),before=get('SELECT * FROM contacts WHERE id=?',[f.contactId]);
 for(const deal_title of ['', ' ', null, true, 12, [], {}, 'A'.repeat(181)]){await assert.rejects(()=>api('PATCH',f.path,{deal_title,commercial_type:'staff'}),e=>e.statusCode===400);assert.deepEqual(get('SELECT * FROM contacts WHERE id=?',[f.contactId]),before);}
 await assert.rejects(()=>api('PATCH',f.path,{deal_title:'Não salva',lead_source_id:null,commercial_type:'staff'}),e=>e.statusCode===400);assert.deepEqual(get('SELECT * FROM contacts WHERE id=?',[f.contactId]),before);
 await api('PATCH',f.path,{deal_title:'Primeiro nome',commercial_type:'other',expected_contact_updated_at:opened.contact.updated_at});
 const current=get('SELECT * FROM contacts WHERE id=?',[f.contactId]);await assert.rejects(()=>api('PATCH',f.path,{deal_title:'Nome antigo',commercial_type:'staff',expected_contact_updated_at:opened.contact.updated_at}),e=>e.statusCode===409);assert.deepEqual(get('SELECT * FROM contacts WHERE id=?',[f.contactId]),current);
 const commercial=await fixture('lead',true),prior=snapshot(commercial);await assert.rejects(()=>api('PATCH',commercial.path,{deal_title:'Sem seleção',commercial_type:'lead'}),e=>e.statusCode===409);assert.deepEqual(snapshot(commercial),prior);
});
test('no-business name editing still enforces current role permissions and company ownership',async()=>{
 const f=await fixture(),before=get('SELECT * FROM contacts WHERE id=?',[f.contactId]),company=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Title other tenant','title-other-tenant')").lastInsertRowid);ensureCompanyPipelines(company);
 await assert.rejects(()=>api('PATCH',f.path,{deal_title:'Outro cliente',commercial_type:'other'},{user:{...context.user,companyId:company}}),e=>e.statusCode===404);
 run("INSERT INTO settings(key,value) VALUES('company-role-permissions:1',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",[JSON.stringify({roles:{agent:{'deals.edit':false}}})]);await assert.rejects(()=>api('PATCH',f.path,{deal_title:'Sem permissão',commercial_type:'other'},{user:{id:2,companyId:1,role:'agent'}}),e=>e.statusCode===403);assert.deepEqual(get('SELECT * FROM contacts WHERE id=?',[f.contactId]),before);
});
