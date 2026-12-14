import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-core-query-'));
process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,run,get,all,transaction,ensureCompanyPipelines}=await import('../src/db.js');
const {seed}=await import('../src/seed.js');seed();
const {contactRecord,contactBrowser}=await import('../src/record-browser.js');
const {withInboxFunnelPositions}=await import('../src/inbox-funnel.js');
const {attachConversationBusinesses}=await import('../src/inbox-business.js');
const {routeApi}=await import('../src/api.js');
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
let serial=0;
function tenant(){const id=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Core query',?,'active')",['core-query-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(id);return id;}
function stage(company){return get("SELECT s.id FROM pipeline_stages s JOIN pipelines p ON p.id=s.pipeline_id WHERE p.company_id=? AND p.kind='sales' ORDER BY s.id LIMIT 1",[company]).id;}
function person(company,index){
 const contact_id=Number(run('INSERT INTO contacts(company_id,name,phone) VALUES(?,?,?)',[company,'Person '+index,'core-query-person-'+ ++serial]).lastInsertRowid),id=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[contact_id]).lastInsertRowid);
 const deal=Number(run("INSERT INTO deals(contact_id,stage_id,title,status) VALUES(?,?,'Eligible business','open')",[contact_id,stage(company)]).lastInsertRowid);
 run('INSERT INTO workflow_conversation_deals(company_id,conversation_id,deal_id,is_primary) VALUES(?,?,?,1)',[company,id,deal]);return {id,contact_id,deal};
}

