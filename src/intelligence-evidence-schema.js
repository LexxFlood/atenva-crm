// Persist notifications in the same transaction as the evidence. No message
// text, contact details, provider credentials or model responses belong here.
const eligible=alias=>`COALESCE((${alias}.type NOT IN('reaction','edit','revoke','status') AND ((${alias}.direction='inbound' AND ${alias}.sender_type='contact' AND ${alias}.status NOT IN('queued','failed')) OR(${alias}.direction='outbound' AND ${alias}.sender_type IN('human','ai','system') AND ${alias}.status IN('sent','delivered','read')))),0)`;
const incoming=alias=>`(${alias}.direction='inbound' AND ${alias}.sender_type='contact')`;
const transcript=alias=>`CASE WHEN ${alias}.type='audio' AND json_valid(${alias}.metadata) THEN CASE WHEN json_extract(${alias}.metadata,'$.transcribed')=1 AND json_type(${alias}.metadata,'$.transcript')='text' THEN json_extract(${alias}.metadata,'$.transcript') END END`;
const stamp="strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const columns='conversation_id,company_id,revision,summary_pending,channel_pending,reset_summary,reset_channel,updated_at';
const merge=`ON CONFLICT(conversation_id) DO UPDATE SET
 company_id=excluded.company_id,revision=intelligence_evidence_outbox.revision+1,
 summary_pending=MAX(intelligence_evidence_outbox.summary_pending,excluded.summary_pending),
 channel_pending=MAX(intelligence_evidence_outbox.channel_pending,excluded.channel_pending),
 reset_summary=MAX(intelligence_evidence_outbox.reset_summary,excluded.reset_summary),
 reset_channel=MAX(intelligence_evidence_outbox.reset_channel,excluded.reset_channel),updated_at=excluded.updated_at`;
const enqueue=(alias,reset)=>`INSERT INTO intelligence_evidence_outbox(${columns})
 SELECT c.id,ct.company_id,1,1,${incoming(alias)},${reset},CASE WHEN ${incoming(alias)} THEN ${reset} ELSE 0 END,${stamp}
 FROM conversations c JOIN contacts ct ON ct.id=c.contact_id WHERE c.id=${alias}.conversation_id ${merge};`;
const enqueueContacts=targets=>`INSERT INTO intelligence_evidence_outbox(${columns})
 SELECT c.id,ct.company_id,1,1,0,1,0,${stamp} FROM conversations c JOIN contacts ct ON ct.id=c.contact_id
 WHERE c.contact_id IN(${targets}) ${merge};`;
const taskContacts=alias=>`SELECT ct.id FROM contacts ct WHERE ct.company_id=${alias}.company_id AND ct.id IN(
 SELECT ${alias}.contact_id
 UNION SELECT c.contact_id FROM conversations c WHERE ${alias}.contact_id IS NULL AND c.id=${alias}.conversation_id
 UNION SELECT d.contact_id FROM deals d WHERE d.id=${alias}.deal_id
 )`;
function contextTriggers(database,table,candidates,targets){
 const existing=new Set(database.prepare(`PRAGMA table_info(${table})`).all().map(row=>row.name));if(!existing.size)return;
 const watched=candidates.filter(name=>existing.has(name));
 database.exec(`CREATE TRIGGER IF NOT EXISTS intelligence_evidence_${table}_insert_v1 AFTER INSERT ON ${table} BEGIN ${enqueueContacts(targets('NEW'))} END;
 CREATE TRIGGER IF NOT EXISTS intelligence_evidence_${table}_delete_v1 AFTER DELETE ON ${table} BEGIN ${enqueueContacts(targets('OLD'))} END;
 CREATE TRIGGER IF NOT EXISTS intelligence_evidence_${table}_update_v1 AFTER UPDATE OF ${watched.join(',')} ON ${table}
 WHEN ${watched.map(name=>`OLD.${name} IS NOT NEW.${name}`).join(' OR ')} BEGIN ${enqueueContacts(`${targets('OLD')} UNION ${targets('NEW')}`)} END;`);
}

