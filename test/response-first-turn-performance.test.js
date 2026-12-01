import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-first-response-'));process.env.DATABASE_PATH=join(folder,'db');
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,all,transaction}=await import('../src/db.js');
const {responseTurnsCte}=await import('../src/response-time.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
const tenant=Number(run("INSERT INTO company_profiles(name,slug) VALUES('First response','first-response')").lastInsertRowid),foreign=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Other response','first-response-other')").lastInsertRowid);let serial=0;
function conversation(company=tenant,type='lead',date='2026-11-01T12:00:00Z'){
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone,commercial_type) VALUES(?,'Response person',?,?)",[company,'first-response-'+ ++serial,type]).lastInsertRowid);
 return Number(run('INSERT INTO conversations(contact_id,created_at) VALUES(?,?)',[contact,date]).lastInsertRowid);
}
function message(cv,direction,date,{sender=direction==='inbound'?'contact':'human',status='sent',type='text'}={}){return Number(run("INSERT INTO messages(conversation_id,direction,sender_type,status,type,content,created_at) VALUES(?,?,?,?,?,'Fixture evidence',?)",[cv,direction,sender,status,type,date]).lastInsertRowid);}
const params={companyId:tenant,start:'2026-11-01',end:'2026-11-01'},select='SELECT conversation_id,id,assigned_to,received_at,replied_at,day,seconds,turn_number FROM response_turns WHERE turn_number=1 ORDER BY conversation_id';
function samples(humanOnly,firstTurnOnly){return all(`WITH ${responseTurnsCte({humanOnly,conversationCohort:true,firstTurnOnly})} ${select}`,params);}

test('indexed first-response calculation matches full response turns for bursts, failed/AI/system sends, chronological ties, unanswered and tenant/day/type scope',()=>{
 const a=conversation();message(a,'outbound','2026-11-01T09:00:00Z');message(a,'inbound','2026-11-01 10:00:00');message(a,'inbound','2026-11-01T10:01:00Z');
 for(const item of [{status:'failed'},{status:'queued'},{sender:'system'},{type:'reaction'}])message(a,'outbound','2026-11-01T10:02:00Z',item);
 message(a,'outbound','2026-11-01T10:03:00Z',{sender:'ai'});message(a,'inbound','2026-11-01T10:04:00Z');message(a,'outbound','2026-11-01 10:10:00');message(a,'inbound','2026-11-01T11:00:00Z');message(a,'outbound','2026-11-01T11:01:00Z');
 const tie=conversation();message(tie,'outbound','2026-11-01T12:00:00Z');message(tie,'inbound','2026-11-01 12:00:00');message(tie,'outbound','2026-11-01T12:00:00Z');
 const unanswered=conversation();message(unanswered,'inbound','2026-11-01T12:00:00Z');message(unanswered,'outbound','2026-11-01T12:10:00Z',{status:'failed'});
 const outOfOrder=conversation();message(outOfOrder,'outbound','2026-11-01T15:00:00Z');message(outOfOrder,'inbound','2026-11-01 14:30:00');message(outOfOrder,'inbound','2026-11-01T13:00:00Z');
 const invalid=conversation();message(invalid,'inbound','invalid');message(invalid,'inbound','2026-11-01T12:00:00Z',{type:'reaction'});message(invalid,'internal','2026-11-01T12:01:00Z',{sender:'system'});
 const prospect=conversation(tenant,'prospect');message(prospect,'inbound','2026-11-02T02:59:00Z');message(prospect,'outbound','2026-11-04T10:00:00Z');
 for(const [company,type,date] of [[foreign,'lead','2026-11-01T12:00:00Z'],[tenant,'customer','2026-11-01T12:00:00Z'],[tenant,'staff','2026-11-01T12:00:00Z'],[tenant,'lead','2026-11-01T02:59:00Z'],[tenant,'lead','2026-11-02T03:00:00Z']]){const cv=conversation(company,type,date);message(cv,'inbound','2026-11-01T12:00:00Z');message(cv,'outbound','2026-11-01T12:01:00Z');}
 for(const humanOnly of [false,true])assert.deepEqual(samples(humanOnly,true),samples(humanOnly,false));
 const result=samples(true,true);assert.equal(result.find(row=>row.conversation_id===a).seconds,600);assert.equal(result.find(row=>row.conversation_id===tie).seconds,0);assert.equal(result.find(row=>row.conversation_id===unanswered).seconds,null);assert.equal(result.find(row=>row.conversation_id===outOfOrder).seconds,7200);assert.ok(!result.some(row=>row.conversation_id===invalid));assert.ok(!result.some(row=>row.conversation_id===prospect),'Only selected Lead contributes response-time metrics');assert.equal(result.length,4);
});

test('large message histories use point lookups for the first turn without changing the first human wait',()=>{
 const cv=conversation();transaction(()=>{for(let index=0;index<1000;index++)message(cv,index%4===3?'outbound':'inbound',new Date(Date.UTC(2026,10,1,12,0,index*15)).toISOString(),{sender:index%4===3?'human':'contact'});});
 assert.deepEqual(samples(true,true),samples(true,false));assert.equal(samples(true,true).find(row=>row.conversation_id===cv).seconds,45);
 const plan=all(`EXPLAIN QUERY PLAN WITH ${responseTurnsCte({humanOnly:true,conversationCohort:true,firstTurnOnly:true})} ${select}`,params).map(row=>row.detail).join('\n');assert.match(plan,/idx_messages_conversation_chronology/);assert.doesNotMatch(plan,/CO-ROUTINE.*subquery/);
});
