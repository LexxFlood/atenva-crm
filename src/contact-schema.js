// SQLite cannot drop inline UNIQUE constraints. Rebuild only legacy contact
// tables, preserving IDs, extra columns, indexes, triggers and child records.
export function migrateCompanyContactIdentity(database) {
  const row=database.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='contacts'").get();
  if (!row || !/\b(?:phone|whatsapp_id)\s+TEXT\s+UNIQUE\b/i.test(row.sql)) return;
  const foreignKeys=database.prepare('PRAGMA foreign_keys').get().foreign_keys;
  const indexes=database.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='contacts' AND type IN ('index','trigger') AND sql IS NOT NULL").all();
  const columns=database.prepare('PRAGMA table_info(contacts)').all().map(column=>'"'+column.name.replaceAll('"','""')+'"').join(',');
  const create=row.sql.replace(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?["`\[]?contacts["`\]]?/i,'CREATE TABLE contacts_company_migration')
    .replace(/\bwhatsapp_id\s+TEXT\s+UNIQUE\b/i,'whatsapp_id TEXT')
    .replace(/\bphone\s+TEXT\s+UNIQUE\b/i,'phone TEXT');
  database.exec('PRAGMA foreign_keys=OFF');
  database.exec('BEGIN IMMEDIATE');
  try {
    database.exec(create);
    database.exec(`INSERT INTO contacts_company_migration (${columns}) SELECT ${columns} FROM contacts`);
    database.exec('DROP TABLE contacts; ALTER TABLE contacts_company_migration RENAME TO contacts;');
    for (const index of indexes) database.exec(index.sql);
    database.exec('CREATE UNIQUE INDEX idx_contacts_company_phone ON contacts(company_id,phone); CREATE UNIQUE INDEX idx_contacts_company_whatsapp ON contacts(company_id,whatsapp_id);');
    const violations=database.prepare('PRAGMA foreign_key_check(contacts)').all();
    if (violations.length) throw new Error('Não foi possível preservar os vínculos dos contatos.');
    database.exec('COMMIT');
  } catch (error) { database.exec('ROLLBACK'); throw error; }
  finally { database.exec(`PRAGMA foreign_keys=${foreignKeys?1:0}`); }
}
