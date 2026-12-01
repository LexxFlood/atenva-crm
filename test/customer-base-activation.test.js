import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const directory=mkdtempSync(join(tmpdir(),'atenva-customer-base-'));
process.env.DATABASE_PATH=join(directory,'fixture.db');process.env.NODE_ENV='test';process.env.WHATSAPP_SIMULATE='true';
for(const key of Object.keys(process.env))if(/^(ORACLE_|SUPABASE_|SNAPSHOT_)/.test(key)||key==='ATENVA_SNAPSHOT_PROVIDER')delete process.env[key];
const {db,run,get,all,ensureCompanyPipelines}=await import('../src/db.js');
const {classifyContact}=await import('../src/contact-classification.js');
const {relationshipOverview,saveCadence,listCadences,enrollContacts,processCadences}=await import('../src/relationships.js');
after(()=>{db.close();rmSync(directory,{recursive:true,force:true});});
const actor=Number(run("INSERT INTO users(name,email,role) VALUES('Customer base fixture','customer-base@example.invalid','admin')").lastInsertRowid);
let serial=0;
function tenant(){const id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Customer base',?,'active')",[`customer-base-${++serial}`]).lastInsertRowid);ensureCompanyPipelines(id);for(const kind of ['sales','customers']){let pipeline=get('SELECT id FROM pipelines WHERE company_id=? AND kind=?',[id,kind]);if(!pipeline)pipeline={id:Number(run('INSERT INTO pipelines(company_id,name,kind) VALUES(?,?,?)',[id,kind==='customers'?'Clientes':'Vendas',kind]).lastInsertRowid)};if(!get('SELECT 1 FROM pipeline_stages WHERE pipeline_id=?',[pipeline.id]))run("INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,?,?,?,1,'#246044')",[id,pipeline.id,`base:${id}:${kind}`,'Entrada',get('SELECT COALESCE(MAX(position),0)+1 n FROM pipeline_stages').n]);}return id;}
function person(company,type='customer',extra={}){return Number(run('INSERT INTO contacts(company_id,name,phone,commercial_type,lifecycle,qualification,updated_at,custom_fields) VALUES(?,?,?,?,?,?,?,?)',[company,extra.name||`Pessoa ${++serial}`,`manual:base:${serial}`,type,extra.lifecycle||'lead',extra.qualification||'lead',extra.updated_at||new Date().toISOString(),JSON.stringify(extra.custom_fields||{})]).lastInsertRowid);}
function deal(company,contact,kind='customers',status='open',value=0){const stage=get('SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind=? ORDER BY s.local_position LIMIT 1',[company,kind]);return Number(run("INSERT INTO deals(contact_id,stage_id,owner_id,title,status,value_cents,commercial_excluded) VALUES(?,?,?,'Customer fixture business',?,?,CASE WHEN (SELECT commercial_type FROM contacts WHERE id=?)='lead' THEN 0 ELSE 1 END)",[contact,stage.id,actor,status,value,contact]).lastInsertRowid);}
function historicalSale(company,contact,value){const original=get('SELECT commercial_type FROM contacts WHERE id=?',[contact]).commercial_type;run("UPDATE contacts SET commercial_type='lead' WHERE id=?",[contact]);try{return deal(company,contact,'sales','won',value);}finally{run('UPDATE contacts SET commercial_type=? WHERE id=?',[original,contact]);}}
function cadence(company){return saveCadence(company,actor,{name:`Ativação ${++serial}`,status:'active',steps:[{action_type:'task',task_title:'Acompanhar {{nome}}'}]});}
const execute=company=>processCadences(company,Date.now()+90000,async callback=>callback());

test('activation totals, segments and pages contain only explicit customers, regardless of sales wins, tags or legacy lifecycle',()=>{
 const company=tenant(),foreign=tenant(),allowed=[person(company),person(company),person(company)],excluded=[];
 for(const type of ['lead','prospect','staff','partner','other',null])excluded.push(person(company,type,{lifecycle:'customer',qualification:'customer'}));
 for(const id of excluded){historicalSale(company,id,990000);run("INSERT INTO contact_tags(contact_id,tag) VALUES(?,'Cliente')",[id]);}
 historicalSale(company,allowed[0],12000);const service=deal(company,allowed[0],'customers','open',5000);deal(company,allowed[1],'customers','won',88000);deal(company,allowed[2],'customers','lost',1000);const other=person(foreign);deal(foreign,other,'customers','open');
 assert.equal(get('SELECT COUNT(*) n FROM approved_deals WHERE contact_id IN(?,?,?)',allowed).n,0);const before=get('SELECT COUNT(*) n FROM contact_attribution_events').n,full=relationshipOverview(company),page=relationshipOverview(company,{limit:2,offset:1});
 assert.equal(full.summary.total,3);assert.equal(full.summary.customers,3);assert.equal(full.summary.cliente_ativo,3);assert.equal(full.summary.ltv_cents,12000,'Only historical commercial sales contribute to customer lifetime revenue');assert.equal(page.total,3);assert.equal(page.contacts.length,2);assert.deepEqual(page.summary,full.summary);
 assert.deepEqual(new Set(full.contacts.map(item=>item.id)),new Set(allowed));assert.ok(full.contacts.every(item=>item.commercial_type==='customer'));assert.equal(full.contacts.find(item=>item.id===allowed[0]).deal_id,service);assert.ok(full.contacts.every(item=>item.destination.includes('Clientes')));assert.equal(get('SELECT COUNT(*) n FROM contact_attribution_events').n,before);
 const active=relationshipOverview(company,{limit:100,segment:'cliente_ativo'});assert.equal(active.total,3);assert.equal(relationshipOverview(foreign).summary.total,1);
});

test('enrollment validates explicit customer status and current company, using the current customer business',()=>{
 const company=tenant(),foreign=tenant(),customer=person(company),lead=person(company,'lead'),old=historicalSale(company,customer,30000),current=deal(company,customer),other=person(foreign),sequence=cadence(company);
 const result=enrollContacts(company,actor,sequence.id,[customer,lead,other,999999,customer]);assert.deepEqual(result,{enrolled:1,skipped:3});
 const enrollment=get('SELECT * FROM relationship_cadence_enrollments WHERE cadence_id=?',[sequence.id]);assert.equal(enrollment.contact_id,customer);assert.equal(enrollment.deal_id,current);assert.notEqual(enrollment.deal_id,old);assert.equal(listCadences(company).find(item=>item.id===sequence.id).active_count,1);assert.equal(listCadences(foreign).length,0);
});

test('reclassification removes the customer from activation lists and stops pending cadence work without altering history',async()=>{
 const company=tenant(),customer=person(company),current=deal(company,customer),sequence=cadence(company);enrollContacts(company,actor,sequence.id,[customer]);
 const enrollment=get('SELECT * FROM relationship_cadence_enrollments WHERE cadence_id=?',[sequence.id]),step=get('SELECT id FROM relationship_cadence_steps WHERE cadence_id=?',[sequence.id]);
 run("INSERT INTO relationship_cadence_runs(enrollment_id,step_id,status,metadata) VALUES(?,?,'created','{\"historical\":true}')",[enrollment.id,step.id]);const history=all('SELECT * FROM relationship_cadence_runs WHERE enrollment_id=?',[enrollment.id]),business=get('SELECT * FROM deals WHERE id=?',[current]);
 run("UPDATE contacts SET commercial_type='prospect' WHERE id=?",[customer]);assert.equal(relationshipOverview(company).summary.total,0);assert.equal(listCadences(company).find(item=>item.id===sequence.id).active_count,0);
 const result=await execute(company);assert.equal(result.processed,0);const stopped=get('SELECT * FROM relationship_cadence_enrollments WHERE id=?',[enrollment.id]);assert.equal(stopped.status,'stopped');assert.equal(stopped.stop_reason,'contact_not_customer');assert.equal(get('SELECT COUNT(*) n FROM tasks WHERE contact_id=?',[customer]).n,0);assert.deepEqual(all('SELECT * FROM relationship_cadence_runs WHERE enrollment_id=?',[enrollment.id]),history);assert.deepEqual(get('SELECT * FROM deals WHERE id=?',[current]),business);
});

test('the customer classification is checked again after the due batch before any task is created',async()=>{
 const company=tenant(),customer=person(company),sequence=cadence(company);enrollContacts(company,actor,sequence.id,[customer]);let phases=0;
 const result=await processCadences(company,Date.now()+90000,async callback=>{const value=callback();if(++phases===1)run("UPDATE contacts SET commercial_type='lead' WHERE id=?",[customer]);return value;});
 assert.equal(result.processed,0);assert.equal(get('SELECT COUNT(*) n FROM tasks WHERE contact_id=?',[customer]).n,0);assert.equal(get('SELECT status FROM relationship_cadence_enrollments WHERE cadence_id=?',[sequence.id]).status,'stopped');
});

test('classification reconciliation preserves customer activations and stops them immediately when the type changes',()=>{
 const company=tenant(),customer=person(company),sequence=cadence(company);deal(company,customer);enrollContacts(company,actor,sequence.id,[customer]);
 classifyContact(company,actor,customer,'customer');assert.equal(get('SELECT status FROM relationship_cadence_enrollments WHERE cadence_id=?',[sequence.id]).status,'active');
 classifyContact(company,actor,customer,'prospect');const enrollment=get('SELECT * FROM relationship_cadence_enrollments WHERE cadence_id=?',[sequence.id]);assert.equal(enrollment.status,'stopped');assert.equal(enrollment.stop_reason,'contact_classification');assert.equal(get('SELECT COUNT(*) n FROM relationship_cadence_runs WHERE enrollment_id=?',[enrollment.id]).n,0);
});

test('a customer reclassified after a claim cannot create the old pending task',async()=>{
 const company=tenant(),customer=person(company),sequence=cadence(company);enrollContacts(company,actor,sequence.id,[customer]);let phases=0;
 const result=await processCadences(company,Date.now()+90000,async callback=>{const value=callback();if(++phases===2)run("UPDATE contacts SET commercial_type='staff' WHERE id=?",[customer]);return value;});
 assert.equal(result.created,0);assert.equal(result.results[0].status,'skipped');assert.equal(get('SELECT COUNT(*) n FROM tasks WHERE contact_id=?',[customer]).n,0);assert.equal(get('SELECT status FROM relationship_cadence_enrollments WHERE cadence_id=?',[sequence.id]).status,'stopped');
});

test('ineligible enrollments do not activate a draft or mutate another organization',()=>{
 const company=tenant(),foreign=tenant(),lead=person(company,'lead'),customer=person(foreign),sequence=saveCadence(company,actor,{name:'Rascunho de clientes',steps:[{action_type:'task',task_title:'Acompanhar'}]});
 const before=get('SELECT * FROM relationship_cadences WHERE id=?',[sequence.id]);assert.deepEqual(enrollContacts(company,actor,sequence.id,[lead,customer]),{enrolled:0,skipped:2});assert.deepEqual(get('SELECT * FROM relationship_cadences WHERE id=?',[sequence.id]),before);assert.equal(get('SELECT COUNT(*) n FROM relationship_cadence_enrollments WHERE cadence_id=?',[sequence.id]).n,0);
});

test('customer task cadences still execute and the actor scoped to another company cannot stop them',async()=>{
 const company=tenant(),foreign=tenant(),customer=person(company),sequence=cadence(company);enrollContacts(company,actor,sequence.id,[customer]);await execute(foreign);
 assert.equal(get('SELECT status FROM relationship_cadence_enrollments WHERE cadence_id=?',[sequence.id]).status,'active');const result=await execute(company);assert.equal(result.created,1);assert.equal(get('SELECT status FROM relationship_cadence_enrollments WHERE cadence_id=?',[sequence.id]).status,'completed');assert.equal(get('SELECT COUNT(*) n FROM tasks WHERE company_id=? AND contact_id=?',[company,customer]).n,1);assert.deepEqual(all('PRAGMA foreign_key_check'),[]);
});

test('customer rows reflect the canonical edited identity and the organization own custom origin channel',()=>{
 const company=tenant(),foreign=tenant(),customer=person(company,'customer',{name:'Nome atualizado',custom_fields:{contact_name_manual:true}});
 for(const [scope,name] of [[company,'Canal da organização'],[foreign,'Canal de outra organização']])run('INSERT INTO company_lead_sources(company_id,code,name,name_key,position) VALUES(?,?,?,?,0)',[scope,'custom_campaign',name,name.toLowerCase()]);
 run("UPDATE contacts SET source='custom_campaign',whatsapp_profile_name='Perfil antigo' WHERE id=?",[customer]);const full=relationshipOverview(company),page=relationshipOverview(company,{limit:1});
 assert.equal(full.contacts[0].display_name,'Nome atualizado');assert.equal(full.contacts[0].source_label,'Canal da organização');assert.deepEqual(page.contacts,full.contacts);assert.ok(!JSON.stringify(full).includes('Canal de outra organização'));
});
