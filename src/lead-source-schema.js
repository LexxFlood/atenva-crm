export const defaultLeadSources=[['manual','Cadastro manual','file','#6B7280'],['whatsapp','WhatsApp','whatsapp','#27834D'],['google_ads','Google Ads','star','#4B73BD'],['google','Google orgânico','search','#4B73BD'],['site','Site','file','#598176'],['instagram','Instagram','star','#BC568A'],['facebook','Facebook','users','#4B73BD'],['meta_ads','Meta Ads','flag','#7566AC'],['indicacao','Indicação','users','#B28A45'],['organico','Orgânico','flag','#598176'],['outro','Outro','file','#6B7280']];
export function ensureLeadSources(database,companyId){
 const key=`lead-source-catalog:${companyId}`;if(database.prepare('SELECT 1 FROM settings WHERE key=?').get(key))return;
 const insert=database.prepare('INSERT OR IGNORE INTO company_lead_sources(company_id,code,name,name_key,icon,color,position) VALUES(?,?,?,?,?,?,?)');
 defaultLeadSources.forEach(([code,name,icon,color],i)=>insert.run(companyId,code,name,name.toLocaleLowerCase('pt-BR'),icon==='search'?'star':icon,color,i));
 database.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)').run(key,'1');
}
export function applyLeadSourceSchema(database){
 database.exec(`CREATE TABLE IF NOT EXISTS company_lead_sources(id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,code TEXT NOT NULL,name TEXT NOT NULL,name_key TEXT NOT NULL,icon TEXT NOT NULL DEFAULT 'file',color TEXT NOT NULL DEFAULT '#598176',position INTEGER NOT NULL,is_active INTEGER NOT NULL DEFAULT 1,UNIQUE(company_id,code),UNIQUE(company_id,name_key));
 CREATE INDEX IF NOT EXISTS idx_lead_sources_order ON company_lead_sources(company_id,is_active,position);
 CREATE TABLE IF NOT EXISTS lead_tracking_links(token TEXT PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,source_id INTEGER NOT NULL REFERENCES company_lead_sources(id),name TEXT NOT NULL,phone TEXT NOT NULL,message TEXT NOT NULL,campaign TEXT,allowed_host TEXT,is_active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS lead_tracking_clicks(token TEXT PRIMARY KEY,link_token TEXT NOT NULL REFERENCES lead_tracking_links(token),company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,parameters TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL);
 CREATE INDEX IF NOT EXISTS idx_lead_tracking_clicks_company ON lead_tracking_clicks(company_id,link_token,created_at);`);
 const columns=new Set(database.prepare('PRAGMA table_info(deals)').all().map(c=>c.name));
 for(const [name,sql] of [['lead_source_id','INTEGER REFERENCES company_lead_sources(id)'],['lead_temperature',"TEXT CHECK(lead_temperature IN ('cold','warm','hot'))"],['lead_source_manual','INTEGER NOT NULL DEFAULT 0']])if(!columns.has(name))database.exec(`ALTER TABLE deals ADD COLUMN ${name} ${sql}`);
 database.exec('CREATE INDEX IF NOT EXISTS idx_deals_lead_source ON deals(lead_source_id)');
 if(!database.prepare("SELECT 1 FROM settings WHERE key='lead-source-schema:v1'").get()){
  database.exec('SAVEPOINT lead_source_schema');try{
   for(const company of database.prepare('SELECT id FROM company_profiles').all())ensureLeadSources(database,company.id);
   database.exec(`UPDATE deals SET lead_source_id=(SELECT s.id FROM contacts c JOIN company_lead_sources s ON s.company_id=c.company_id AND s.code=c.source WHERE c.id=deals.contact_id),lead_temperature=(SELECT CASE WHEN json_valid(c.custom_fields) AND json_extract(c.custom_fields,'$.lead_temperature') IN ('cold','warm','hot') THEN json_extract(c.custom_fields,'$.lead_temperature') ELSE NULL END FROM contacts c WHERE c.id=deals.contact_id)`);
   database.prepare("INSERT INTO settings(key,value) VALUES('lead-source-schema:v1','1')").run();database.exec('RELEASE SAVEPOINT lead_source_schema');
  }catch(error){database.exec('ROLLBACK TO SAVEPOINT lead_source_schema; RELEASE SAVEPOINT lead_source_schema');throw error;}
 }
}
