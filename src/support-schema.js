export function applySupportSchema(database){
 const marker='support-schema:v1';
 if(database.prepare('SELECT 1 FROM settings WHERE key=?').get(marker))return false;
 database.exec('SAVEPOINT support_schema');
 try{
  database.exec(`CREATE TABLE IF NOT EXISTS support_tickets(
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   ticket_uuid TEXT NOT NULL UNIQUE,
   company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
   created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
   company_name TEXT NOT NULL,
   creator_name TEXT NOT NULL,
   creator_email TEXT NOT NULL,
   description TEXT NOT NULL CHECK(length(description) BETWEEN 1 AND 6000),
   client_request_id TEXT NOT NULL,
   request_fingerprint TEXT NOT NULL,
   status TEXT NOT NULL DEFAULT 'open' CHECK(status IN('open','completed')),
   version INTEGER NOT NULL DEFAULT 1,
   created_at TEXT NOT NULL,
   updated_at TEXT NOT NULL,
   completed_at TEXT,
   completed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
   completed_by_name TEXT,
   UNIQUE(company_id,created_by,client_request_id)
  );
  CREATE TABLE IF NOT EXISTS support_attachments(
   id INTEGER PRIMARY KEY AUTOINCREMENT,
   ticket_id INTEGER NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
   position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 5),
   name TEXT NOT NULL,
   mime_type TEXT NOT NULL CHECK(mime_type IN('image/png','image/jpeg','image/webp')),
   byte_size INTEGER NOT NULL CHECK(byte_size BETWEEN 1 AND 250000),
   width INTEGER NOT NULL CHECK(width BETWEEN 1 AND 16000),
   height INTEGER NOT NULL CHECK(height BETWEEN 1 AND 16000),
   sha256 TEXT NOT NULL CHECK(length(sha256)=64),
   storage_provider TEXT NOT NULL CHECK(storage_provider='supabase'),
   storage_key TEXT NOT NULL UNIQUE,
   UNIQUE(ticket_id,position)
  );
  CREATE INDEX IF NOT EXISTS idx_support_company_created ON support_tickets(company_id,created_at DESC,id DESC);
  CREATE INDEX IF NOT EXISTS idx_support_status_created ON support_tickets(status,created_at DESC,id DESC);
  CREATE INDEX IF NOT EXISTS idx_support_attachment_ticket ON support_attachments(ticket_id,position);`);
  database.prepare('INSERT INTO settings(key,value) VALUES(?,?)').run(marker,'1');
  database.exec('RELEASE SAVEPOINT support_schema');return true;
 }catch(error){database.exec('ROLLBACK TO SAVEPOINT support_schema; RELEASE SAVEPOINT support_schema');throw error;}
}
