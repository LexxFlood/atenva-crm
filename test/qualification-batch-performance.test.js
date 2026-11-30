import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const folder=mkdtempSync(join(tmpdir(),'atenva-qualification-batch-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,all,get,run,transaction,ensureCompanyPipelines}=await import('../src/db.js');
// Wrap before seed compiles statements: cached statements must remain visible
// when a later recalculation reuses them instead of preparing fresh SQL.
const prepare=db.prepare.bind(db),operations=[];
db.prepare=sql=>{const statement=prepare(sql);return new Proxy(statement,{get(target,key){const value=Reflect.get(target,key,target);return typeof value!=='function'?value:(...args)=>{if(['all','get','run'].includes(key))operations.push({sql,method:key});return value.apply(target,args);};}});};
const {seed}=await import('../src/seed.js');seed();
const {recalculateQualifications,recalculateContactQualification,saveQualificationConfig,qualificationConfig}=await import('../src/qualification.js');
after(()=>{db.prepare=prepare;db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
const stamp='2026-01-01T00:00:00.000Z';
const completeCommercial={commercial:{need:{value:'Ampliar as vendas'},timeframe:{value:'Neste mês'},decision_role:{value:'Responsável pela decisão'}}};
function tenant({configure=true}={}){
 const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Qualification batch',?,'active')",['qualification-batch-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);
 const pipeline=Number(run("INSERT INTO pipelines(company_id,name,kind) VALUES(?,'Qualification fixture','custom')",[company]).lastInsertRowid),stages=[];
 for(let index=0;index<3;index++){
  const position=get('SELECT COALESCE(MAX(position),0)+1 AS n FROM pipeline_stages').n;
  const id=Number(run('INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,?,?,?,?,?)',[company,pipeline,'qualification-stage-'+ ++serial,['Entrada','Qualificado','Proposta'][index],position,index+1,'#246044']).lastInsertRowid);
  run('INSERT INTO pipeline_stage_settings(company_id,stage_id,display_name,local_position) VALUES(?,?,?,?)',[company,id,['Entrada','Qualificado','Proposta'][index],index+1]);stages.push(id);
 }
 const config={mql_min_score:50,sql_min_score:80,mql_stage_id:stages[1],sql_stage_id:stages[2],required_fields:['phone','company'],sql_required_fields:['need','timeframe','decision_role'],auto_move:true};
 if(configure)saveQualificationConfig(config,company);return {company,pipeline,stages,config};
}
function person(scope,{type='lead',qualification='lead',lifecycle='lead',company='Empresa real',commercial=completeCommercial,score=null,stage=scope.stages[0],status='open',excluded=0}={}){
 const id=Number(run('INSERT INTO contacts(company_id,name,phone,company,commercial_type,qualification,lifecycle,custom_fields,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',[scope.company,'Pessoa '+ ++serial,'+55119'+String(serial).padStart(8,'0'),company,type,qualification,lifecycle,JSON.stringify(commercial),stamp]).lastInsertRowid);
 let deal=null;if(score!==null)deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,score,status,commercial_excluded) VALUES(?,?,'Qualification deal',?,?,?)",[id,stage,score,status,excluded]).lastInsertRowid);
 return {id,deal};
}

test('bulk keyset recalculation covers more than two batches, only lead/prospect/customer cohort, with bounded reads and zero no-op updates',()=>{
 const scope=tenant(),foreign=tenant(),people=[];
 transaction(()=>{for(let index=0;index<600;index++){
  const bucket=index%4,expected=['lead','mql','sql','customer'][bucket];
  people.push({...person(scope,{type:bucket===3?'customer':'lead',qualification:expected,lifecycle:bucket===3?'customer':'lead',score:bucket===3?null:[10,60,90][bucket],commercial:bucket===1?{}:completeCommercial}),expected});
 }});
 // Legacy null types use the same customer/lead fallback as the bulk cohort.
 // Prospects participate too; staff, partners and other contacts stay excluded.
 people.push({...person(scope,{type:null,qualification:'customer',lifecycle:'customer'}),expected:'customer'});
 people.push({...person(scope,{type:null}),expected:'lead'});
 const prospect=person(scope,{type:'prospect',qualification:'sql',score:90});people.push({...prospect,expected:'sql'});
 const ignored=['staff','partner','other'].map(type=>person(scope,{type,qualification:'mql'}));
 const hidden=person(foreign,{score:90}),before=all('SELECT id,qualification,updated_at FROM contacts WHERE company_id=? ORDER BY id',[scope.company]);
 operations.length=0;const totals=recalculateQualifications(scope.company),measured=[...operations];
 assert.deepEqual(totals,{lead:151,mql:150,sql:151,customer:151});
 assert.ok(measured.length<20,`Expected bounded SQL, saw ${measured.length} statements`);
 assert.equal(measured.filter(item=>/^\s*UPDATE\b/i.test(item.sql)).length,0);
 assert.deepEqual(all('SELECT id,qualification,updated_at FROM contacts WHERE company_id=? ORDER BY id',[scope.company]),before);
 for(const item of [people[0],people[255],people[256],people[511],people[512],people[599],people[600],people[601],people[602]])assert.equal(get('SELECT qualification FROM contacts WHERE id=?',[item.id]).qualification,item.expected);
 for(const item of ignored)assert.deepEqual({...get('SELECT qualification,updated_at FROM contacts WHERE id=?',[item.id])},{qualification:'mql',updated_at:stamp});
 assert.deepEqual({...get('SELECT qualification,updated_at FROM contacts WHERE id=?',[hidden.id])},{qualification:'lead',updated_at:stamp});
 assert.equal(recalculateContactQualification(prospect.id),'sql');
 assert.equal(get('SELECT qualification FROM contacts WHERE id=?',[hidden.id]).qualification,'lead');
});

test('scores, required fields and same-pipeline visible configured stages preserve qualification and customer rules',()=>{
 const scope=tenant(),otherPipeline=Number(run("INSERT INTO pipelines(company_id,name,kind) VALUES(?,'Unrelated pipeline','custom')",[scope.company]).lastInsertRowid),position=get('SELECT MAX(position)+1 AS n FROM pipeline_stages').n;
 const otherStage=Number(run("INSERT INTO pipeline_stages(company_id,pipeline_id,name,display_name,position,local_position,color) VALUES(?,?,'qualification-unrelated-stage','Late unrelated stage',?,99,'#246044')",[scope.company,otherPipeline,position]).lastInsertRowid);
 const cases=[
  [person(scope,{score:49}),'lead'],[person(scope,{score:50,commercial:{}}),'mql'],
  [person(scope,{score:80}),'sql'],[person(scope,{score:99,commercial:{}}),'mql'],
  [person(scope,{score:99,company:null}),'lead'],
  [person(scope,{score:0,stage:scope.stages[1],commercial:{}}),'mql'],
  [person(scope,{score:0,stage:scope.stages[2]}),'sql'],
  [person(scope,{score:0,stage:otherStage}),'lead'],
  [person(scope,{type:'customer',qualification:'lead'}),'customer'],
  [person(scope,{lifecycle:'customer',score:0}),'customer'],
  [person(scope,{score:0,status:'won'}),'customer']
 ];
 for(const [item,expected] of cases){const stageBefore=item.deal?get('SELECT stage_id FROM deals WHERE id=?',[item.deal]).stage_id:null;assert.equal(recalculateContactQualification(item.id),expected);if(item.deal)assert.equal(get('SELECT stage_id FROM deals WHERE id=?',[item.deal]).stage_id,stageBefore);}
 const hidden=person(scope,{score:0,stage:scope.stages[2]});run('UPDATE pipeline_stage_settings SET is_visible=0 WHERE company_id=? AND stage_id IN(?,?)',[scope.company,scope.stages[1],scope.stages[2]]);
 assert.equal(recalculateContactQualification(hidden.id),'lead');
 run('UPDATE pipeline_stage_settings SET is_visible=1 WHERE company_id=? AND stage_id IN(?,?)',[scope.company,scope.stages[1],scope.stages[2]]);assert.equal(recalculateContactQualification(hidden.id),'sql');
 const eligible=person(scope,{score:10}),ignoredLatest=Number(run("INSERT INTO deals(contact_id,stage_id,title,score,status,commercial_excluded) VALUES(?,?,'Newer excluded deal',100,'open',1)",[eligible.id,scope.stages[2]]).lastInsertRowid);
 assert.equal(recalculateContactQualification(eligible.id),'lead');assert.ok(get('SELECT id FROM deals WHERE id=?',[ignoredLatest]));assert.equal(get('SELECT id FROM approved_deals WHERE id=?',[ignoredLatest]),undefined);
 const sqlOnly=person(scope,{score:0,stage:scope.stages[1]});
 saveQualificationConfig({...scope.config,mql_stage_id:scope.stages[2],sql_stage_id:scope.stages[1]},scope.company);
 assert.equal(recalculateContactQualification(sqlOnly.id),'sql');
});

test('configuration edits take effect immediately without a cached result or changes in another tenant',()=>{
 const scope=tenant(),foreign=tenant(),item=person(scope,{score:90}),prospect=person(scope,{type:'prospect',score:90}),other=person(foreign,{score:90});
 assert.equal(recalculateContactQualification(item.id),'sql');assert.equal(recalculateContactQualification(prospect.id),'sql');
 saveQualificationConfig({...scope.config,mql_stage_id:null,sql_stage_id:null,mql_min_score:95,sql_min_score:100},scope.company);
 assert.equal(get('SELECT qualification FROM contacts WHERE id=?',[item.id]).qualification,'lead');assert.equal(recalculateContactQualification(prospect.id),'lead');
 assert.equal(get('SELECT qualification FROM contacts WHERE id=?',[other.id]).qualification,'lead');assert.equal(qualificationConfig(foreign.company).mql_min_score,50);
 saveQualificationConfig({...scope.config,mql_stage_id:null,sql_stage_id:null,mql_min_score:50,sql_min_score:80},scope.company);
 assert.equal(get('SELECT qualification FROM contacts WHERE id=?',[item.id]).qualification,'sql');assert.equal(recalculateContactQualification(prospect.id),'sql');
 assert.throws(()=>saveQualificationConfig({...scope.config,mql_stage_id:foreign.stages[1]},scope.company),error=>error.statusCode===400);assert.equal(qualificationConfig(scope.company).mql_stage_id,null);
 const timestamp=get('SELECT updated_at FROM contacts WHERE id=?',[item.id]).updated_at;operations.length=0;assert.equal(recalculateContactQualification(item.id),'sql');assert.equal(operations.filter(operation=>/^\s*UPDATE\b/i.test(operation.sql)).length,0);assert.equal(get('SELECT updated_at FROM contacts WHERE id=?',[item.id]).updated_at,timestamp);
});

test('failed bulk qualification rolls back the configuration edit and every earlier contact change atomically',()=>{
 const scope=tenant(),first=person(scope,{score:60}),second=person(scope,{score:90});
 const configBefore=get('SELECT * FROM company_qualification_config WHERE company_id=?',[scope.company]),contactsBefore=all('SELECT id,qualification,updated_at FROM contacts WHERE company_id=? ORDER BY id',[scope.company]);
 const changed={...scope.config,mql_min_score:55,sql_min_score:85};
 db.exec(`CREATE TRIGGER qualification_rollback_fixture BEFORE UPDATE OF qualification ON contacts WHEN NEW.id=${second.id} BEGIN SELECT RAISE(ABORT,'qualification rollback fixture'); END`);
 try{
  assert.throws(()=>saveQualificationConfig(changed,scope.company),/qualification rollback fixture/);
  assert.deepEqual(get('SELECT * FROM company_qualification_config WHERE company_id=?',[scope.company]),configBefore);
  assert.deepEqual(all('SELECT id,qualification,updated_at FROM contacts WHERE company_id=? ORDER BY id',[scope.company]),contactsBefore);
 }finally{db.exec('DROP TRIGGER qualification_rollback_fixture');}
 const saved=saveQualificationConfig(changed,scope.company);assert.equal(saved.mql_min_score,55);assert.equal(saved.sql_min_score,85);
 assert.equal(get('SELECT qualification FROM contacts WHERE id=?',[first.id]).qualification,'mql');assert.equal(get('SELECT qualification FROM contacts WHERE id=?',[second.id]).qualification,'sql');
});

test('a failed first configuration save rolls back lazy defaults when SQL required fields are omitted',()=>{
 const scope=tenant({configure:false}),first=person(scope,{score:60}),second=person(scope,{score:90});
 assert.equal(get('SELECT * FROM company_qualification_config WHERE company_id=?',[scope.company]),undefined);
 const before=all('SELECT id,qualification,updated_at FROM contacts WHERE company_id=? ORDER BY id',[scope.company]);
 const {sql_required_fields,...input}={...scope.config,mql_min_score:55,sql_min_score:85};assert.ok(!Object.hasOwn(input,'sql_required_fields'));
 db.exec(`CREATE TRIGGER qualification_first_save_failure BEFORE UPDATE OF qualification ON contacts WHEN NEW.id=${second.id} BEGIN SELECT RAISE(ABORT,'first configuration rollback fixture'); END`);
 try{
  assert.throws(()=>saveQualificationConfig(input,scope.company),/first configuration rollback fixture/);
  assert.equal(get('SELECT * FROM company_qualification_config WHERE company_id=?',[scope.company]),undefined);
  assert.deepEqual(all('SELECT id,qualification,updated_at FROM contacts WHERE company_id=? ORDER BY id',[scope.company]),before);
 }finally{db.exec('DROP TRIGGER qualification_first_save_failure');}
 const saved=saveQualificationConfig(input,scope.company);assert.deepEqual(saved.sql_required_fields,['need','timeframe','decision_role']);
 assert.equal(get('SELECT qualification FROM contacts WHERE id=?',[first.id]).qualification,'mql');assert.equal(get('SELECT qualification FROM contacts WHERE id=?',[second.id]).qualification,'sql');
});
