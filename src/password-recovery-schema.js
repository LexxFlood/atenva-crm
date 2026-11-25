export function applyPasswordRecoverySchema(database){
 const marker='password-recovery-schema:v1';
 if(database.prepare('SELECT 1 FROM settings WHERE key=?').get(marker))return false;
 database.exec('SAVEPOINT password_recovery_schema');
 try{
  database.exec(`CREATE TABLE IF NOT EXISTS password_recoveries(
   id TEXT PRIMARY KEY,
   user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
   company_id INTEGER REFERENCES company_profiles(id) ON DELETE CASCADE,
   email TEXT NOT NULL,
   temporary_hash TEXT NOT NULL,
   base_password_hash TEXT NOT NULL,
   status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','sent','failed','used','revoked','expired')),
   provider_id TEXT,
   failure_code TEXT,
   created_at TEXT NOT NULL,
   expires_at TEXT NOT NULL,
   sent_at TEXT,
   used_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_password_recovery_user_created ON password_recoveries(user_id,created_at);
  CREATE INDEX IF NOT EXISTS idx_password_recovery_usable ON password_recoveries(user_id,status,expires_at);`);
  database.prepare('INSERT INTO settings(key,value) VALUES(?,?)').run(marker,'1');
  database.exec('RELEASE SAVEPOINT password_recovery_schema');return true;
 }catch(error){database.exec('ROLLBACK TO SAVEPOINT password_recovery_schema; RELEASE SAVEPOINT password_recovery_schema');throw error;}
}
