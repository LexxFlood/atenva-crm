export function applyRevenueSchema(database) {
 database.exec(`
 CREATE TABLE IF NOT EXISTS attribution_sessions(
  token TEXT PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  link_token TEXT NOT NULL REFERENCES lead_tracking_links(token),visitor_hash TEXT,identifiers TEXT NOT NULL,
  consent TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,expires_at TEXT NOT NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE CASCADE,conversation_id INTEGER REFERENCES conversations(id) ON DELETE SET NULL);
 CREATE INDEX IF NOT EXISTS idx_revenue_sessions_company ON attribution_sessions(company_id,created_at);
 CREATE TABLE IF NOT EXISTS revenue_attributions(
  id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,conversation_id INTEGER REFERENCES conversations(id) ON DELETE CASCADE,
  session_token TEXT REFERENCES attribution_sessions(token) ON DELETE SET NULL,source_id INTEGER REFERENCES company_lead_sources(id) ON DELETE SET NULL,
  source TEXT NOT NULL,medium TEXT,campaign TEXT,campaign_id TEXT,adset_id TEXT,ad_id TEXT,keyword TEXT,
  matched_by TEXT NOT NULL,confidence REAL NOT NULL DEFAULT 0,rule_version TEXT NOT NULL DEFAULT '2.0',
  identifiers TEXT NOT NULL DEFAULT '',dedup_key TEXT NOT NULL,correction_of INTEGER REFERENCES revenue_attributions(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,reason TEXT,occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id,dedup_key));
 CREATE INDEX IF NOT EXISTS idx_revenue_attribution_contact ON revenue_attributions(company_id,contact_id,occurred_at,id);
 CREATE INDEX IF NOT EXISTS idx_revenue_attribution_conversation ON revenue_attributions(company_id,conversation_id,id);
 CREATE TABLE IF NOT EXISTS revenue_journey_events(
  id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,conversation_id INTEGER REFERENCES conversations(id) ON DELETE SET NULL,
  deal_id INTEGER REFERENCES deals(id) ON DELETE SET NULL,stage_id INTEGER REFERENCES pipeline_stages(id) ON DELETE SET NULL,
  attribution_id INTEGER REFERENCES revenue_attributions(id) ON DELETE SET NULL,event_name TEXT NOT NULL,
  event_value_cents INTEGER,currency TEXT,transaction_id TEXT,dedup_key TEXT NOT NULL,
  financial_eligible INTEGER NOT NULL DEFAULT 1,
  event_uuid TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),source TEXT NOT NULL DEFAULT 'crm',created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  metadata TEXT NOT NULL DEFAULT '{}',occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,cancelled_at TEXT,
  UNIQUE(company_id,dedup_key));
 CREATE UNIQUE INDEX IF NOT EXISTS idx_revenue_sale_transaction ON revenue_journey_events(company_id,transaction_id) WHERE event_name='sale' AND transaction_id IS NOT NULL;
 CREATE INDEX IF NOT EXISTS idx_revenue_journey_period ON revenue_journey_events(company_id,occurred_at,event_name);
 CREATE INDEX IF NOT EXISTS idx_revenue_journey_contact ON revenue_journey_events(company_id,contact_id,id);
 CREATE TABLE IF NOT EXISTS revenue_conversion_exports(
  id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  journey_event_id INTEGER NOT NULL REFERENCES revenue_journey_events(id) ON DELETE CASCADE,
  destination TEXT NOT NULL CHECK(destination IN('meta','google')),event_id TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 1,
  operation TEXT NOT NULL DEFAULT 'create',validate_only INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,available_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,claim_token TEXT,claimed_at TEXT,
  payload_hash TEXT,request_id TEXT,response_code TEXT,last_error TEXT,config_revision INTEGER,completed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id,destination,event_id,revision,validate_only));
 CREATE INDEX IF NOT EXISTS idx_revenue_exports_due ON revenue_conversion_exports(status,available_at,id);
 CREATE INDEX IF NOT EXISTS idx_revenue_exports_company ON revenue_conversion_exports(company_id,created_at,id);
 CREATE TABLE IF NOT EXISTS revenue_contact_consents(
  company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  tracking TEXT NOT NULL DEFAULT 'unknown',ad_user_data TEXT NOT NULL DEFAULT 'unknown',ad_personalization TEXT NOT NULL DEFAULT 'unknown',
  legal_basis TEXT NOT NULL DEFAULT 'consent',purpose TEXT NOT NULL,evidence TEXT NOT NULL,created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(company_id,contact_id));
 CREATE TABLE IF NOT EXISTS revenue_domain_outbox(
  id INTEGER PRIMARY KEY AUTOINCREMENT,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  contact_id INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,deal_id INTEGER REFERENCES deals(id) ON DELETE CASCADE,
  task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE,kind TEXT NOT NULL,stage_id INTEGER,status TEXT,value_cents INTEGER,currency TEXT,
  occurred_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TRIGGER IF NOT EXISTS revenue_deal_created AFTER INSERT ON deals BEGIN
  INSERT INTO revenue_domain_outbox(company_id,contact_id,deal_id,kind,stage_id,status,value_cents,currency)
  SELECT company_id,NEW.contact_id,NEW.id,'deal_created',NEW.stage_id,NEW.status,NEW.value_cents,NEW.currency FROM contacts WHERE id=NEW.contact_id;
 END;
 CREATE TRIGGER IF NOT EXISTS revenue_deal_changed AFTER UPDATE OF stage_id,status,value_cents,currency ON deals
 WHEN NEW.stage_id IS NOT OLD.stage_id OR NEW.status IS NOT OLD.status OR (NEW.status='won' AND (NEW.value_cents IS NOT OLD.value_cents OR NEW.currency IS NOT OLD.currency)) BEGIN
  INSERT INTO revenue_domain_outbox(company_id,contact_id,deal_id,kind,stage_id,status,value_cents,currency)
  SELECT company_id,NEW.contact_id,NEW.id,CASE WHEN NEW.status='won' AND OLD.status='won' THEN 'sale_adjusted' WHEN NEW.status IS NOT OLD.status THEN 'status_changed' ELSE 'stage_changed' END,NEW.stage_id,NEW.status,NEW.value_cents,NEW.currency FROM contacts WHERE id=NEW.contact_id;
 END;
 CREATE TRIGGER IF NOT EXISTS revenue_meeting_created AFTER INSERT ON tasks WHEN NEW.type='meeting' AND NEW.contact_id IS NOT NULL AND NEW.due_at IS NOT NULL BEGIN
  INSERT INTO revenue_domain_outbox(company_id,contact_id,deal_id,task_id,kind) VALUES(NEW.company_id,NEW.contact_id,NEW.deal_id,NEW.id,'schedule');
 END;
 CREATE TABLE IF NOT EXISTS revenue_diagnostics(company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,name TEXT NOT NULL,day TEXT NOT NULL,value REAL NOT NULL DEFAULT 0,samples INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(company_id,name,day));
 CREATE TABLE IF NOT EXISTS revenue_webhook_receipts(company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,provider_message_id TEXT NOT NULL,phone_number_id TEXT,contact_id INTEGER REFERENCES contacts(id) ON DELETE CASCADE,status TEXT NOT NULL DEFAULT 'processed',delay_seconds REAL,received_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(company_id,provider_message_id));
 CREATE TRIGGER IF NOT EXISTS revenue_contact_erasure BEFORE DELETE ON contacts BEGIN DELETE FROM lead_tracking_clicks WHERE contact_id=OLD.id AND company_id=OLD.company_id; DELETE FROM webhook_events WHERE external_id='google-lead:'||OLD.company_id||':'||json_extract(OLD.custom_fields,'$.google_lead_id') OR external_id='meta-lead:'||json_extract(OLD.custom_fields,'$.meta_lead_id'); END;
 CREATE TABLE IF NOT EXISTS revenue_api_keys(id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,name TEXT NOT NULL,key_hash TEXT NOT NULL UNIQUE,created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,revoked_at TEXT);
 CREATE TABLE IF NOT EXISTS revenue_idempotency(company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,key TEXT NOT NULL,route TEXT NOT NULL,payload_hash TEXT NOT NULL,response TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(company_id,key,route));
 `);
 // Existing ledger sales are immutable financial history. Future events write
 // their eligibility snapshot explicitly, so contact/deal changes cannot turn
 // customer-service activity into revenue or erase a genuine prior sale.
 if(!database.prepare('PRAGMA table_info(revenue_journey_events)').all().some(c=>c.name==='financial_eligible'))database.exec('ALTER TABLE revenue_journey_events ADD COLUMN financial_eligible INTEGER NOT NULL DEFAULT 1');
 for(const [name,type] of [['consecutive_failures','INTEGER NOT NULL DEFAULT 0'],['poll_attempts','INTEGER NOT NULL DEFAULT 0'],['first_submitted_at','TEXT']])if(!database.prepare('PRAGMA table_info(revenue_conversion_exports)').all().some(c=>c.name===name))database.exec(`ALTER TABLE revenue_conversion_exports ADD COLUMN ${name} ${type}`);
 for(const [name,type] of [['slug','TEXT'],['updated_at','TEXT']])if(!database.prepare('PRAGMA table_info(lead_tracking_links)').all().some(c=>c.name===name))database.exec(`ALTER TABLE lead_tracking_links ADD COLUMN ${name} ${type}`);
 database.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_tracking_link_slug ON lead_tracking_links(company_id,slug) WHERE slug IS NOT NULL');
 database.exec('CREATE INDEX IF NOT EXISTS idx_attribution_deal ON contact_attribution_events(company_id,deal_id,id)');
 if(!database.prepare("SELECT 1 FROM settings WHERE key='deal-origin-projection:v1'").get()){
  database.exec('SAVEPOINT deal_origin_projection');
  try{database.exec(`WITH evidence AS(SELECT d.id AS deal_id,s.id AS source_id,ROW_NUMBER() OVER(PARTITION BY d.id ORDER BY e.id) AS priority
    FROM deals d JOIN contacts c ON c.id=d.contact_id
    JOIN contact_attribution_events e ON e.deal_id=d.id AND e.contact_id=c.id AND e.company_id=c.company_id
    JOIN company_lead_sources s ON s.company_id=c.company_id AND s.code=e.source
    WHERE json_extract(CASE WHEN json_valid(e.metadata) THEN e.metadata ELSE '{}' END,'$.evidence') IN('tracked_link','whatsapp_referral','meta_lead_form','google_lead_form'))
   UPDATE deals SET lead_source_id=(SELECT source_id FROM evidence WHERE deal_id=deals.id AND priority=1)
   WHERE lead_source_manual=0 AND EXISTS(SELECT 1 FROM evidence WHERE deal_id=deals.id AND priority=1);
   INSERT INTO settings(key,value) VALUES('deal-origin-projection:v1','1');
   `);database.exec('RELEASE SAVEPOINT deal_origin_projection');
  }catch(error){database.exec('ROLLBACK TO SAVEPOINT deal_origin_projection; RELEASE SAVEPOINT deal_origin_projection');throw error;}
 }
}
