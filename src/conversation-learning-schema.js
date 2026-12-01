export function applyConversationLearningSchema(database){
 const key='conversation-learning:v2';
 if(database.prepare('SELECT 1 FROM settings WHERE key=?').get(key))return false;
 database.exec('SAVEPOINT conversation_learning_schema');
 try{
  database.exec(`CREATE TABLE IF NOT EXISTS conversation_learning_jobs(
   id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,phone_number_id TEXT NOT NULL DEFAULT '',
   created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN('queued','processing','failed','completed')),
   watermark_id INTEGER NOT NULL,cursor_message_id INTEGER NOT NULL DEFAULT 0,cursor_offset INTEGER NOT NULL DEFAULT 0,
   messages_total INTEGER NOT NULL,conversations_total INTEGER NOT NULL,processed_messages INTEGER NOT NULL DEFAULT 0,
   skipped_messages INTEGER NOT NULL DEFAULT 0,missing_messages INTEGER NOT NULL DEFAULT 0,chunks_processed INTEGER NOT NULL DEFAULT 0,
   patterns TEXT NOT NULL DEFAULT '[]',document_id INTEGER REFERENCES knowledge_documents(id) ON DELETE SET NULL,
   claim_token TEXT,claimed_at TEXT,error TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );`);
  if(!database.prepare('PRAGMA table_info(conversation_learning_jobs)').all().some(column=>column.name==='phone_number_id'))database.exec("ALTER TABLE conversation_learning_jobs ADD COLUMN phone_number_id TEXT NOT NULL DEFAULT ''");
  database.exec(`DROP INDEX IF EXISTS idx_conversation_learning_active;
   CREATE UNIQUE INDEX idx_conversation_learning_active ON conversation_learning_jobs(company_id,phone_number_id) WHERE status!='completed';
   CREATE INDEX IF NOT EXISTS idx_conversation_learning_company ON conversation_learning_jobs(company_id,id DESC);
   CREATE INDEX IF NOT EXISTS idx_conversation_learning_channel ON conversation_learning_jobs(company_id,phone_number_id,id DESC);`);
  database.prepare('INSERT INTO settings(key,value) VALUES(?,?)').run(key,'1');
  database.exec('RELEASE conversation_learning_schema');return true;
 }catch(error){database.exec('ROLLBACK TO conversation_learning_schema; RELEASE conversation_learning_schema');throw error;}
}
