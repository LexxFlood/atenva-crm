import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync,readFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {runInNewContext} from 'node:vm';
const dir=mkdtempSync(join(tmpdir(),'automation-overview-'));process.env.DATABASE_PATH=join(dir,'db');const {db,run,get,all,transaction,ensureCompanyPipelines}=await import('../src/db.js');const {relationshipOverview,listCadences,saveCadence}=await import('../src/relationships.js');const {routeApi}=await import('../src/api.js');
const actor=Number(run("INSERT INTO users(name,email,role) VALUES ('Fixture','overview@test.local','admin')").lastInsertRowid),other=Number(run("INSERT INTO company_profiles(name,slug) VALUES ('Other','automation-other')").lastInsertRowid);
run("INSERT INTO user_company_memberships(company_id,user_id,role,is_active) VALUES(1,?,'admin',1)",[actor]);
transaction(()=>{for(const company of [1,other])for(let i=0;i<225;i++){const id=Number(run("INSERT INTO contacts(company_id,name,phone,source,commercial_type) VALUES (?,?,?,?,'customer')",[company,'Contato '+i,`${company}-${i}`,'manual']).lastInsertRowid);const conversation=Number(run('INSERT INTO conversations(contact_id,status) VALUES (?,?)',[id,'open']).lastInsertRowid);for(let m=0;m<5;m++)run("INSERT INTO messages(conversation_id,direction,sender_type,content) VALUES (?,'inbound','contact','Mensagem')",[conversation]);}});
test('automation overview is bounded and tenant scoped, with complete global totals and no read-time backfill writes',async()=>{const before=get('SELECT COUNT(*) AS n FROM contact_attribution_events').n;const response=await routeApi({method:'GET'},null,new URL('http://local/api/automations/overview?offset=100&segment=all'),{},{user:{id:actor,companyId:1,role:'admin'}});assert.equal(response.overview.contacts.length,100);assert.equal(response.overview.offset,100);assert.equal(response.overview.total,225);assert.equal(response.overview.summary.total,225);assert.ok(response.overview.contacts.every(c=>c.phone.startsWith('1-')));assert.equal(get('SELECT COUNT(*) AS n FROM contact_attribution_events').n,before);const next=relationshipOverview(1,{limit:100,offset:200});assert.equal(next.contacts.length,25);assert.equal(new Set([...response.overview.contacts,...next.contacts].map(c=>c.id)).size,125);assert.equal(relationshipOverview(other,{limit:100}).summary.total,225);});
test('batched cadences preserve steps, counters and company isolation',()=>{for(const company of [1,other])saveCadence(company,actor,{name:'Cadência '+company,steps:[{action_type:'task',task_title:'Tarefa um'},{action_type:'task',task_title:'Tarefa dois'}]});const items=listCadences(1);assert.equal(items.length,1);assert.equal(items[0].name,'Cadência 1');assert.equal(items[0].steps.length,2);assert.equal(items[0].active_count,0);assert.equal(items[0].completed_count,0);assert.equal(relationshipOverview(1,{limit:100,segment:'cliente_ativo'}).total,225);});
test('relationship queries retain commercial totals and history fallback for all original callers',()=>{const data=relationshipOverview(1);assert.equal(data.contacts.length,225);assert.equal(data.summary.total,225);assert.equal(data.summary.ltv_cents,0);assert.ok(data.contacts.every(c=>c.source_label==='Cadastro manual'&&c.destination==='Base de clientes'&&c.last_interaction_at));});
test.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
test('indexed interaction lookups match the complete message-history aggregate across conversations and empty histories',()=>{
 const ids=[];
 for(const [name,lastSeen] of [['Multiple conversations',null],['No messages','2025-01-01 10:00:00'],['No conversations',null]])ids.push(Number(run("INSERT INTO contacts(company_id,name,phone,last_seen_at,updated_at,commercial_type) VALUES(1,?,?,?,?,'customer')",[name,'indexed-'+name,lastSeen,'2024-01-01 10:00:00']).lastInsertRowid));
 const a=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[ids[0]]).lastInsertRowid),b=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[ids[0]]).lastInsertRowid);run('INSERT INTO conversations(contact_id) VALUES(?)',[ids[1]]);
 for(const [conversation,date,type] of [[a,'2025-06-01 10:00:00','text'],[a,'2025-06-01T09:00:00Z','reaction'],[b,'2025-05-01T10:00:00Z','text']])run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,created_at) VALUES(?,'inbound','contact',?,'Fixture',?)",[conversation,type,date]);
 const overview=relationshipOverview(1);for(const id of ids){const reference=get(`SELECT COALESCE((SELECT MAX(m.created_at) FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.contact_id=ct.id),ct.last_seen_at,ct.updated_at) AS last_interaction_at FROM contacts ct WHERE ct.id=?`,[id]);assert.equal(overview.contacts.find(row=>row.id===id).last_interaction_at,reference.last_interaction_at);}
});

test('paginated overview keeps contact, deal and first campaign details for the selected segment',()=>{
 ensureCompanyPipelines(1);const pipeline=get("SELECT id FROM pipelines WHERE company_id=1 AND kind='customers' LIMIT 1");
 const stage=Number(run("INSERT INTO pipeline_stages(name,position,color,company_id,pipeline_id) VALUES('Fixture stage',1,'#123456',1,?)",[pipeline.id]).lastInsertRowid);
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,email,source,commercial_type) VALUES(1,'Campaign contact','fixture-campaign','campaign@example.invalid','meta_ads','customer')").lastInsertRowid);
 const deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,status,value_cents,admission_status,commercial_excluded) VALUES(?,?,'Fixture deal','open',12345,'approved',1)",[contact,stage]).lastInsertRowid);
 for(const [campaign,date] of [[null,'2026-01-01'],['Later','2026-01-03'],['First','2026-01-02']]){
  run("INSERT INTO contact_attribution_events(company_id,contact_id,event_type,campaign,occurred_at) VALUES(1,?,'touch',?,?)",[contact,campaign,date]);
 }
 const full=relationshipOverview(1);
 const filtered=full.contacts.filter(row=>row.relationship_segment==='cliente_ativo');
 const offset=filtered.findIndex(row=>row.id===contact);
 assert.ok(offset>=0);
 const page=relationshipOverview(1,{limit:1,offset,segment:'cliente_ativo'});
 assert.deepEqual(page.contacts,[filtered[offset]]);
 assert.deepEqual(page.summary,full.summary);
 assert.equal(page.total,filtered.length);
 assert.equal(page.contacts[0].deal_id,deal);
 assert.equal(page.contacts[0].first_campaign,'First');
 assert.equal(page.contacts[0].email,'campaign@example.invalid');
 assert.equal(page.contacts[0].value_cents,12345);
});
