import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-workflow-schema-'));process.env.DATABASE_PATH=join(folder,'db');
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL','SUPABASE_ANON_KEY','SNAPSHOT_SYNC_KEY'])delete process.env[key];
const {db,ensureCompanyPipelines}=await import('../src/db.js');
const {applyPipelineWorkflowSchema}=await import('../src/pipeline-workflow-schema.js');
const version='pipeline-workflow-schema:v2';
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});

test('snapshot refresh keeps completed workflow migrations and new records still get independent audit identities',()=>{
 assert.equal(applyPipelineWorkflowSchema(db),false);
 ensureCompanyPipelines(1);const contact=Number(db.prepare("INSERT INTO contacts(company_id,phone,name) VALUES(1,'workflow-refresh:fixture','Pessoa')").run().lastInsertRowid),stage=db.prepare('SELECT id FROM pipeline_stages WHERE company_id=1 LIMIT 1').get().id;
 const first=Number(db.prepare('INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,?)').run(contact,stage,'Primeiro').lastInsertRowid);
 const original=db.prepare('SELECT workflow_uuid FROM deals WHERE id=?').get(first).workflow_uuid;
 assert.ok(original);assert.equal(applyPipelineWorkflowSchema(db),false);
 const second=Number(db.prepare('INSERT INTO deals(contact_id,stage_id,title) VALUES(?,?,?)').run(contact,stage,'Segundo').lastInsertRowid);
 assert.notEqual(db.prepare('SELECT workflow_uuid FROM deals WHERE id=?').get(second).workflow_uuid,original);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM workflow_stage_history WHERE deal_id IN(?,?)').get(first,second).n,2);
 assert.ok(db.prepare('EXPLAIN QUERY PLAN SELECT conversation_id FROM workflow_conversation_deals WHERE company_id=? AND deal_id=? AND is_primary=1').all(1,first).some(row=>row.detail.includes('idx_workflow_deal_conversations')));
});

test('failed migration rolls back schema changes and never claims a completed version',()=>{
 // A partial, incompatible table simulates a migration interrupted in an older
 // deployment. No history-bearing data is used by this isolated scenario.
 db.exec('PRAGMA foreign_keys=OFF');for(const row of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'workflow_%'").all())db.exec(`DROP TABLE "${row.name}"`);db.exec('PRAGMA foreign_keys=ON');
 db.prepare('DELETE FROM settings WHERE key=?').run(version);db.exec('CREATE TABLE workflow_suggestions(legacy_placeholder TEXT)');
 assert.throws(()=>applyPipelineWorkflowSchema(db),/company_id|no such column/);
 assert.equal(db.prepare('SELECT 1 FROM settings WHERE key=?').get(version),undefined);
 assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name='workflow_pipeline_policies'").get(),undefined);
 db.exec('DROP TABLE workflow_suggestions');assert.equal(applyPipelineWorkflowSchema(db),true);
 assert.ok(db.prepare('SELECT 1 FROM settings WHERE key=?').get(version));
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM workflow_stage_history').get().n,2);
});
