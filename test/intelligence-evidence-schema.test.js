import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {applyIntelligenceEvidenceSchema} from '../src/intelligence-evidence-schema.js';

function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(`PRAGMA foreign_keys=ON;PRAGMA recursive_triggers=ON;
 CREATE TABLE company_profiles(id INTEGER PRIMARY KEY);
 CREATE TABLE contacts(id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id),name TEXT,email TEXT,company TEXT,commercial_type TEXT);
 CREATE TABLE conversations(id INTEGER PRIMARY KEY,contact_id INTEGER NOT NULL REFERENCES contacts(id),status TEXT,mode TEXT,assigned_to INTEGER,next_action TEXT,summary TEXT,summary_next_action TEXT,summary_updated_at TEXT,updated_at TEXT,unread_count INTEGER DEFAULT 0);
 CREATE TABLE messages(id INTEGER PRIMARY KEY,conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,type TEXT NOT NULL DEFAULT 'text',direction TEXT,sender_type TEXT,status TEXT,content TEXT,metadata TEXT DEFAULT '{}',created_at TEXT DEFAULT '2026-11-30T10:00:00.000Z',updated_at TEXT);
 CREATE TABLE deals(id INTEGER PRIMARY KEY,contact_id INTEGER NOT NULL REFERENCES contacts(id),stage_id INTEGER,owner_id INTEGER,title TEXT,value_cents INTEGER,currency TEXT,status TEXT,admission_status TEXT,commercial_excluded INTEGER,score INTEGER,updated_at TEXT);
 CREATE TABLE tasks(id INTEGER PRIMARY KEY,company_id INTEGER NOT NULL REFERENCES company_profiles(id),contact_id INTEGER REFERENCES contacts(id),deal_id INTEGER REFERENCES deals(id) ON DELETE CASCADE,conversation_id INTEGER REFERENCES conversations(id) ON DELETE CASCADE,assigned_to INTEGER,title TEXT,description TEXT,due_at TEXT,type TEXT,priority TEXT,status TEXT,created_by TEXT,created_at TEXT,completed_at TEXT,google_event_id TEXT,updated_at TEXT);
 INSERT INTO company_profiles(id) VALUES(4),(5),(6);
 INSERT INTO contacts(id,company_id,name,email,company,commercial_type) VALUES(40,4,'First','first@example.invalid','Company A','lead'),(50,5,'Second','second@example.invalid','Company B','customer'),(60,6,'Unrelated','other@example.invalid','Company C','lead');
 INSERT INTO conversations(id,contact_id,status,mode,next_action) VALUES(400,40,'open','human','Return call'),(500,50,'open','human','Send proposal'),(600,60,'open','human','Waiting');`);
 applyIntelligenceEvidenceSchema(db);
 const rows=()=>db.prepare('SELECT * FROM intelligence_evidence_outbox ORDER BY conversation_id').all().map(row=>({...row}));
 const clear=()=>db.exec('DELETE FROM intelligence_evidence_outbox');
 const message=(input={})=>db.prepare('INSERT INTO messages(id,conversation_id,type,direction,sender_type,status,content,metadata) VALUES(?,?,?,?,?,?,?,?)').run(input.id??null,input.conversation??400,input.type??'text',input.direction??'inbound',input.sender??'contact',input.status??'received',input.content??'Private literal acquisition evidence',input.metadata??'{}');
 return {db,rows,clear,message};
}
const flags=row=>({summary:row.summary_pending,channel:row.channel_pending,resetSummary:row.reset_summary,resetChannel:row.reset_channel});

test('migration repeats without losing durable pending flags and stores no conversational or provider data',()=>{
 const {db,message,rows}=fixture();try{message();const before=rows();assert.equal(before.length,1);assert.equal(before[0].company_id,4);assert.equal(before[0].revision,1);assert.deepEqual(flags(before[0]),{summary:1,channel:1,resetSummary:0,resetChannel:0});assert.match(before[0].updated_at,/^\d{4}-\d{2}-\d{2}T.*Z$/);
  applyIntelligenceEvidenceSchema(db);assert.deepEqual(rows(),before);const names=db.prepare('PRAGMA table_info(intelligence_evidence_outbox)').all().map(row=>row.name);assert.deepEqual(names,['conversation_id','company_id','revision','summary_pending','channel_pending','reset_summary','reset_channel','updated_at']);assert.doesNotMatch(JSON.stringify(rows()),/Private literal|first@example|token|name/);
 }finally{db.close();}
});

