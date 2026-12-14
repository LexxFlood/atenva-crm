import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {applySupportSchema} from '../src/support-schema.js';

function database(){const db=new DatabaseSync(':memory:');db.exec("PRAGMA foreign_keys=ON; CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT); CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT); CREATE TABLE company_profiles(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO users VALUES(1,'Existing user'); INSERT INTO company_profiles VALUES(1,'Existing company');");return db;}
test('support schema is additive, repeatable without scans or writes, and preserves existing parent rows',()=>{
 const db=database();try{
  assert.equal(applySupportSchema(db),true);const before=db.prepare('SELECT total_changes() n').get().n;
  assert.equal(applySupportSchema(db),false);assert.equal(db.prepare('SELECT total_changes() n').get().n,before);assert.equal(db.prepare('SELECT name FROM users').get().name,'Existing user');assert.equal(db.prepare('SELECT name FROM company_profiles').get().name,'Existing company');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  const reads=[],prepare=db.prepare.bind(db);db.prepare=sql=>{reads.push(sql);return prepare(sql);};assert.equal(applySupportSchema(db),false);assert.deepEqual(reads,['SELECT 1 FROM settings WHERE key=?']);
 }finally{db.close();}
});
test('a failed marker write rolls back the complete support migration',()=>{
 const db=database();try{db.exec("CREATE TRIGGER reject_support_marker BEFORE INSERT ON settings WHEN NEW.key='support-schema:v1' BEGIN SELECT RAISE(ABORT,'synthetic marker refusal'); END");assert.throws(()=>applySupportSchema(db),/synthetic marker refusal/);assert.equal(db.prepare("SELECT count(*) n FROM sqlite_schema WHERE name IN('support_tickets','support_attachments')").get().n,0);assert.equal(db.prepare("SELECT count(*) n FROM settings WHERE key='support-schema:v1'").get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,1);}finally{db.close();}
});
