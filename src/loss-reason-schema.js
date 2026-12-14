export const defaultLossReasons=['Preço','Sem retorno','Concorrente','Sem prioridade','Produto não atende','Outro'];
export const lossReasonKey=name=>String(name).normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');

export function ensureCompanyLossReasons(database,companyId,{legacy=false}={}){
 const key=`loss-reason-catalog:${companyId}`;
 if(database.prepare('SELECT 1 FROM settings WHERE key=?').get(key))return;
 const source=legacy?database.prepare('SELECT name,color,is_active FROM loss_reasons ORDER BY id').all():defaultLossReasons.map(name=>({name,color:'#B65353',is_active:1}));
 const insert=database.prepare('INSERT OR IGNORE INTO company_loss_reasons(company_id,name,name_key,color,position,is_active) VALUES (?,?,?,?,?,?)');
 source.forEach((reason,index)=>insert.run(companyId,reason.name,lossReasonKey(reason.name),/^#[\da-f]{6}$/i.test(reason.color)?reason.color:'#B65353',index+1,reason.is_active?1:0));
 const historical=database.prepare("SELECT DISTINCT d.lost_reason AS name FROM deals d JOIN contacts c ON c.id=d.contact_id WHERE c.company_id=? AND trim(COALESCE(d.lost_reason,''))<>''").all(companyId);
 historical.forEach((reason,index)=>insert.run(companyId,reason.name,lossReasonKey(reason.name),'#B65353',source.length+index+1,0));
 const reasons=database.prepare('SELECT id,name_key FROM company_loss_reasons WHERE company_id=?').all(companyId);
 const ids=new Map(reasons.map(reason=>[reason.name_key,reason.id]));
 for(const row of database.prepare('SELECT d.id,d.lost_reason FROM deals d JOIN contacts c ON c.id=d.contact_id WHERE c.company_id=? AND d.loss_reason_id IS NULL AND d.lost_reason IS NOT NULL').all(companyId)){
  const id=ids.get(lossReasonKey(row.lost_reason));if(id)database.prepare('UPDATE deals SET loss_reason_id=? WHERE id=?').run(id,row.id);
 }
 database.prepare('INSERT INTO settings(key,value,updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)').run(key,'1');
}

export function applyLossReasonSchema(database){
 database.exec(`CREATE TABLE IF NOT EXISTS company_loss_reasons (
  id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,name_key TEXT NOT NULL,icon TEXT NOT NULL DEFAULT 'flag',color TEXT NOT NULL DEFAULT '#B65353',position INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id,name_key));
  CREATE INDEX IF NOT EXISTS idx_company_loss_reasons_order ON company_loss_reasons(company_id,is_active,position,id);`);
 if(!database.prepare('PRAGMA table_info(company_loss_reasons)').all().some(column=>column.name==='icon'))database.exec("ALTER TABLE company_loss_reasons ADD COLUMN icon TEXT NOT NULL DEFAULT 'flag'");
 if(!database.prepare('PRAGMA table_info(deals)').all().some(column=>column.name==='loss_reason_id'))database.exec('ALTER TABLE deals ADD COLUMN loss_reason_id INTEGER REFERENCES company_loss_reasons(id) ON DELETE SET NULL');
 database.exec('CREATE INDEX IF NOT EXISTS idx_deals_loss_reason ON deals(loss_reason_id,status)');
 const migrated=Boolean(database.prepare("SELECT 1 FROM settings WHERE key='loss-reasons-company-schema:v1'").get());
 database.exec('SAVEPOINT loss_reasons_schema');
 try{
  for(const company of database.prepare('SELECT id FROM company_profiles ORDER BY id').all())ensureCompanyLossReasons(database,company.id,{legacy:!migrated});
  database.prepare("INSERT OR IGNORE INTO settings(key,value,updated_at) VALUES ('loss-reasons-company-schema:v1','1',CURRENT_TIMESTAMP)").run();
  database.exec('RELEASE SAVEPOINT loss_reasons_schema');
 }catch(error){database.exec('ROLLBACK TO SAVEPOINT loss_reasons_schema; RELEASE SAVEPOINT loss_reasons_schema');throw error;}
}