test('inbound and delivered outbound eligibility matches inference evidence and ignores synthetic or unsent message types',()=>{
 const {db,message,rows,clear}=fixture();try{
  for(const type of ['text','audio','image','document','reaction','edit','revoke','status'])for(const direction of ['inbound','outbound'])for(const status of ['queued','failed','received','sent','delivered','read']){
   clear();const sender=direction==='inbound'?'contact':'human';message({type,direction,status,sender});const expected=!['reaction','edit','revoke','status'].includes(type)&&(direction==='inbound'?!['queued','failed'].includes(status):['sent','delivered','read'].includes(status));assert.equal(rows().length,expected?1:0,`${type}/${direction}/${status}`);if(expected)assert.equal(rows()[0].channel_pending,direction==='inbound'?1:0);
  }
  for(const sender of ['human','ai','system']){clear();message({direction:'outbound',sender,status:'sent'});assert.equal(rows().length,1);assert.equal(rows()[0].channel_pending,0);}
  clear();message({direction:'outbound',sender:'contact',status:'sent'});message({direction:'inbound',sender:'human'});assert.deepEqual(rows(),[]);
 }finally{db.close();}
});

test('delivery receipts do not invalidate existing evidence but late successful delivery and failure do',()=>{
 const {db,message,rows,clear}=fixture();try{
  message({id:1,direction:'outbound',sender:'human',status:'queued'});message({id:2});clear();
  db.exec("UPDATE messages SET status='sent' WHERE id=1");assert.equal(rows().length,1);assert.deepEqual(flags(rows()[0]),{summary:1,channel:0,resetSummary:1,resetChannel:0});const after=rows();
  db.exec("UPDATE messages SET status='delivered' WHERE id=1;UPDATE messages SET status='read',metadata='{\"delivered_at\":\"now\"}' WHERE id=1;UPDATE messages SET updated_at='now' WHERE id=1");assert.deepEqual(rows(),after);
  clear();db.exec("UPDATE messages SET status='failed' WHERE id=1");assert.deepEqual(flags(rows()[0]),{summary:1,channel:0,resetSummary:1,resetChannel:0});
  clear();db.exec("UPDATE messages SET status='queued' WHERE id=2");assert.deepEqual(flags(rows()[0]),{summary:1,channel:1,resetSummary:1,resetChannel:1});
 }finally{db.close();}
});

test('same-conversation history edits coalesce once per revision and removal of inbound evidence also resets channel inference',()=>{
 const {db,message,rows,clear}=fixture();try{
  message({id:1});message({id:2,direction:'outbound',sender:'human',status:'sent'});clear();
  db.exec("UPDATE messages SET content='Corrected older inbound evidence' WHERE id=1");assert.equal(rows()[0].revision,1);assert.deepEqual(flags(rows()[0]),{summary:1,channel:1,resetSummary:1,resetChannel:1});
  db.exec("UPDATE messages SET direction='outbound',sender_type='human',status='sent' WHERE id=1");assert.equal(rows()[0].revision,2);assert.equal(rows()[0].channel_pending,1);
  db.exec("UPDATE messages SET content='Edited delivered answer' WHERE id=2");assert.equal(rows()[0].revision,3);assert.equal(rows()[0].reset_channel,1,'a later outbound edit cannot clear a pending inbound reset');
  clear();db.exec('DELETE FROM messages WHERE id=2');assert.deepEqual(flags(rows()[0]),{summary:1,channel:0,resetSummary:1,resetChannel:0});
  clear();message({id:3});clear();db.exec("UPDATE messages SET type='revoke' WHERE id=3");assert.deepEqual(flags(rows()[0]),{summary:1,channel:1,resetSummary:1,resetChannel:1});
  clear();db.exec('DELETE FROM messages WHERE id=3');assert.deepEqual(rows(),[],'deleting an already ineligible revoke is not another evidence change');
 }finally{db.close();}
});

