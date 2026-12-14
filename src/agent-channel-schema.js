import {createDecipheriv,createHash} from 'node:crypto';

const validPhone=value=>typeof value==='string'&&/^\d{1,40}$/.test(value);
function copyRecord(database,table,row,overrides){
 const values={...row,...overrides};delete values.id;const columns=Object.keys(values);
 return Number(database.prepare(`INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')})`).run(...columns.map(column=>values[column])).lastInsertRowid);
}
function preserveInstagramLegacy(database,companyId){
 if(!database.prepare('SELECT 1 FROM instagram_bindings WHERE company_id=? LIMIT 1').get(companyId))return;
 const documents=new Map();
 for(const row of database.prepare("SELECT * FROM knowledge_documents WHERE company_id=? AND COALESCE(phone_number_id,'')=''").all(companyId)){
  const copied=copyRecord(database,'knowledge_documents',row,{phone_number_id:'__legacy_instagram__'});documents.set(row.id,copied);
  const marker=database.prepare('SELECT value,updated_at FROM settings WHERE key=?').get(`conversation-learning-document:${companyId}:${row.id}`);
  if(marker)database.prepare('INSERT OR IGNORE INTO settings(key,value,updated_at) VALUES(?,?,?)').run(`conversation-learning-document:${companyId}:${copied}`,marker.value,marker.updated_at);
 }
 for(const row of database.prepare("SELECT * FROM agent_learning_rules WHERE company_id=? AND COALESCE(phone_number_id,'')=''").all(companyId))copyRecord(database,'agent_learning_rules',row,{phone_number_id:'__legacy_instagram__'});
 for(const row of database.prepare("SELECT * FROM conversation_learning_jobs WHERE company_id=? AND COALESCE(phone_number_id,'')='' AND status='completed'").all(companyId)){
  if(documents.has(row.document_id))copyRecord(database,'conversation_learning_jobs',row,{phone_number_id:'__legacy_instagram__',document_id:documents.get(row.document_id),claim_token:null,claimed_at:null});
 }
}
function savedNumbers(database,companyId){
 const saved=database.prepare('SELECT value FROM settings WHERE key=?').get(`integration:meta-whatsapp:${companyId}`)?.value||(companyId===1?database.prepare("SELECT value FROM settings WHERE key='integration:meta-whatsapp'").get()?.value:'');
 let payload={};
 try{
  const [version,iv,tag,encrypted]=String(saved||'').split('.');
  if(version==='v1'){
   const key=createHash('sha256').update(process.env.INTEGRATION_ENCRYPTION_KEY||process.env.SESSION_SECRET||'verde-local-integration-key').digest();
   const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64url'));decipher.setAuthTag(Buffer.from(tag,'base64url'));
   payload=JSON.parse(Buffer.concat([decipher.update(Buffer.from(encrypted,'base64url')),decipher.final()]).toString('utf8'));
  }
 }catch{}
 const phones=[...new Set([...(Array.isArray(payload.numbers)?payload.numbers.map(number=>String(number?.phoneNumberId||'')):[]),String(payload.phoneNumberId||'')].filter(validPhone))];
 if(!phones.length&&companyId===1&&validPhone(String(process.env.WHATSAPP_PHONE_NUMBER_ID||'')))phones.push(String(process.env.WHATSAPP_PHONE_NUMBER_ID));
 return {phones,preferred:String(payload.activePhoneNumberId||payload.phoneNumberId||'')};
}

