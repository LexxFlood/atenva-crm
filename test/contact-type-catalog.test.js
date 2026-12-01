import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {listContactTypes,editContactTypes,reorderContactTypes,validContactType} from '../src/contact-types.js';
import {contactType,contactAllowsPipeline,isProspect,setContactTypes,resetContactTypes,contactTypes,contactTypeLabel,contactTypeOptions} from '../public/assets/contact-type-policy.js';
import {contactTypeSql,commercialContactSql} from '../src/contact-lifecycle-policy.js';
import {historicalSalesSql,financialEventSql} from '../src/contact-reporting-policy.js';
import {applyContactClassificationSchema,reconcileContactLifecycleDatabase} from '../src/contact-classification-schema.js';

function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(`
 CREATE TABLE company_profiles(id INTEGER PRIMARY KEY);INSERT INTO company_profiles VALUES(1),(2);
 CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE contacts(id INTEGER PRIMARY KEY,company_id INTEGER,name TEXT,commercial_type TEXT,lifecycle TEXT DEFAULT 'lead',qualification TEXT DEFAULT 'lead',updated_at TEXT);
 CREATE TABLE pipelines(id INTEGER PRIMARY KEY,company_id INTEGER,kind TEXT);INSERT INTO pipelines VALUES(1,1,'sales'),(2,2,'sales'),(3,1,'customers');
 CREATE TABLE pipeline_stages(id INTEGER PRIMARY KEY,pipeline_id INTEGER,company_id INTEGER);INSERT INTO pipeline_stages VALUES(1,1,1),(2,2,2),(3,3,1);
 CREATE TABLE deals(id INTEGER PRIMARY KEY,contact_id INTEGER,stage_id INTEGER,status TEXT DEFAULT 'open',admission_status TEXT DEFAULT 'approved',commercial_excluded INTEGER DEFAULT 0,commercial_excluded_at TEXT,commercial_excluded_reason TEXT,historical_commercial_won INTEGER DEFAULT 0,workflow_version INTEGER DEFAULT 1,value_cents INTEGER DEFAULT 12345);
 CREATE TABLE activities(id INTEGER PRIMARY KEY,contact_id INTEGER,actor_type TEXT,actor_id INTEGER,action TEXT,description TEXT,metadata TEXT);
 CREATE TABLE workflow_stage_history(id INTEGER PRIMARY KEY,deal_id INTEGER,description TEXT);
 CREATE TABLE workflow_conversation_deals(company_id INTEGER,deal_id INTEGER,is_primary INTEGER);
 CREATE TABLE relationship_cadence_enrollments(company_id INTEGER,contact_id INTEGER,status TEXT,stop_reason TEXT,updated_at TEXT);
 CREATE TABLE workflow_suggestions(company_id INTEGER,deal_id INTEGER,status TEXT,reviewed_at TEXT);
 CREATE TABLE scheduled_messages(status TEXT,claimed_at TEXT,payload TEXT);
 CREATE TABLE revenue_journey_events(id INTEGER PRIMARY KEY,company_id INTEGER,contact_id INTEGER,deal_id INTEGER,stage_id INTEGER,financial_eligible INTEGER);
 INSERT INTO settings(key,value) VALUES('contact-classification-lifecycle:v1','1');`);
 const insert=(id,type='lead',company=1,stage=1)=>{db.prepare('INSERT INTO contacts(id,company_id,name,commercial_type) VALUES(?,?,?,?)').run(id,company,'Contact '+id,type);db.prepare('INSERT INTO deals(id,contact_id,stage_id) VALUES(?,?,?)').run(id,id,stage);};
 return {db,insert};
}
test('organization catalogs keep stable protected identities, isolated defaults, and registered custom values',()=>{
 const {db}=fixture();try{
  assert.equal(listContactTypes(db,1).length,6);assert.equal(listContactTypes(db,2).length,6);
  const created=editContactTypes(db,1,'POST',null,{label:'  Fornecedor   especial  '}),custom=created.find(item=>item.label==='Fornecedor especial');assert.match(custom.key,/^custom_[a-f0-9]+$/);assert.equal(validContactType(db,1,custom.key),true);assert.equal(validContactType(db,2,custom.key),false);
  editContactTypes(db,1,'PATCH',custom.key,{label:'Parceiro externo'});assert.equal(listContactTypes(db,1).find(item=>item.key===custom.key).label,'Parceiro externo');
  const stored=JSON.parse(db.prepare("SELECT value FROM settings WHERE key='contact-types:1'").get().value);stored.find(item=>item.key==='lead').label='Nome permanente anterior';db.prepare("UPDATE settings SET value=? WHERE key='contact-types:1'").run(JSON.stringify(stored));assert.equal(listContactTypes(db,1).find(item=>item.key==='lead').label,'Nome permanente anterior');for(const key of ['lead','customer'])assert.throws(()=>editContactTypes(db,1,'PATCH',key,{label:'Renomear protegido'}),error=>error.statusCode===409);
  for(const key of ['lead','customer','client'])assert.throws(()=>editContactTypes(db,1,'DELETE',key,{replacement_key:'other'}),error=>error.statusCode===409);
  assert.throws(()=>editContactTypes(db,1,'POST',null,{label:'PARCEIRO EXTERNO'}),error=>error.statusCode===409);
  assert.throws(()=>editContactTypes(db,2,'PATCH',custom.key,{label:'Foreign'}),error=>error.statusCode===404);
  db.exec('INSERT INTO company_profiles VALUES(3)');assert.deepEqual(listContactTypes(db,3),listContactTypes(db,2));
 }finally{db.close();}
});
test('retiring a used type preserves classifications, records and commercial exclusion and never resurrects its option',()=>{
 const {db,insert}=fixture();try{
  insert(1,'prospect');insert(2,'prospect',2,2);insert(3,'lead');db.exec("INSERT INTO workflow_stage_history VALUES(1,1,'Original visit');UPDATE deals SET status='won',historical_commercial_won=1 WHERE id=1");applyContactClassificationSchema(db);
  const snapshot=()=>({contacts:db.prepare('SELECT * FROM contacts ORDER BY id').all(),deals:db.prepare('SELECT * FROM deals ORDER BY id').all(),history:db.prepare('SELECT * FROM workflow_stage_history').all(),activities:db.prepare('SELECT * FROM activities').all()});
  const before=snapshot();let reconciled=0;
  const result=editContactTypes(db,1,'DELETE','prospect',{replacement_key:'lead'},{reconcileContact(){reconciled++;}}),retired=result.find(item=>item.key==='prospect');assert.equal(retired.retired,true);assert.equal(retired.is_active,false);assert.equal(retired.label,'Prospect');assert.equal(retired.usage_count,1);assert.equal(reconciled,0);assert.deepEqual(snapshot(),before);
  const changes=db.prepare('SELECT total_changes() n').get().n;for(let pass=0;pass<3;pass++){assert.equal(listContactTypes(db,1).some(item=>item.key==='prospect'),false);assert.equal(listContactTypes(db,1,{includeRetired:true}).find(item=>item.key==='prospect').retired,true);}assert.equal(db.prepare('SELECT total_changes() n').get().n,changes);
  assert.equal(validContactType(db,1,'prospect'),false);assert.equal(validContactType(db,1,'prospect',{currentType:'prospect'}),true);assert.equal(validContactType(db,1,'prospect',{currentType:'lead'}),false);assert.equal(db.prepare('SELECT COUNT(*) n FROM approved_deals WHERE id=1').get().n,0);assert.equal(listContactTypes(db,2).some(item=>item.key==='prospect'),true);
  setContactTypes(result);assert.equal(contactTypeLabel({commercial_type:'prospect'}),'Prospect');assert.ok(!contactTypes.some(([key])=>key==='prospect'));assert.ok(contactTypeOptions({commercial_type:'prospect'}).some(([key,label])=>key==='prospect'&&label==='Prospect'));assert.ok(!contactTypeOptions({commercial_type:'lead'}).some(([key])=>key==='prospect'));
 }finally{resetContactTypes();db.close();}
});
test('catalog failures roll back atomically and never change contacts or attempt classification',()=>{
 const {db,insert}=fixture();try{insert(1,'partner');editContactTypes(db,1,'POST',null,{label:'Extra'});const before=listContactTypes(db,1,{includeRetired:true}),saved=db.prepare("SELECT value FROM settings WHERE key='contact-types:1'").get().value;db.exec("CREATE TRIGGER fail_catalog BEFORE UPDATE ON settings WHEN NEW.key='contact-types:1' BEGIN SELECT RAISE(ABORT,'fixture catalog failure');END");
  assert.throws(()=>editContactTypes(db,1,'DELETE','partner'),/fixture catalog failure/);assert.throws(()=>reorderContactTypes(db,1,before.filter(item=>item.is_active).map(item=>item.key).reverse()),/fixture catalog failure/);assert.deepEqual(listContactTypes(db,1,{includeRetired:true}),before);assert.equal(db.prepare("SELECT value FROM settings WHERE key='contact-types:1'").get().value,saved);assert.equal(db.prepare('SELECT commercial_type FROM contacts').get().commercial_type,'partner');assert.equal(db.prepare('SELECT COUNT(*) n FROM activities').get().n,0);
 }finally{db.close();}
});
test('every active type including permanent entries reorders per organization and stale, foreign, duplicate or retired keys reject atomically',()=>{
 const {db,insert}=fixture();try{insert(1,'legacy_imported');const before=listContactTypes(db,1),foreign=listContactTypes(db,2),keys=before.map(item=>item.key).reverse();const result=reorderContactTypes(db,1,keys);assert.deepEqual(result.filter(item=>item.is_active).map(item=>item.key),keys);assert.deepEqual(listContactTypes(db,2),foreign);assert.equal(result.find(item=>item.key==='lead').protected,true);
  const saved=db.prepare("SELECT value FROM settings WHERE key='contact-types:1'").get().value;for(const invalid of [keys.slice(1),[...keys.slice(1),'foreign_key']])assert.throws(()=>reorderContactTypes(db,1,invalid),error=>error.statusCode===409);assert.throws(()=>reorderContactTypes(db,1,[...keys,keys[0]]),error=>error.statusCode===400);assert.equal(db.prepare("SELECT value FROM settings WHERE key='contact-types:1'").get().value,saved);
  editContactTypes(db,1,'DELETE','legacy_imported');assert.throws(()=>reorderContactTypes(db,1,keys),error=>error.statusCode===409);assert.equal(listContactTypes(db,1).some(item=>item.key==='legacy_imported'),false);assert.equal(listContactTypes(db,1,{includeRetired:true}).find(item=>item.key==='legacy_imported').label,'legacy_imported');
 }finally{db.close();}
});
test('current selected Lead is the sole funnel and financial-report classification, with reversible preservation',()=>{
 const {db,insert}=fixture();try{
  for(const [index,type] of ['lead','prospect','customer','staff','partner','other','custom_imported'].entries())insert(index+1,type);
  db.exec("UPDATE deals SET status='won',historical_commercial_won=1;INSERT INTO revenue_journey_events SELECT id,1,contact_id,id,stage_id,1 FROM deals;INSERT INTO workflow_stage_history VALUES(1,1,'won')");
  assert.equal(applyContactClassificationSchema(db),true);assert.equal(applyContactClassificationSchema(db),false);
  assert.deepEqual(db.prepare('SELECT id FROM approved_deals ORDER BY id').all().map(row=>row.id),[1]);
  const sales=()=>db.prepare(`SELECT d.id FROM deals d JOIN contacts ct ON ct.id=d.contact_id WHERE ${historicalSalesSql()} ORDER BY d.id`).all().map(row=>row.id),events=()=>db.prepare(`SELECT e.id FROM revenue_journey_events e WHERE ${financialEventSql()} ORDER BY e.id`).all().map(row=>row.id);
  assert.deepEqual(sales(),[1]);assert.deepEqual(events(),[1]);
  db.exec("UPDATE contacts SET commercial_type='customer' WHERE id=1");reconcileContactLifecycleDatabase(db,1,1);assert.deepEqual(sales(),[]);assert.deepEqual(events(),[]);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM deals').get().n,7);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM workflow_stage_history').get().n,1);
  db.exec("UPDATE contacts SET commercial_type='lead' WHERE id=1");reconcileContactLifecycleDatabase(db,1,1);assert.deepEqual(sales(),[1]);assert.deepEqual(events(),[1]);
  assert.equal(listContactTypes(db,1).find(item=>item.key==='custom_imported').usage_count,1);
 }finally{db.close();}
});
test('JS and SQL preserve custom and legacy classifications; browser catalog renames never alter policy',()=>{
 const {db}=fixture();try{
  for(const [index,contact] of [{commercial_type:'lead',qualification:'customer'},{commercial_type:'prospect'},{commercial_type:'employee'},{commercial_type:'client'},{commercial_type:'custom_imported'},{commercial_type:null,lifecycle:'customer'},{commercial_type:'',qualification:'lead'}].entries()){
   db.prepare('INSERT INTO contacts(id,company_id,commercial_type,lifecycle,qualification) VALUES(?,1,?,?,?)').run(index+1,contact.commercial_type,contact.lifecycle||'lead',contact.qualification||'lead');const row=db.prepare(`SELECT ${contactTypeSql()} AS type,${commercialContactSql()} AS eligible FROM contacts ct WHERE id=?`).get(index+1);assert.equal(row.type,contactType(contact));assert.equal(Boolean(row.eligible),contactType(contact)==='lead');assert.equal(isProspect(contact),contactType(contact)==='lead');assert.equal(contactAllowsPipeline(contact,'sales'),contactType(contact)==='lead');assert.equal(contactAllowsPipeline(contact,'customers'),contactType(contact)==='lead');
  }
  const identity=contactTypes;setContactTypes([{key:'lead',label:'Oportunidade'},{key:'customer',label:'Comprador'},{key:'custom_x',label:'Novo tipo'}]);assert.equal(contactTypes,identity);assert.equal(contactTypes[0][1],'Oportunidade');assert.equal(contactType({commercial_type:'custom_x'}),'custom_x');assert.equal(isProspect({commercial_type:'custom_x'}),false);
 }finally{resetContactTypes();db.close();}
});