test('confirmed transcription changes invalidate evidence while binary metadata and unconfirmed transcripts do not',()=>{
 const {db,message,rows,clear}=fixture();try{
  message({id:1,type:'audio',content:'[Áudio em processamento] Transcrição pendente.'});clear();
  db.prepare('UPDATE messages SET metadata=? WHERE id=1').run(JSON.stringify({transcribed:false,transcript:'Unconfirmed words',audio_data:'private binary bytes'}));assert.deepEqual(rows(),[]);
  db.prepare('UPDATE messages SET metadata=? WHERE id=1').run(JSON.stringify({transcribed:true,transcript:'Vim pelo Instagram.',audio_data:'private binary bytes'}));assert.deepEqual(flags(rows()[0]),{summary:1,channel:1,resetSummary:1,resetChannel:1});const confirmed=rows();
  db.prepare('UPDATE messages SET metadata=? WHERE id=1').run(JSON.stringify({transcribed:true,transcript:'Vim pelo Instagram.',audio_data:'changed binary bytes',mime_type:'audio/ogg'}));assert.deepEqual(rows(),confirmed);
  clear();db.exec("UPDATE messages SET metadata='invalid json' WHERE id=1");assert.equal(rows().length,1,'removing the confirmed transcript invalidates old model evidence');
  clear();db.exec("UPDATE messages SET metadata='still invalid json' WHERE id=1");assert.deepEqual(rows(),[]);
 }finally{db.close();}
});

test('moving a message invalidates both conversations with each tenant derived independently from its contact',()=>{
 const {db,message,rows,clear}=fixture();try{
  message({id:1});clear();db.exec('UPDATE messages SET conversation_id=500 WHERE id=1');const moved=rows();assert.deepEqual(moved.map(row=>[row.conversation_id,row.company_id]),[[400,4],[500,5]]);for(const row of moved)assert.deepEqual(flags(row),{summary:1,channel:1,resetSummary:1,resetChannel:1});assert.equal(moved.some(row=>row.company_id===6),false);
  clear();message({id:2,conversation:500,direction:'outbound',sender:'human',status:'sent'});clear();db.exec('UPDATE messages SET conversation_id=400 WHERE id=2');for(const row of rows())assert.deepEqual(flags(row),{summary:1,channel:0,resetSummary:1,resetChannel:0});
 }finally{db.close();}
});

test('outbox mutations roll back atomically with failed message writes and conversation deletion removes pending work',()=>{
 const {db,message,rows,clear}=fixture();try{
  db.exec('BEGIN');message({id:1});assert.equal(rows().length,1);db.exec('ROLLBACK');assert.deepEqual(rows(),[]);assert.equal(db.prepare('SELECT COUNT(*) n FROM messages').get().n,0);
  message({id:1});const before=rows();db.exec('BEGIN');db.exec("UPDATE messages SET content='Rolled-back correction',conversation_id=500 WHERE id=1");assert.equal(rows().length,2);db.exec('ROLLBACK');assert.deepEqual(rows(),before);assert.equal(db.prepare('SELECT conversation_id FROM messages WHERE id=1').get().conversation_id,400);
  clear();message({id:2});db.exec('DELETE FROM conversations WHERE id=400');assert.deepEqual(rows(),[]);assert.equal(db.prepare('SELECT COUNT(*) n FROM messages').get().n,0);
 }finally{db.close();}
});

test('operational context refreshes summaries while generated summary and inbox bookkeeping writes never create a loop',()=>{
 const {db,message,rows,clear}=fixture();try{
  message();clear();db.exec("UPDATE conversations SET summary='Generated summary',summary_next_action='Generated suggestion',summary_updated_at='now',updated_at='now',unread_count=4 WHERE id=400");assert.deepEqual(rows(),[]);
  db.exec("UPDATE conversations SET status='closed',mode='ai',assigned_to=8,next_action='Call tomorrow' WHERE id=400");assert.deepEqual(flags(rows()[0]),{summary:1,channel:0,resetSummary:1,resetChannel:0});assert.equal(rows()[0].revision,1);const unchanged=rows();db.exec("UPDATE conversations SET status='closed',mode='ai',assigned_to=8,next_action='Call tomorrow' WHERE id=400");assert.deepEqual(rows(),unchanged);
  clear();db.exec("UPDATE contacts SET name='Corrected name',email='new@example.invalid',company='Renamed company',commercial_type='prospect' WHERE id=40");assert.equal(rows().length,1);assert.equal(rows()[0].company_id,4);assert.deepEqual(flags(rows()[0]),{summary:1,channel:0,resetSummary:1,resetChannel:0});
  clear();db.exec('UPDATE contacts SET company_id=5 WHERE id=40');assert.equal(rows()[0].company_id,5);assert.deepEqual(flags(rows()[0]),{summary:1,channel:1,resetSummary:1,resetChannel:1});
  clear();db.exec('UPDATE conversations SET contact_id=60 WHERE id=400');assert.equal(rows()[0].company_id,6);assert.deepEqual(flags(rows()[0]),{summary:1,channel:0,resetSummary:1,resetChannel:0});
 }finally{db.close();}
});