test('contact page/detail keep approved latest-deal semantics without materializing the global approved view',()=>{
 const company=tenant(),foreign=tenant(),a=person(company,1),hidden=person(foreign,2);
 const prior=get('SELECT * FROM deals WHERE id=?',[a.deal]);
 const excluded=Number(run("INSERT INTO deals(contact_id,stage_id,title,status,commercial_excluded) VALUES(?,?,'Excluded newer business','open',1)",[a.contact_id,prior.stage_id]).lastInsertRowid);
 run("INSERT INTO contact_tags(contact_id,tag) VALUES(?,'Client tag')",[a.contact_id]);
 const prepare=db.prepare.bind(db),captured=[];db.prepare=sql=>{captured.push(sql);return prepare(sql);};
 try{
  const detail=contactRecord(company,a.contact_id),page=contactBrowser(company,new URL('http://fixture?page=1'));
  assert.equal(detail.deal_id,a.deal);assert.notEqual(detail.deal_id,excluded);assert.equal(detail.tags,'Client tag');assert.equal(page.items[0].deal_id,a.deal);assert.equal(page.total,1);
  assert.throws(()=>contactRecord(company,hidden.contact_id),error=>error.statusCode===404);
  const queries=captured.filter(sql=>sql.startsWith('SELECT ct.id,ct.company_id')&&sql.includes('d.id AS deal_id'));
  assert.ok(queries.length>=2);
  for(const sql of queries){const plan=prepare('EXPLAIN QUERY PLAN '+sql).all(company,a.contact_id).map(row=>row.detail).join('\n');assert.doesNotMatch(plan,/MATERIALIZE approved_deals/);assert.match(plan,/SEARCH d USING INTEGER PRIMARY KEY/);}
  const scoreProfiles=captured.filter(sql=>sql.startsWith('SELECT ct.id,ct.company_id')&&!sql.includes('d.id AS deal_id'));
  assert.ok(scoreProfiles.length>=1&&scoreProfiles.length<=2,'Live scoring must share a bounded profile query rather than fetch each business separately.');
  for(const sql of scoreProfiles){assert.match(sql,/ct\.company_id=\? AND ct\.id IN\(/);const plan=prepare('EXPLAIN QUERY PLAN '+sql).all(company,a.contact_id).map(row=>row.detail).join('\n');assert.match(plan,/SEARCH ct USING INTEGER PRIMARY KEY/);assert.doesNotMatch(plan,/MATERIALIZE approved_deals|SCAN ct/);}
 }finally{db.prepare=prepare;}
 run('UPDATE deals SET commercial_excluded=1 WHERE id=?',[a.deal]);assert.equal(contactRecord(company,a.contact_id).deal_id,null);
});

test('large inbox batches fetch only requested eligible deals and bindings, then see the next mutation immediately',()=>{
 const company=tenant(),foreign=tenant(),rows=transaction(()=>Array.from({length:620},(_,index)=>person(company,index))),other=person(foreign,'foreign');
 const prepare=db.prepare.bind(db),reads=[];db.prepare=sql=>{const statement=prepare(sql);if(!sql.startsWith('SELECT d.id,d.contact_id,d.title')&&!sql.startsWith('SELECT d.contact_id,d.id AS deal_id')&&!sql.startsWith('SELECT conversation_id,deal_id FROM workflow_conversation_deals'))return statement;return new Proxy(statement,{get(target,key){const value=Reflect.get(target,key,target);return typeof value!=='function'?value:(...args)=>{const result=value.apply(target,args);if(key==='all')reads.push({sql,args,result});return result;};}});};
 try{
  const wanted=rows.slice(0,501),businesses=attachConversationBusinesses(company,wanted),positions=withInboxFunnelPositions(company,wanted.slice(0,101));
  assert.equal(businesses.length,501);assert.ok(businesses.every((row,index)=>row.business_deal_id===wanted[index].deal));assert.equal(positions.length,101);assert.ok(positions.every((row,index)=>row.deal_id===wanted[index].deal));
  const businessRead=reads.find(row=>row.sql.startsWith('SELECT d.id,d.contact_id,d.title')),positionRead=reads.find(row=>row.sql.startsWith('SELECT d.contact_id,d.id AS deal_id')),bindingRead=reads.find(row=>row.sql.startsWith('SELECT conversation_id,deal_id'));
  assert.equal(businessRead.result.length,501);assert.equal(positionRead.result.length,101);assert.equal(bindingRead.result.length,501);
  const plan=prepare('EXPLAIN QUERY PLAN '+bindingRead.sql).all(...bindingRead.args).map(row=>row.detail).join('\n');assert.match(plan,/idx_workflow_primary_deal.*conversation_id=/);
  const changed=wanted[0];run("UPDATE deals SET title='Fresh business title',lead_temperature='hot' WHERE id=?",[changed.deal]);
  assert.equal(attachConversationBusinesses(company,[changed])[0].business.title,'Fresh business title');assert.equal(attachConversationBusinesses(company,[changed])[0].lead_temperature,'hot');
  run('UPDATE deals SET commercial_excluded=1 WHERE id=?',[changed.deal]);assert.equal(attachConversationBusinesses(company,[changed])[0].business,null);assert.equal(withInboxFunnelPositions(company,[changed])[0].deal_id,null);
  assert.equal(attachConversationBusinesses(company,[other])[0].business,null);assert.equal(withInboxFunnelPositions(company,[other])[0].deal_id,null);
 }finally{db.prepare=prepare;}
});

test('conversation detail reuses summary task relations and preserves contact-wide tasks, history and tenant isolation',async()=>{
 const company=tenant(),item=person(company,'task'),foreign=tenant();
 run("INSERT INTO tasks(company_id,contact_id,title,status) VALUES(?,?,'Pending contact task','pending')",[company,item.contact_id]);
 run("INSERT INTO tasks(company_id,deal_id,title,status,completed_at) VALUES(?,?,'Completed deal task','completed','2026-11-10T12:00:00Z')",[company,item.deal]);
 const legacy=Number(run('INSERT INTO conversations(contact_id) VALUES(?)',[item.contact_id]).lastInsertRowid);
 run("INSERT INTO tasks(company_id,conversation_id,title,status) VALUES(?,?,'Legacy conversation task','pending')",[company,legacy]);
 const context={user:{id:1,role:'admin',isMaster:true,companyId:company,companyRole:'owner'}},request=()=>routeApi({method:'GET',headers:{}},null,new URL('http://fixture/api/conversations/'+item.id+'?message_limit=50'),{},context);
 const prepare=db.prepare.bind(db);let relationReads=0;db.prepare=sql=>{const statement=prepare(sql);if(!sql.startsWith('SELECT t.*,u.name AS assigned_name,ct.name AS contact_name,d.title AS deal_title'))return statement;return new Proxy(statement,{get(target,key){const value=Reflect.get(target,key,target);return typeof value!=='function'?value:(...args)=>{if(key==='all')relationReads++;return value.apply(target,args);};}});};
 try{const detail=await request();assert.equal(relationReads,1);assert.deepEqual(detail.tasks.map(row=>row.title).sort(),['Completed deal task','Legacy conversation task','Pending contact task']);assert.match(detail.grounded_summary,/2 tarefa\(s\) pendente/);assert.equal(detail.tasks.find(row=>row.title==='Completed deal task').completed_at,'2026-11-10T12:00:00Z');}
 finally{db.prepare=prepare;}
 await assert.rejects(()=>routeApi({method:'GET',headers:{}},null,new URL('http://fixture/api/conversations/'+item.id),{},{user:{...context.user,companyId:foreign}}),error=>error.statusCode===404);
});

test('current-stage revenue lookups use the partial deal/stage index without sorting',()=>{
 const plan=all("EXPLAIN QUERY PLAN SELECT MAX(e.occurred_at) FROM revenue_journey_events e WHERE e.company_id=? AND e.deal_id=? AND e.stage_id=? AND e.event_name IN('stage_changed','qualified_lead','proposal')",[1,1,1]).map(row=>row.detail).join('\n');
 assert.match(plan,/idx_revenue_journey_deal_stage.*company_id=.*deal_id=.*stage_id=/);assert.doesNotMatch(plan,/TEMP B-TREE/);
});