// This initializer is used under schema setup or a caller's write lease. Read
// helpers never migrate records or persist a selection during a GET request.
export function initializeAgentChannelProfiles(database,onlyCompanyId=null){
 database.exec('SAVEPOINT agent_channel_initialize');
 try{
 const companies=onlyCompanyId===null?database.prepare('SELECT id FROM company_profiles').all():database.prepare('SELECT id FROM company_profiles WHERE id=?').all(onlyCompanyId);
 for(const {id:companyId}of companies){
  const {phones,preferred}=savedNumbers(database,companyId);if(!phones.length)continue;
  const existing=database.prepare('SELECT phone_number_id,legacy_migrated FROM agent_channel_defaults WHERE company_id=?').get(companyId);let anchor=existing?.phone_number_id;
  if(!anchor){anchor=phones.includes(preferred)?preferred:[...phones].sort()[0];database.prepare('INSERT OR IGNORE INTO agent_channel_defaults(company_id,phone_number_id) VALUES(?,?)').run(companyId,anchor);}
  database.prepare('INSERT OR IGNORE INTO company_agent_config(company_id,company_name) SELECT id,name FROM company_profiles WHERE id=?').run(companyId);
  const baseline=database.prepare('SELECT * FROM company_agent_config WHERE company_id=?').get(companyId);
  for(const phone of phones){
   const config={...baseline,...(phone===anchor?{}:{enabled:0})};
   database.prepare('INSERT OR IGNORE INTO agent_channel_configs(company_id,phone_number_id,config_json) VALUES(?,?,?)').run(companyId,phone,JSON.stringify(config));
  }
  // Rows from an installation that predates channels belong to its original
  // number. They are never reassigned when the active sending number changes.
  if(!existing?.legacy_migrated){
   for(const base of ['agent-behavior','agent-runtime','agent-communication']){
    const saved=database.prepare('SELECT value,updated_at FROM settings WHERE key=?').get(`${base}:${companyId}`);
    if(saved)database.prepare('INSERT OR IGNORE INTO settings(key,value,updated_at) VALUES(?,?,?)').run(`${base}:${companyId}:phone:${anchor}`,saved.value,saved.updated_at);
   }
   preserveInstagramLegacy(database,companyId);
   for(const table of ['knowledge_documents','agent_learning_rules','agent_command_sessions','conversation_learning_jobs']){
    if(database.prepare('PRAGMA table_info('+table+')').all().some(column=>column.name==='phone_number_id'))database.prepare(`UPDATE ${table} SET phone_number_id=? WHERE company_id=? AND COALESCE(phone_number_id,'')=''`).run(anchor,companyId);
   }
   database.prepare('UPDATE agent_channel_defaults SET legacy_migrated=1 WHERE company_id=?').run(companyId);
  }
  // Only unambiguous historical WhatsApp threads can receive a permanent
  // binding; mixed threads keep their original message-level attribution.
  database.prepare(`UPDATE conversations SET phone_number_id=(SELECT MIN(CAST(json_extract(m.metadata,'$.phone_number_id') AS TEXT)) FROM messages m WHERE m.conversation_id=conversations.id AND m.direction='inbound' AND json_valid(m.metadata) AND json_extract(m.metadata,'$.phone_number_id') IS NOT NULL)
   WHERE COALESCE(phone_number_id,'')='' AND contact_id IN(SELECT id FROM contacts WHERE company_id=?)
   AND NOT EXISTS(SELECT 1 FROM instagram_bindings ib WHERE ib.conversation_id=conversations.id)
   AND (SELECT COUNT(DISTINCT CAST(json_extract(m.metadata,'$.phone_number_id') AS TEXT)) FROM messages m WHERE m.conversation_id=conversations.id AND m.direction='inbound' AND json_valid(m.metadata) AND json_extract(m.metadata,'$.phone_number_id') IS NOT NULL)=1
   AND (SELECT MIN(CAST(json_extract(m.metadata,'$.phone_number_id') AS TEXT)) FROM messages m WHERE m.conversation_id=conversations.id AND m.direction='inbound' AND json_valid(m.metadata) AND json_extract(m.metadata,'$.phone_number_id') IS NOT NULL) IN(SELECT phone_number_id FROM agent_channel_configs WHERE company_id=?)`).run(companyId,companyId);
 }
 database.exec('RELEASE agent_channel_initialize');
 }catch(error){database.exec('ROLLBACK TO agent_channel_initialize; RELEASE agent_channel_initialize');throw error;}
}

export function applyAgentChannelSchema(database){
 const tables=['knowledge_documents','agent_learning_rules','agent_command_sessions','conversation_learning_jobs','conversations'];
 for(const table of tables){
  const columns=database.prepare('PRAGMA table_info('+table+')').all();
  if(columns.length&&!columns.some(column=>column.name==='phone_number_id'))database.exec(`ALTER TABLE ${table} ADD COLUMN phone_number_id TEXT NOT NULL DEFAULT ''`);
 }
 database.exec(`CREATE TABLE IF NOT EXISTS agent_channel_defaults(company_id INTEGER PRIMARY KEY REFERENCES company_profiles(id) ON DELETE CASCADE,phone_number_id TEXT NOT NULL,legacy_migrated INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS agent_channel_configs(company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,phone_number_id TEXT NOT NULL,config_json TEXT NOT NULL DEFAULT '{}',updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(company_id,phone_number_id));
 CREATE INDEX IF NOT EXISTS idx_agent_channel_knowledge ON knowledge_documents(company_id,phone_number_id,status);
 CREATE INDEX IF NOT EXISTS idx_agent_channel_rules ON agent_learning_rules(company_id,phone_number_id,status);
 CREATE INDEX IF NOT EXISTS idx_agent_channel_sessions ON agent_command_sessions(company_id,phone_number_id,updated_at DESC);
 CREATE INDEX IF NOT EXISTS idx_conversation_phone_contact ON conversations(contact_id,phone_number_id,status,id);`);
 if(!database.prepare('PRAGMA table_info(agent_channel_defaults)').all().some(column=>column.name==='legacy_migrated'))database.exec('ALTER TABLE agent_channel_defaults ADD COLUMN legacy_migrated INTEGER NOT NULL DEFAULT 0');
 initializeAgentChannelProfiles(database);
}
