import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'notifications-fast-'));process.env.DATABASE_PATH=join(folder,'test.db');process.env.WHATSAPP_SIMULATE='true';const {db,run}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {notificationSummary,inboxNotifications}=await import('../src/notification-summary.js');
const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Summary A','summary-a','active')").lastInsertRowid),foreign=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Summary B','summary-b','active')").lastInsertRowid);
function conversation(company,phone){const contact=Number(run('INSERT INTO contacts(company_id,name,phone) VALUES (?,?,?)',[company,'Aviso de teste',phone]).lastInsertRowid);const id=Number(run('INSERT INTO conversations(contact_id,unread_count) VALUES (?,1)',[contact]).lastInsertRowid);run("INSERT INTO messages(conversation_id,direction,sender_type,type,content,status) VALUES (?,'inbound','contact','text',?,'received')",[id,'Teste '.repeat(1000)]);return id;}
const id=conversation(company,'+5511999911331');conversation(foreign,'+5511999911332');run("INSERT INTO tasks(company_id,title,due_at,status,created_by) VALUES (?,'Lembrete do teste',?,'pending','human')",[company,new Date(Date.now()+60000).toISOString()]);
function preference(value){run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[`inbox:${company}:1:${id}`,JSON.stringify(value)]);}
after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
test('resumo de avisos não consulta provedores e só inclui dados necessários da conta',()=>{const before=globalThis.fetch;globalThis.fetch=()=>{throw Error('Provedor externo não deve bloquear os avisos locais.');};try{const result=notificationSummary(company,1);assert.equal(result.inbox.total,1);assert.equal(result.inbox.conversations[0].id,id);assert.ok(result.inbox.conversations[0].last_message.length<=300);assert.equal(result.inbox.conversations[0].funnel_positions,undefined);assert.equal(result.agenda.items[0].title,'Lembrete do teste');assert.equal(result.agenda.pending_count,1);}finally{globalThis.fetch=before;}});
test('consulta compacta mantém filtros privados de leitura, silenciamento, arquivo e exclusão',()=>{for(const p of [{archived:true},{muted_until:'forever'},{muted_until:new Date(Date.now()+60000).toISOString()},{deleted_before:999999}]){preference(p);assert.equal(inboxNotifications(company,1).total,0);assert.equal(inboxNotifications(company,2).total,1);}preference({muted_until:new Date(Date.now()-60000).toISOString()});assert.equal(inboxNotifications(company,1).total,1);run('UPDATE conversations SET unread_count=0 WHERE id=?',[id]);preference({manual_unread:true});assert.equal(inboxNotifications(company,1).conversations[0].unread_count,1);assert.equal(inboxNotifications(company,2).total,0);});

test('o total inclui todos os avisos elegíveis e a prévia mantém a ordem com até quatro conversas',()=>{
 const scope=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Summary order','summary-order','active')").lastInsertRowid);
 const ids=Array.from({length:6},(_,index)=>conversation(scope,'fixture-order-'+index));
 for(const conversationId of ids)run("UPDATE conversations SET last_message_at='2026-12-01T12:00:00Z' WHERE id=?",[conversationId]);
 run('INSERT INTO settings(key,value) VALUES(?,?)',[`inbox:${scope}:1:${ids[0]}`,JSON.stringify({pinned:true})]);
 const result=inboxNotifications(scope,1);
 assert.equal(result.total,6);
 assert.deepEqual(result.conversations.map(row=>row.id),[ids[0],ids[5],ids[4],ids[3]]);
 assert.ok(result.conversations.every(row=>!Object.hasOwn(row,'total')&&row.last_message.length<=300));
});
