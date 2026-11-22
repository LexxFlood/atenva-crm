import {applyContactClassificationSchema,installCommercialDealsView} from './contact-classification-schema.js';
export function applyCommercialContactSchema(db){
 if(!db.prepare('PRAGMA table_info(contacts)').all().some(column=>column.name==='commercial_type'))db.exec('ALTER TABLE contacts ADD COLUMN commercial_type TEXT');
 if(!db.prepare('PRAGMA table_info(deals)').all().some(column=>column.name==='is_manual'))db.exec('ALTER TABLE deals ADD COLUMN is_manual INTEGER NOT NULL DEFAULT 0');
 if(!db.prepare('PRAGMA table_info(deals)').all().some(column=>column.name==='admission_status'))db.exec("ALTER TABLE deals ADD COLUMN admission_status TEXT NOT NULL DEFAULT 'approved'");
 const legacy=db.prepare("SELECT 1 FROM sqlite_master WHERE type='trigger' AND name GLOB 'pipeline_intake*' UNION ALL SELECT 1 FROM settings WHERE key GLOB 'pipeline-intake:*' UNION ALL SELECT 1 FROM deals WHERE admission_status='pending' LIMIT 1").get();
 if(!legacy&&db.prepare("SELECT value FROM settings WHERE key='migration:commercial-contacts-v1'").get()?.value==='1'){applyContactClassificationSchema(db);return;}
 db.exec('SAVEPOINT commercial_contacts');
 try{db.exec(`
 DROP TRIGGER IF EXISTS pipeline_intake_insert;DROP TRIGGER IF EXISTS pipeline_intake_move;DROP TRIGGER IF EXISTS pipeline_intake_protect;
 UPDATE deals SET admission_status='approved' WHERE admission_status='pending';
 DELETE FROM settings WHERE key GLOB 'pipeline-intake:*';
 UPDATE deals SET is_manual=1 WHERE EXISTS(SELECT 1 FROM activities a WHERE a.deal_id=deals.id AND a.action='deal_created');
 DROP VIEW IF EXISTS approved_deals;
 CREATE VIEW approved_deals AS SELECT d.* FROM deals d JOIN contacts ct ON ct.id=d.contact_id JOIN pipeline_stages s ON s.id=d.stage_id JOIN pipelines p ON p.id=s.pipeline_id
 WHERE d.admission_status='approved' AND (d.is_manual=1 OR d.status<>'open' OR p.kind='customers' OR COALESCE(ct.commercial_type,CASE WHEN ct.lifecycle='customer' OR ct.qualification='customer' THEN 'customer' ELSE 'lead' END)='lead');
 INSERT INTO settings(key,value) VALUES('migration:commercial-contacts-v1','1') ON CONFLICT(key) DO UPDATE SET value='1';`);applyContactClassificationSchema(db);installCommercialDealsView(db);db.exec('RELEASE SAVEPOINT commercial_contacts');}catch(error){db.exec('ROLLBACK TO SAVEPOINT commercial_contacts;RELEASE SAVEPOINT commercial_contacts');throw error;}
}
