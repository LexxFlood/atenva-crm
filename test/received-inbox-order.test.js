import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'atenva-received-inbox-'));process.env.DATABASE_PATH=join(folder,'db');process.env.WHATSAPP_SIMULATE='true';
for(const key of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[key];
const {db,all,get,run,transaction,ensureCompanyPipelines}=await import('../src/db.js');
const prepare=db.prepare.bind(db);let batches=0;db.prepare=sql=>{const statement=prepare(sql);if(!sql.startsWith('WITH requested AS'))return statement;return new Proxy(statement,{get(target,key){const value=Reflect.get(target,key,target);return typeof value!=='function'?value:(...args)=>{if(key==='all')batches++;return value.apply(target,args);};}});};
const {seed}=await import('../src/seed.js');seed();
const {routeApi}=await import('../src/api.js');const {withContactReceivedOrder}=await import('../src/received-order.js');const {receivedMessageSql}=await import('../src/received-message-policy.js');
after(()=>{db.prepare=prepare;db.close();rmSync(folder,{recursive:true,force:true});});let serial=0;
function tenant(){const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES('Received order',?,'active')",['received-order-'+ ++serial]).lastInsertRowid);ensureCompanyPipelines(company);const context={user:{id:1,companyId:company,role:'admin',companyRole:'owner',isMaster:true}};return {company,context,api:(method,path,body={})=>routeApi({method,headers:{}},null,new URL('http://fixture/api/'+path),body,context)};}
function person(scope){return Number(run("INSERT INTO contacts(company_id,name,phone) VALUES(?,'Received person',?)",[scope.company,'received-person-'+ ++serial]).lastInsertRowid);}
function thread(scope,{contact=person(scope),created='2026-11-01T12:00:00Z'}={}){const id=Number(run("INSERT INTO conversations(contact_id,created_at,last_message_at,updated_at) VALUES(?,?,'2099-01-01T00:00:00Z','2099-01-01T00:00:00Z')",[contact,created]).lastInsertRowid);return {id,contact};}
function message(item,created,{direction='inbound',sender='contact',status='received',type='text'}={}){return Number(run("INSERT INTO messages(conversation_id,direction,sender_type,status,type,content,created_at) VALUES(?,?,?,?,?,'Order fixture',?)",[item.id,direction,sender,status,type,created]).lastInsertRowid);}

test('inbox sorts received messages strictly, keeps pin flags, ignores outbound/edits and exposes stable keys in bootstrap and updates',async()=>{
 const scope=tenant(),a=thread(scope),b=thread(scope),c=thread(scope);message(a,'2026-11-23T10:00:00Z');const bMessage=message(b,'2026-11-23T11:00:00Z');message(c,'2026-11-24T12:00:00Z',{direction:'outbound',sender:'human',status:'sent'});
 await scope.api('POST',`conversations/${a.id}/list-actions`,{action:'pin',enabled:true});let rows=await scope.api('GET','conversations');assert.deepEqual(rows.map(row=>row.id),[b.id,a.id,c.id]);assert.equal(rows.find(row=>row.id===a.id).inbox_preferences.pinned,true);assert.equal(rows[0].last_inbound_id,bMessage);assert.equal(rows[0].inbound_sort_ms,Date.parse('2026-11-23T11:00:00Z'));assert.equal(rows[2].inbound_sort_ms,Date.parse('2026-11-01T12:00:00Z'));assert.equal(rows[2].last_inbound_at,null);
 run("UPDATE conversations SET last_message_at='2099-02-01T00:00:00Z',updated_at='2099-02-01T00:00:00Z' WHERE id=?",[a.id]);message(a,'2099-02-01T00:00:00Z',{direction:'outbound',sender:'ai',status:'read'});assert.deepEqual((await scope.api('GET','conversations')).map(row=>row.id),[b.id,a.id,c.id]);
 const latest=message(a,'2026-11-23T12:00:00Z'),bootstrap=await scope.api('GET','inbox/bootstrap?open_first=1');assert.deepEqual(bootstrap.conversations.map(row=>row.id),[a.id,b.id,c.id]);assert.equal(bootstrap.conversation.id,a.id);assert.equal(bootstrap.conversation.last_inbound_id,latest);
 const update=await scope.api('GET',`inbox/updates?conversation_id=${a.id}`);assert.equal(update.conversation.last_inbound_id,latest);assert.equal(update.conversations[0].id,a.id);assert.equal(update.conversation.inbound_sort_ms,Date.parse('2026-11-23T12:00:00Z'));
});

test('only real received contact messages promote: media counts, reaction/status/system/failed/queued/invalid artifacts do not',async()=>{
 const scope=tenant(),item=thread(scope);message(item,'2026-11-20T10:00:00Z');const media=message(item,'2026-11-21T11:00:00Z',{type:'audio'});
 for(const options of [{type:'reaction'},{type:'status'},{type:'system'},{type:'edit'},{type:'revoke'},{status:'failed'},{status:'queued'},{sender:'system'},{direction:'internal',sender:'human'},{direction:'outbound',sender:'human',status:'sent'}])message(item,'2026-11-24T12:00:00Z',options);
 message(item,'invalid timestamp');let row=(await scope.api('GET','conversations'))[0];assert.equal(row.last_inbound_id,media);assert.equal(row.last_inbound_at,'2026-11-21T11:00:00Z');
 run("UPDATE messages SET status='read' WHERE id=?",[media]);row=(await scope.api('GET','conversations'))[0];assert.equal(row.last_inbound_id,media);assert.equal(row.inbound_sort_ms,Date.parse('2026-11-21T11:00:00Z'));
});

test('chronological timestamps, offsets, SQL UTC and deterministic message/row ID ties override insertion or edit order',async()=>{
 const scope=tenant(),a=thread(scope),b=thread(scope),emptyA=thread(scope,{created:'2026-11-01 12:00:00'}),emptyB=thread(scope,{created:'2026-11-01T09:00:00-03:00'});
 const aOriginal=message(a,'2026-11-23T10:00:00-03:00'),bOriginal=message(b,'2026-11-23 13:00:00');message(a,'2026-11-20T13:00:00Z');
 let rows=await scope.api('GET','conversations');assert.deepEqual(rows.map(row=>row.id),[b.id,a.id,emptyB.id,emptyA.id]);assert.equal(rows[0].last_inbound_id,bOriginal);assert.equal(rows[1].last_inbound_id,aOriginal);assert.equal(rows[0].inbound_sort_ms,rows[1].inbound_sort_ms);assert.equal(rows[2].inbound_sort_ms,rows[3].inbound_sort_ms);
 const equal=message(a,'2026-11-23T13:00:00.000Z');rows=await scope.api('GET','conversations');assert.equal(rows[0].id,a.id);assert.equal(rows[0].last_inbound_id,equal);assert.equal(rows[0].inbound_sort_ms,Date.parse('2026-11-23T13:00:00Z'));
});

test('threads remain independent in inbox while one contact batch aggregates their winners for every business without crossing companies',async()=>{
 const scope=tenant(),foreign=tenant(),contact=person(scope),first=thread(scope,{contact}),second=thread(scope,{contact}),other=thread(foreign);message(first,'2026-11-23T10:00:00Z');const winner=message(second,'2026-11-23T11:00:00Z');message(other,'2099-01-01T00:00:00Z');
 const rows=await scope.api('GET','conversations');assert.deepEqual(rows.map(row=>row.id),[second.id,first.id]);assert.equal(rows[1].last_inbound_at,'2026-11-23T10:00:00Z');await assert.rejects(()=>scope.api('GET',`conversations/${other.id}`),error=>error.statusCode===404);
 const input=[{id:100,contact_id:contact,created_at:'2026-11-01T00:00:00Z'},{id:101,contact_id:contact,created_at:'2026-11-02T00:00:00Z'},{id:102,contact_id:other.contact,created_at:'2026-11-03T00:00:00Z'}],received=withContactReceivedOrder(scope.company,input);assert.deepEqual(received.map(row=>row.id),[101,100,102]);assert.equal(received[0].last_inbound_id,winner);assert.equal(received[1].last_inbound_id,winner);assert.equal(received[2].last_inbound_id,null);assert.equal(received[2].inbound_sort_ms,Date.parse('2026-11-03T00:00:00Z'));
 const latest=message(first,'2026-11-23T12:00:00Z');assert.ok(withContactReceivedOrder(scope.company,input).slice(0,2).every(row=>row.last_inbound_id===latest));
});

test('received chronology uses its partial index and a large contact projection remains one scoped batch query',()=>{
 const scope=tenant(),item=thread(scope);transaction(()=>{message(item,'2026-11-20T10:00:00Z');for(let index=0;index<1000;index++)message(item,'2026-11-23T12:00:00Z',{direction:'outbound',sender:'human',status:'sent'});});
 const plan=all(`EXPLAIN QUERY PLAN SELECT m.id FROM messages m WHERE m.conversation_id=? AND ${receivedMessageSql()} ORDER BY julianday(m.created_at) DESC,m.id DESC LIMIT 1`,[item.id]).map(row=>row.detail).join('\n');assert.match(plan,/idx_messages_received_chronology/);assert.doesNotMatch(plan,/TEMP B-TREE/);
 batches=0;const rows=withContactReceivedOrder(scope.company,Array.from({length:1001},(_,index)=>({id:index+1,contact_id:item.contact,created_at:'2026-11-01T00:00:00Z'})));assert.equal(rows.length,1001);assert.equal(batches,1);assert.ok(rows.every(row=>row.last_inbound_at==='2026-11-20T10:00:00Z'));
});
