// Additive CRM records. A business keeps its original primary contact and all
// existing conversation/history foreign keys. Additional people are links.
export function applyDealPeopleSchema(database){
 database.exec('SAVEPOINT deal_people_schema');
 try{
  for(const [table,names] of [['contacts',['social','address','job_title']],['organizations',['legal_name','cnpj','address']],['deals',['organization_id']]]){
   const columns=new Set(database.prepare(`PRAGMA table_info(${table})`).all().map(column=>column.name));
   for(const name of names)if(!columns.has(name))database.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${table==='deals'?'INTEGER REFERENCES organizations(id) ON DELETE SET NULL':'TEXT'}`);
  }
  database.exec(`CREATE TABLE IF NOT EXISTS deal_people(
   company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
   deal_id INTEGER NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
   contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
   created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
   created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(deal_id,contact_id));
   CREATE INDEX IF NOT EXISTS idx_deal_people_contact ON deal_people(company_id,contact_id,deal_id);
   CREATE INDEX IF NOT EXISTS idx_deals_organization ON deals(organization_id);
   CREATE TRIGGER IF NOT EXISTS deal_people_scope_insert BEFORE INSERT ON deal_people
   WHEN NOT EXISTS(SELECT 1 FROM deals d JOIN contacts primary_person ON primary_person.id=d.contact_id JOIN contacts person ON person.id=NEW.contact_id AND person.company_id=primary_person.company_id WHERE d.id=NEW.deal_id AND primary_person.company_id=NEW.company_id)
   BEGIN SELECT RAISE(ABORT,'Pessoa e negócio precisam pertencer à mesma conta.'); END;
   CREATE TRIGGER IF NOT EXISTS deal_people_scope_update BEFORE UPDATE OF company_id,deal_id,contact_id ON deal_people
   WHEN NOT EXISTS(SELECT 1 FROM deals d JOIN contacts primary_person ON primary_person.id=d.contact_id JOIN contacts person ON person.id=NEW.contact_id AND person.company_id=primary_person.company_id WHERE d.id=NEW.deal_id AND primary_person.company_id=NEW.company_id)
   BEGIN SELECT RAISE(ABORT,'Pessoa e negócio precisam pertencer à mesma conta.'); END;`);
  if(!database.prepare("SELECT 1 FROM settings WHERE key='deal-people-schema:v1'").get()){
   database.exec(`UPDATE contacts SET social=json_extract(custom_fields,'$.social') WHERE social IS NULL AND json_valid(custom_fields) AND json_type(CASE WHEN json_valid(custom_fields) THEN custom_fields ELSE '{}' END,'$.social')='text';
    UPDATE deals SET organization_id=(SELECT o.id FROM contacts ct JOIN organizations o ON o.id=ct.organization_id AND o.company_id=ct.company_id WHERE ct.id=deals.contact_id) WHERE organization_id IS NULL;`);
   database.prepare("INSERT INTO settings(key,value) VALUES('deal-people-schema:v1','1')").run();
  }
  database.exec('RELEASE deal_people_schema');return true;
 }catch(error){database.exec('ROLLBACK TO deal_people_schema; RELEASE deal_people_schema');throw error;}
}
