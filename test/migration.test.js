import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,unlinkSync,existsSync} from 'node:fs';
import {join} from 'node:path';

test('migra snapshot antigo a cada recarga sem perder contatos ou repetir colunas',async()=>{
  const file=join(process.cwd(),'data','automation-migration.test.db');
  process.env.DATABASE_PATH=file;
  for(const suffix of ['', '-wal', '-shm'])if(existsSync(file+suffix))unlinkSync(file+suffix);
  const database=await import('../src/db.js');
  const originalFetch=globalThis.fetch;
  try{
    database.run("INSERT INTO contacts(company_id,phone,name) VALUES (1,'+5511999988877','Contato preservado')");
    database.db.exec(`DROP TABLE inbound_agent_jobs;DROP TABLE automation_health;
      ALTER TABLE company_agent_config DROP COLUMN enabled;
      ALTER TABLE company_qualification_config DROP COLUMN sql_required_fields;
      ALTER TABLE scheduled_messages DROP COLUMN claimed_at;
      ALTER TABLE scheduled_messages DROP COLUMN attempts;
      ALTER TABLE scheduled_messages DROP COLUMN last_error;
      ALTER TABLE relationship_cadence_enrollments DROP COLUMN claimed_at;
      PRAGMA wal_checkpoint(TRUNCATE);`);
    const snapshot=readFileSync(file);
    Object.assign(process.env,{SUPABASE_SNAPSHOT_URL:'https://snapshot.invalid/test',SUPABASE_ANON_KEY:'test-anon',SNAPSHOT_SYNC_KEY:'test-sync'});
    globalThis.fetch=async()=>new Response(snapshot,{status:200});
    for(let attempt=0;attempt<2;attempt++){
      await database.reloadDatabaseFromSnapshot('test-lease');
      assert.equal(database.get("SELECT name FROM contacts WHERE phone='+5511999988877'").name,'Contato preservado');
      assert.equal(database.all('PRAGMA table_info(company_agent_config)').filter(column=>column.name==='enabled').length,1);
      assert.ok(database.get("SELECT name FROM sqlite_master WHERE type='table' AND name='inbound_agent_jobs'"));
      assert.ok(database.all('PRAGMA table_info(company_qualification_config)').some(column=>column.name==='sql_required_fields'));
      assert.equal(database.all('PRAGMA table_info(scheduled_messages)').filter(column=>column.name==='claimed_at').length,1);
    }
    globalThis.fetch=async()=>new Response(snapshot,{status:200,headers:{etag:'"snapshot-version-1"'}});
    await database.reloadDatabaseFromSnapshot('test-lease');
    const sameConnection=database.db;
    globalThis.fetch=async()=>new Response(null,{status:304,headers:{etag:'"snapshot-version-1"'}});
    assert.equal(await database.reloadDatabaseFromSnapshot('test-lease'),false);
    assert.equal(database.db,sameConnection);
    assert.equal(database.get("SELECT name FROM contacts WHERE phone='+5511999988877'").name,'Contato preservado');

  }finally{
    globalThis.fetch=originalFetch;database.closeDatabase();
    for(const key of ['SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'])delete process.env[key];
    for(const suffix of ['', '-wal', '-shm'])if(existsSync(file+suffix))unlinkSync(file+suffix);
  }
});


test('migra identidade dos contatos por empresa preservando fotos, IDs e referências', async () => {
  const {DatabaseSync}=await import('node:sqlite');
  const {migrateCompanyContactIdentity}=await import('../src/contact-schema.js');
  const legacy=new DatabaseSync(':memory:');
  try {
    legacy.exec(`PRAGMA foreign_keys=ON;
      CREATE TABLE company_profiles(id INTEGER PRIMARY KEY);
      INSERT INTO company_profiles VALUES (1),(2);
      CREATE TABLE contacts(id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id),
        whatsapp_id TEXT UNIQUE,phone TEXT UNIQUE NOT NULL,name TEXT,profile_picture_url TEXT,custom_field TEXT);
      CREATE INDEX idx_legacy_name ON contacts(name);
      CREATE TABLE conversations(id INTEGER PRIMARY KEY,contact_id INTEGER REFERENCES contacts(id) ON DELETE CASCADE);
      INSERT INTO contacts VALUES (42,1,'5511999999999','+5511999999999','Nome preservado','https://images.example.test/old.jpg','Valor preservado');
      INSERT INTO conversations VALUES (7,42);`);
    migrateCompanyContactIdentity(legacy);
    migrateCompanyContactIdentity(legacy);
    assert.equal(legacy.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
    assert.equal(legacy.prepare('SELECT custom_field FROM contacts WHERE id=42').get().custom_field,'Valor preservado');
    assert.equal(legacy.prepare('SELECT profile_picture_url FROM contacts WHERE id=42').get().profile_picture_url,'https://images.example.test/old.jpg');
    assert.equal(legacy.prepare('SELECT contact_id FROM conversations WHERE id=7').get().contact_id,42);
    assert.ok(legacy.prepare("SELECT name FROM sqlite_master WHERE name='idx_legacy_name'").get());
    legacy.exec("INSERT INTO contacts(company_id,phone,whatsapp_id) VALUES (2,'+5511999999999','5511999999999')");
    assert.throws(()=>legacy.exec("INSERT INTO contacts(company_id,phone) VALUES (2,'+5511999999999')"),/UNIQUE/);
    assert.deepEqual(legacy.prepare('PRAGMA foreign_key_check').all(),[]);
    assert.throws(()=>legacy.exec('DELETE FROM company_profiles WHERE id=1'),/FOREIGN KEY/);
  } finally {legacy.close();}
});