export function applyIntelligenceEvidenceSchema(database){
 database.exec(`
 CREATE TABLE IF NOT EXISTS intelligence_evidence_outbox(
  conversation_id INTEGER PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
  summary_pending INTEGER NOT NULL DEFAULT 0 CHECK(summary_pending IN(0,1)),
  channel_pending INTEGER NOT NULL DEFAULT 0 CHECK(channel_pending IN(0,1)),
  reset_summary INTEGER NOT NULL DEFAULT 0 CHECK(reset_summary IN(0,1)),
  reset_channel INTEGER NOT NULL DEFAULT 0 CHECK(reset_channel IN(0,1)),
  updated_at TEXT NOT NULL DEFAULT(${stamp})
 );
 CREATE INDEX IF NOT EXISTS intelligence_evidence_outbox_company ON intelligence_evidence_outbox(company_id,updated_at,conversation_id);
 CREATE INDEX IF NOT EXISTS idx_conversations_contact ON conversations(contact_id);
 CREATE TRIGGER IF NOT EXISTS intelligence_evidence_messages_insert_v1 AFTER INSERT ON messages
 WHEN ${eligible('NEW')} BEGIN ${enqueue('NEW',0)} END;
 CREATE TRIGGER IF NOT EXISTS intelligence_evidence_messages_delete_v1 AFTER DELETE ON messages
 WHEN ${eligible('OLD')} BEGIN ${enqueue('OLD',1)} END;
 CREATE TRIGGER IF NOT EXISTS intelligence_evidence_messages_update_v1
 AFTER UPDATE OF conversation_id,content,type,direction,sender_type,status,metadata,created_at ON messages
 WHEN (${eligible('OLD')} OR ${eligible('NEW')}) AND(
  OLD.conversation_id IS NOT NEW.conversation_id OR OLD.content IS NOT NEW.content OR OLD.type IS NOT NEW.type
  OR OLD.direction IS NOT NEW.direction OR OLD.sender_type IS NOT NEW.sender_type OR OLD.created_at IS NOT NEW.created_at
  OR ${eligible('OLD')} IS NOT ${eligible('NEW')} OR ${transcript('OLD')} IS NOT ${transcript('NEW')}
 ) BEGIN
  INSERT INTO intelligence_evidence_outbox(${columns})
  SELECT c.id,ct.company_id,1,1,MAX(target.channel_pending),1,MAX(target.channel_pending),${stamp}
  FROM(
   SELECT OLD.conversation_id AS conversation_id,${incoming('OLD')} AS channel_pending WHERE ${eligible('OLD')}
   UNION ALL SELECT NEW.conversation_id,${incoming('NEW')} WHERE ${eligible('NEW')}
  ) target JOIN conversations c ON c.id=target.conversation_id JOIN contacts ct ON ct.id=c.contact_id
  GROUP BY c.id,ct.company_id ${merge};
 END;
 CREATE TRIGGER IF NOT EXISTS intelligence_evidence_conversation_context_v1
 AFTER UPDATE OF status,mode,assigned_to,next_action,contact_id ON conversations
 WHEN OLD.status IS NOT NEW.status OR OLD.mode IS NOT NEW.mode OR OLD.assigned_to IS NOT NEW.assigned_to
  OR OLD.next_action IS NOT NEW.next_action OR OLD.contact_id IS NOT NEW.contact_id
 BEGIN
  INSERT INTO intelligence_evidence_outbox(${columns})
  SELECT NEW.id,ct.company_id,1,1,0,1,0,${stamp} FROM contacts ct WHERE ct.id=NEW.contact_id ${merge};
 END;
 CREATE TRIGGER IF NOT EXISTS intelligence_evidence_contact_context_v1
 AFTER UPDATE OF name,email,company,commercial_type,company_id ON contacts
 WHEN OLD.name IS NOT NEW.name OR OLD.email IS NOT NEW.email OR OLD.company IS NOT NEW.company
  OR OLD.commercial_type IS NOT NEW.commercial_type OR OLD.company_id IS NOT NEW.company_id
 BEGIN
  INSERT INTO intelligence_evidence_outbox(${columns})
  SELECT c.id,NEW.company_id,1,1,CASE WHEN OLD.company_id IS NOT NEW.company_id THEN 1 ELSE 0 END,1,
   CASE WHEN OLD.company_id IS NOT NEW.company_id THEN 1 ELSE 0 END,${stamp}
  FROM conversations c WHERE c.contact_id=NEW.id ${merge};
 END;
 `);
 contextTriggers(database,'deals',['contact_id','stage_id','owner_id','title','value_cents','currency','status','expected_close_at','lost_reason','closed_at','admission_status','commercial_excluded','lead_temperature'],alias=>`SELECT ${alias}.contact_id`);
 contextTriggers(database,'tasks',['company_id','contact_id','deal_id','conversation_id','assigned_to','title','description','due_at','type','priority','status','created_by','created_at','completed_at'],taskContacts);
}
