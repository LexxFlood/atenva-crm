import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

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
  const day=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?value:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(/[Zz]|[+-]\d{2}:?\d{2}$/.test(value)?value:value.replace(' ','T')+'Z'));
  const inPeriod=value=>day(value)>='2026-11-01'&&day(value)<='2026-11-08',messages=all("SELECT conversation_id,created_at FROM messages WHERE direction IN ('inbound','outbound')"),expected=list.filter(item=>['open','waiting'].includes(item.status)&&(inPeriod(item.created_at)||messages.some(message=>message.conversation_id===item.id&&inPeriod(message.created_at)))).slice(0,5);
  assert.deepEqual(dashboard.conversations.map(c=>c.id),expected.map(c=>c.id));
});

test('aggregated daily chart matches reference counts across empty days, boundaries and other tenants',async()=>{
  const contact=Number(run("INSERT INTO contacts(company_id,name,phone,created_at) VALUES(1,'Daily total','+550000000333','2024-02-29T12:00:00Z')").lastInsertRowid);
  run("INSERT INTO contacts(company_id,name,phone,created_at) VALUES(1,'All-day lead','+550000000334','2024-02-29')");
  run("INSERT INTO contacts(company_id,name,phone,created_at,commercial_type) VALUES(1,'Existing customer','+550000000335','2024-02-29','customer')");
  const conversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact]).lastInsertRowid);
  for(const [direction,date] of [['inbound','2024-02-27T02:59:59Z'],['inbound','2024-02-28T23:59:59Z'],['outbound','2024-02-29T00:00:00Z'],['inbound','2024-03-01T00:00:00Z'],['outbound','2024-03-01 02:59:59'],['outbound','2024-03-01T03:00:00Z'],['inbound','2024-03-02T03:00:00Z']]){
    run("INSERT INTO messages(conversation_id,direction,sender_type,status,content,created_at) VALUES(?,?,?,?,'Boundary',?)",[conversation,direction,direction==='inbound'?'contact':'human',direction==='inbound'?'received':'sent',date]);
  }
  run("INSERT INTO company_profiles(id,name,slug,status) VALUES(44,'Chart isolation','chart-isolation-fixture','active')");
  const otherContact=Number(run("INSERT INTO contacts(company_id,name,phone,created_at) VALUES(44,'Other daily total','+550000000336','2024-02-29')").lastInsertRowid);
  const otherConversation=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[otherContact]).lastInsertRowid);
  run("INSERT INTO messages(conversation_id,direction,sender_type,content,created_at) VALUES(?,'inbound','contact','Hidden boundary','2024-03-01T01:00:00Z')",[otherConversation]);
  const result=await request('/api/dashboard?start=2024-02-27&end=2024-03-01');
  // Independent calendar reference: do not reproduce the report's SQLite date
  // expression, which could let the same UTC/local-day mistake pass twice.
  const format=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
  const civilDay=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?value:format.format(new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)?value:value.replace(' ','T')+'Z'));
  const contacts=all('SELECT company_id,commercial_type,lifecycle,qualification,created_at FROM contacts');
  const messages=all('SELECT ct.company_id,m.created_at,m.direction FROM messages m JOIN conversations c ON c.id=m.conversation_id JOIN contacts ct ON ct.id=c.contact_id');
  const expected=['2024-02-27','2024-02-28','2024-02-29','2024-03-01'].map(day=>({day,
    contacts:contacts.filter(row=>row.company_id===1&&(row.commercial_type??(row.lifecycle==='customer'||row.qualification==='customer'?'customer':'lead'))==='lead'&&civilDay(row.created_at)===day).length,
    inbound:messages.filter(row=>row.company_id===1&&row.direction==='inbound'&&civilDay(row.created_at)===day).length,
    outbound:messages.filter(row=>row.company_id===1&&row.direction==='outbound'&&civilDay(row.created_at)===day).length}));
  assert.deepEqual(JSON.parse(JSON.stringify(result.trend)),JSON.parse(JSON.stringify(expected)));
  assert.deepEqual(expected,[{day:'2024-02-27',contacts:0,inbound:0,outbound:0},{day:'2024-02-28',contacts:0,inbound:1,outbound:1},{day:'2024-02-29',contacts:2,inbound:1,outbound:1},{day:'2024-03-01',contacts:0,inbound:0,outbound:1}]);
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
    open_conversations:1,unanswered_conversations:1,unread_conversations:2,handoffs:1,
    pipeline_value:0,won_deals:0,sales_value_cents:0,ai_resolutions:1,total_runs:3,pending_tasks:0,completed_tasks:0,overdue_tasks:0,undated_tasks:0,human_conversations:1,ai_conversations:0,closed_conversations:0,unread_in_period:1,received_messages:1,sent_messages:0,active_days:1,response_minutes:null,response_samples:0
  });
  assert.deepEqual({...((await read('2026-11-10')).metrics)},{...metrics,new_contacts:0,open_conversations:0,unanswered_conversations:0,handoffs:0,human_conversations:0,unread_in_period:0,received_messages:0,active_days:0});
});

test('dashboard reuse keeps user preferences separate and sees writes from another SQLite connection',async()=>{
  const company=45,period='/api/dashboard?start=2026-11-20&end=2026-11-20&include=preferences';
  run("INSERT INTO company_profiles(id,name,slug,status) VALUES(?,'Cache verification','dashboard-cache','active')",[company]);
  const query=id=>routeApi({method:'GET'},null,new URL('http://fixture'+period),{},{user:{...context.user,id,companyId:company}});
  run("INSERT INTO settings(key,value) VALUES('dashboard:101','{\"cards\":[\"new_contacts\"]}'),('dashboard:102','{\"cards\":[\"pipeline_value\"]}')");
  const initial=await query(101);
  initial.metrics.new_contacts=999;
  const reused=await query(102);
  assert.equal(reused.metrics.new_contacts,0);
  assert.deepEqual(reused.preferences.cards,['pipeline_value']);
  const other=new DatabaseSync(process.env.DATABASE_PATH);
  try{other.prepare("INSERT INTO contacts(company_id,name,phone,created_at) VALUES(?,'Synthetic lead','report-cache-fixture','2026-11-20')").run(company);}
  finally{other.close();}
  assert.equal((await query(101)).metrics.new_contacts,1);
  run("INSERT INTO contacts(company_id,name,phone,created_at) VALUES(?,'Another synthetic lead','report-cache-another-fixture','2026-11-20')",[company]);
  assert.equal((await query(102)).metrics.new_contacts,2);
});
