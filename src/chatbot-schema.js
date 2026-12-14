// Pure, additive migrations: called for both a new database and a hydrated snapshot.
export function applyChatbotSchema(db){
 db.exec(`
 CREATE TABLE IF NOT EXISTS chatbots(
  id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),revision INTEGER NOT NULL DEFAULT 1,
  phone_number_id TEXT NOT NULL,pipeline_id INTEGER NOT NULL REFERENCES pipelines(id),graph TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,deleted_at TEXT
 );
 CREATE UNIQUE INDEX IF NOT EXISTS chatbot_active_destination ON chatbots(company_id,phone_number_id,pipeline_id) WHERE enabled=1 AND deleted_at IS NULL;
 CREATE INDEX IF NOT EXISTS chatbot_company ON chatbots(company_id,deleted_at,id);
 CREATE TABLE IF NOT EXISTS chatbot_runs(
  id INTEGER PRIMARY KEY,run_uuid TEXT NOT NULL UNIQUE,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  bot_id INTEGER NOT NULL REFERENCES chatbots(id),bot_name TEXT NOT NULL,revision INTEGER NOT NULL,graph TEXT NOT NULL,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  phone_number_id TEXT NOT NULL,pipeline_id INTEGER NOT NULL,node_id TEXT NOT NULL,status TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,start_message_id INTEGER NOT NULL DEFAULT 0,last_input_id INTEGER NOT NULL DEFAULT 0,
  prompt_provider_id TEXT,reason TEXT,started_by INTEGER REFERENCES users(id) ON DELETE SET NULL,started_at TEXT NOT NULL,updated_at TEXT NOT NULL,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,signature_enabled INTEGER NOT NULL DEFAULT 0 CHECK(signature_enabled IN(0,1)),
  deal_id INTEGER REFERENCES deals(id) ON DELETE SET NULL,deal_uuid TEXT
 );
 CREATE UNIQUE INDEX IF NOT EXISTS chatbot_one_active_conversation ON chatbot_runs(company_id,conversation_id) WHERE status IN('running','sending','waiting','delayed','unknown','failed');
 CREATE INDEX IF NOT EXISTS chatbot_conversation ON chatbot_runs(company_id,conversation_id,id DESC);
 CREATE TABLE IF NOT EXISTS chatbot_jobs(
  id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  run_id INTEGER NOT NULL REFERENCES chatbot_runs(id) ON DELETE CASCADE,node_id TEXT NOT NULL,kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',available_at TEXT NOT NULL,claim_token TEXT,claim_until TEXT,
  provider_id TEXT,message_id INTEGER REFERENCES messages(id),error_code TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,
  UNIQUE(run_id,node_id)
 );
 CREATE INDEX IF NOT EXISTS chatbot_jobs_due ON chatbot_jobs(status,available_at,company_id,id);
 `);
 // Hydrated snapshots can predate these execution fields. Keep existing runs
 // and delivery claims intact; a responsible block only affects later nodes.
 const columns=new Set(db.prepare('PRAGMA table_info(chatbot_runs)').all().map(column=>column.name));
 for(const [name,definition] of [['owner_id','INTEGER REFERENCES users(id) ON DELETE SET NULL'],['signature_enabled','INTEGER NOT NULL DEFAULT 0 CHECK(signature_enabled IN(0,1))'],['deal_id','INTEGER REFERENCES deals(id) ON DELETE SET NULL'],['deal_uuid','TEXT']])if(!columns.has(name))db.exec(`ALTER TABLE chatbot_runs ADD COLUMN ${name} ${definition}`);
}
