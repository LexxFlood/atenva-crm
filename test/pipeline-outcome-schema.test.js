import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync,backup} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyPipelineOutcomeSchema} from '../src/pipeline-outcome-schema.js';

test('outcome migration preserves legacy data, UUID dedupe and ancestry across deletion and backup without repeated migration work',async()=>{
 const database=new DatabaseSync(':memory:'),folder=mkdtempSync(join(tmpdir(),'outcome-schema-'));
 try{
  database.exec(`PRAGMA foreign_keys=ON;
   CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT);
   CREATE TABLE company_profiles(id INTEGER PRIMARY KEY);
   CREATE TABLE pipelines(id INTEGER PRIMARY KEY);
   CREATE TABLE pipeline_stages(id INTEGER PRIMARY KEY);
   CREATE TABLE contacts(id INTEGER PRIMARY KEY);
   CREATE TABLE users(id INTEGER PRIMARY KEY);
   CREATE TABLE deals(id INTEGER PRIMARY KEY);
   CREATE TABLE deleted_deals(id INTEGER PRIMARY KEY,payload TEXT);
   CREATE TABLE pipeline_outcome_rules(company_id INTEGER NOT NULL,source_pipeline_id INTEGER NOT NULL,outcome TEXT NOT NULL CHECK(outcome IN('won','lost')),target_stage_id INTEGER NOT NULL,is_active INTEGER NOT NULL DEFAULT 1,PRIMARY KEY(company_id,source_pipeline_id,outcome));
   INSERT INTO company_profiles VALUES(1),(2); INSERT INTO pipelines VALUES(10),(20);
   INSERT INTO pipeline_stages VALUES(100),(200); INSERT INTO contacts VALUES(11),(22);
   INSERT INTO users VALUES(1); INSERT INTO deals VALUES(101),(201);
   INSERT INTO deleted_deals VALUES(301,'{"title":"Historical opportunity","workflow_uuid":"source-old"}');
   INSERT INTO pipeline_outcome_rules VALUES(1,10,'won',200,1),(1,10,'lost',200,0);
   INSERT INTO settings VALUES('unrelated-migration','preserve');`);
  const originalRules=database.prepare('SELECT * FROM pipeline_outcome_rules ORDER BY outcome').all();
  const originalArchive=database.prepare('SELECT * FROM deleted_deals').get();
  assert.equal(applyPipelineOutcomeSchema(database),true);
  assert.deepEqual(database.prepare('SELECT * FROM pipeline_outcome_rules ORDER BY outcome').all(),originalRules);
  assert.deepEqual(database.prepare('SELECT * FROM deleted_deals').get(),originalArchive);
  assert.equal(database.prepare("SELECT value FROM settings WHERE key='unrelated-migration'").get().value,'preserve');
  database.prepare('INSERT INTO pipeline_deleted_outcome_rules(company_id,source_pipeline_id,target_stage_id) VALUES(1,10,200)').run();
  const insert=database.prepare(`INSERT INTO pipeline_outcome_runs(company_id,contact_id,source_deal_uuid,source_deal_id,source_pipeline_id,outcome,target_stage_id,target_deal_id,target_deal_uuid,deleted_archive_id,actor_id) VALUES(?,?,?,?,?,'deleted',200,?,'target-stable',301,1)`);
  insert.run(1,11,'source-stable',101,10,201);
  assert.throws(()=>insert.run(1,11,'source-stable',101,10,201),/UNIQUE constraint/);
  insert.run(2,22,'source-stable',101,20,201); // UUID keys remain scoped to the company.
  database.prepare('DELETE FROM deals WHERE id=201').run();
  const ancestry=database.prepare('SELECT source_deal_uuid,target_deal_id,target_deal_uuid,deleted_archive_id FROM pipeline_outcome_runs WHERE company_id=1').get();
  assert.deepEqual({...ancestry},{source_deal_uuid:'source-stable',target_deal_id:null,target_deal_uuid:'target-stable',deleted_archive_id:301});
  assert.throws(()=>insert.run(1,11,'source-stable',101,10,null),/UNIQUE constraint/);
  assert.deepEqual(database.prepare('PRAGMA foreign_key_check').all(),[]);

  const trace=[],changes=database.prepare('SELECT total_changes() AS count').get().count;
  const observed={prepare(sql){trace.push(sql);return database.prepare(sql);},exec(){assert.fail('A marked migration must not execute schema or data writes.');}};
  assert.equal(applyPipelineOutcomeSchema(observed),false);
  assert.equal(trace.length,1,'The completed migration needs only the indexed marker lookup, not table scans.');
  assert.match(trace[0],/^SELECT\s+1\s+FROM\s+settings\s+WHERE\s+key=/i);
  assert.equal(database.prepare('SELECT total_changes() AS count').get().count,changes);

  const path=join(folder,'snapshot.db');await backup(database,path);const restored=new DatabaseSync(path);
  try{
   restored.exec('PRAGMA foreign_keys=ON');assert.equal(applyPipelineOutcomeSchema(restored),false);
   assert.equal(restored.prepare('SELECT target_stage_id FROM pipeline_deleted_outcome_rules WHERE company_id=1').get().target_stage_id,200);
   assert.deepEqual(restored.prepare('SELECT source_deal_uuid,target_deal_id,target_deal_uuid,deleted_archive_id FROM pipeline_outcome_runs WHERE company_id=1').get(),ancestry);
   assert.deepEqual(restored.prepare('SELECT * FROM pipeline_outcome_rules ORDER BY outcome').all(),originalRules);
   assert.deepEqual(restored.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{restored.close();}
 }finally{database.close();rmSync(folder,{recursive:true,force:true});}
});
