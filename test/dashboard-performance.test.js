import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root=mkdtempSync(join(tmpdir(),'atenva-preview-query-'));
process.env.DATABASE_PATH=join(root,'fixture.sqlite');
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {run,all,closeDatabase}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');
const {routeApi}=await import('../src/api.js');
seed();
const context={user:{id:1,role:'admin',companyRole:'owner',companyId:1,isMaster:true}};
test.after(()=>{closeDatabase();rmSync(root,{recursive:true,force:true});});
const request=path=>routeApi({method:'GET'},null,new URL('http://fixture'+path),{},context);

test('list previews stay bounded while conversation detail preserves the complete message and tenant isolation',async()=>{
  const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(1,'Large message','+550000000111')").lastInsertRowid);
  const conversation=Number(run("INSERT INTO conversations(contact_id,priority) VALUES(?,'urgent')",[contact]).lastInsertRowid);
  const content='Mensagem completa 🟢 '.repeat(1000);
  run("INSERT INTO messages(conversation_id,direction,sender_type,content) VALUES(?,'inbound','contact',?)",[conversation,content]);
  const list=await request('/api/conversations');
  assert.ok([...list.find(c=>c.id===conversation).last_message].length<=300);
  const detail=await request('/api/conversations/'+conversation);
  assert.equal(detail.messages[0].content,content);
  run("INSERT INTO company_profiles(id,name,slug,status) VALUES(42,'Isolated','isolated-fixture','active')");
  const other=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(42,'Isolated contact','+550000000222')").lastInsertRowid);
  const hidden=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[other]).lastInsertRowid);
  await assert.rejects(request('/api/conversations/'+hidden),error=>error.statusCode===404);
  const dashboard=await request('/api/dashboard?start=2026-11-01&end=2026-11-08');
  assert.equal(dashboard.conversations.length,Math.min(5,list.length));
  assert.deepEqual(dashboard.conversations.map(c=>c.id),list.slice(0,5).map(c=>c.id));
});

test('aggregated daily chart matches reference counts across empty days, boundaries and other tenants',async()=>{
  const contact=Number(run("INSERT INTO contacts(company_id,name,phone,created_at) VALUES(1,'Daily total','+550000000333','2024-02-29T12:00:00Z')").lastInsertRowid);
  const conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact]).lastInsertRowid);
  for(const [direction,date] of [['inbound','2024-02-28T23:59:59Z'],['outbound','2024-02-29T00:00:00Z'],['inbound','2024-03-01T00:00:00Z']]){
    run("INSERT INTO messages(conversation_id,direction,sender_type,content,created_at) VALUES(?,?,'contact','Boundary',?)",[conversation,direction,date]);
  }
  const result=await request('/api/dashboard?start=2024-02-27&end=2024-03-01');
  const expected=all(`WITH RECURSIVE days(day) AS (SELECT date('2024-02-27') UNION ALL SELECT date(day,'+1 day') FROM days WHERE day<'2024-03-01')
    SELECT day,(SELECT count(*) FROM contacts WHERE company_id=1 AND date(created_at)=day) AS contacts,
      (SELECT count(*) FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=1 AND date(m.created_at)=day AND m.direction='inbound') AS inbound,
      (SELECT count(*) FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id WHERE ct.company_id=1 AND date(m.created_at)=day AND m.direction='outbound') AS outbound FROM days ORDER BY day`);
  assert.deepEqual(JSON.parse(JSON.stringify(result.trend)),JSON.parse(JSON.stringify(expected)));
});

test('shared last-message lookup preserves chronological previews, reaction exclusions and the full read cursor',async()=>{
 const contact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(1,'Chronological preview','+550000000454')").lastInsertRowid),id=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact]).lastInsertRowid);
 run("INSERT INTO messages(conversation_id,direction,sender_type,content,created_at) VALUES(?,'inbound','contact','First','2026-11-01 10:00:00')",[id]);
 run("INSERT INTO messages(conversation_id,direction,sender_type,content,created_at) VALUES(?,'outbound','human','Latest visible','2026-11-01T10:03:00Z')",[id]);
 run("INSERT INTO messages(conversation_id,direction,sender_type,content,created_at) VALUES(?,'inbound','contact','Delayed earlier message','2026-11-01T10:01:00Z')",[id]);
 const reaction=Number(run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,created_at) VALUES(?,'inbound','contact','reaction','Like','2026-11-01T10:04:00Z')",[id]).lastInsertRowid);
 const row=(await request('/api/conversations')).find(c=>c.id===id);assert.equal(row.last_message,'Latest visible');assert.equal(row.last_sender,'human');assert.equal(row.last_message_id,reaction);
 const emptyContact=Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(1,'Empty preview','+550000000455')").lastInsertRowid),empty=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[emptyContact]).lastInsertRowid);
 const blank=(await request('/api/conversations')).find(c=>c.id===empty);assert.equal(blank.last_message,null);assert.equal(blank.last_sender,null);
});

test('dashboard counters keep each status, date window and company independent',async()=>{
  run("INSERT INTO company_profiles(id,name,slug,status) VALUES(43,'Counters','counter-fixture','active')");
  const create = (qualification,commercial_type,lifecycle='lead') => Number(run(
    "INSERT INTO contacts(company_id,name,phone,created_at,qualification,commercial_type,lifecycle) VALUES(43,?,?,'2026-11-11',?,?,?)",
    [qualification,'fixture:'+qualification+':'+lifecycle+':'+commercial_type,qualification,commercial_type,lifecycle]).lastInsertRowid);
  const lead=create('lead','lead'), mql=create('mql','lead'), sql=create('sql','lead');
  create('customer','customer','customer');
  create('lead','collaborator');
  const open=Number(run("INSERT INTO conversations(contact_id,status,mode,unread_count) VALUES(?,'open','human',1)",[lead]).lastInsertRowid);
  const waiting=Number(run("INSERT INTO conversations(contact_id,status,mode) VALUES(?,'waiting','autopilot')",[mql]).lastInsertRowid);
  const closed=Number(run("INSERT INTO conversations(contact_id,status,mode,unread_count) VALUES(?,'closed','human',2)",[sql]).lastInsertRowid);
  run("INSERT INTO messages(conversation_id,direction,sender_type,content,created_at) VALUES(?,'inbound','contact','Pending','2026-11-11')",[open]);
  run("INSERT INTO agent_runs(conversation_id,status) VALUES(?,'completed'),(?,'failed'),(?,'handoff')",[open,waiting,closed]);
  const read = end => routeApi({method:'GET'},null,new URL('http://fixture/api/dashboard?start=2026-11-01&end='+end),{},
    {user:{...context.user,companyId:43}});
  const {metrics}=await read('2026-11-11');
  assert.deepEqual({...metrics},{
    new_contacts:3,active_leads:3,leads:1,mqls:1,sqls:1,
    open_conversations:2,unanswered_conversations:1,unread_conversations:2,handoffs:1,
    pipeline_value:0,won_deals:0,ai_resolutions:1,total_runs:3,response_minutes:null,response_samples:0
  });
  assert.deepEqual({...((await read('2026-11-10')).metrics)},{...metrics,new_contacts:0});
});