test('business changes refresh contact summaries and metadata or scoring writes do not create feedback',()=>{
 const {db,rows,clear}=fixture();try{
  db.exec("INSERT INTO deals(id,contact_id,stage_id,owner_id,title,value_cents,currency,status,admission_status,commercial_excluded) VALUES(1,40,1,2,'Business',1000,'BRL','open','approved',0)");assert.deepEqual(rows().map(row=>[row.conversation_id,row.company_id]),[[400,4]]);assert.deepEqual(flags(rows()[0]),{summary:1,channel:0,resetSummary:1,resetChannel:0});clear();
  db.exec("UPDATE deals SET stage_id=2,status='won',title='Won business',value_cents=1500,owner_id=3 WHERE id=1");assert.equal(rows()[0].revision,1);assert.equal(rows()[0].channel_pending,0);const changed=rows();db.exec("UPDATE deals SET score=90,updated_at='now' WHERE id=1;UPDATE deals SET stage_id=2,status='won',title='Won business',value_cents=1500,owner_id=3 WHERE id=1");assert.deepEqual(rows(),changed);
  clear();db.exec('UPDATE deals SET contact_id=50 WHERE id=1');assert.deepEqual(rows().map(row=>[row.conversation_id,row.company_id]),[[400,4],[500,5]]);
  clear();db.exec('DELETE FROM deals WHERE id=1');assert.deepEqual(rows().map(row=>[row.conversation_id,row.company_id]),[[500,5]]);
 }finally{db.close();}
});

test('related task creation, completion, movement and deletion update only the owning contact conversations',()=>{
 const {db,rows,clear}=fixture();try{
  db.exec("INSERT INTO deals(id,contact_id,title,status) VALUES(1,40,'Own business','open'),(2,50,'Foreign business','open')");clear();
  db.exec("INSERT INTO tasks(id,company_id,deal_id,title,due_at,status) VALUES(1,4,1,'Deal only task','2026-12-01','pending')");assert.deepEqual(rows().map(row=>[row.conversation_id,row.company_id]),[[400,4]]);assert.deepEqual(flags(rows()[0]),{summary:1,channel:0,resetSummary:1,resetChannel:0});clear();
  db.exec("UPDATE tasks SET status='completed',completed_at='2026-11-30' WHERE id=1");assert.equal(rows()[0].revision,1);const complete=rows();db.exec("UPDATE tasks SET google_event_id='synchronized-calendar-id',updated_at='now' WHERE id=1;UPDATE tasks SET status='completed',completed_at='2026-11-30' WHERE id=1");assert.deepEqual(rows(),complete);clear();
  db.exec('UPDATE tasks SET company_id=5,deal_id=2 WHERE id=1');assert.deepEqual(rows().map(row=>[row.conversation_id,row.company_id]),[[400,4],[500,5]]);clear();db.exec('DELETE FROM tasks WHERE id=1');assert.deepEqual(rows().map(row=>[row.conversation_id,row.company_id]),[[500,5]]);clear();
  db.exec("INSERT INTO tasks(id,company_id,conversation_id,title,status) VALUES(2,4,400,'Conversation only task','pending')");assert.deepEqual(rows().map(row=>row.conversation_id),[400]);clear();
  db.exec("INSERT INTO tasks(id,company_id,contact_id,title,status) VALUES(3,4,40,'Contact only task','pending')");assert.deepEqual(rows().map(row=>row.conversation_id),[400]);clear();
  db.exec("INSERT INTO tasks(id,company_id,contact_id,deal_id,conversation_id,title,status) VALUES(4,4,50,2,500,'Invalid foreign relationships','pending'),(5,4,NULL,NULL,NULL,'Personal task without contact','pending')");assert.deepEqual(rows(),[],'task.company_id cannot schedule inference for another tenant or unrelated personal tasks');
  const plan=db.prepare('EXPLAIN QUERY PLAN SELECT c.id FROM conversations c WHERE c.contact_id IN(40)').all().map(row=>row.detail).join(' ');assert.match(plan,/idx_conversations_contact/);
 }finally{db.close();}
});
