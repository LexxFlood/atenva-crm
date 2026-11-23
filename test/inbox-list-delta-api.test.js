import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'inbox-list-delta-'));process.env.DATABASE_PATH=join(dir,'test.db');process.env.WHATSAPP_SIMULATE='true';
const {run,get,db}=await import('../src/db.js');const {seed}=await import('../src/seed.js');seed();const {routeApi}=await import('../src/api.js');
const company=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Delta','delta-api','active')").lastInsertRowid),foreign=Number(run("INSERT INTO company_profiles(name,slug,status) VALUES ('Other','delta-other','active')").lastInsertRowid);
function create(company,index){const contact=Number(run('INSERT INTO contacts(company_id,name,phone,whatsapp_id) VALUES (?,?,?,?)',[company,`Pessoa ${index}`,`+551199990${company}${index}`,`551199990${company}${index}`]).lastInsertRowid),id=Number(run('INSERT INTO conversations(contact_id,created_at) VALUES (?,?)',[contact,`2026-11-${10+index}T10:00:00Z`]).lastInsertRowid);run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,created_at) VALUES (?,'inbound','contact',?,'received',?)",[id,'Mensagem original '.repeat(30),`2026-11-${10+index}T10:00:00Z`]);return {id,contact};}
const own=[create(company,1),create(company,2),create(company,3)],other=create(foreign,1),context={sessionId:1,user:{id:1,companyId:company,role:'admin'}};
const api=(path,ctx=context)=>routeApi({method:'GET',headers:{}},null,new URL('http://local'+path),{},ctx);
after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});

test('opt-in route returns only changed list rows, independent message batches and authoritative contact/pref edits',async()=>{
 const initial=await api('/api/inbox/bootstrap?list_delta=1&open_first=0');let version=initial.list_version;assert.equal(initial.conversations.length,3);
 const oldest=own[0],before=Number(get('SELECT MAX(id) AS id FROM messages').id);
 for(let index=0;index<105;index++)run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,created_at) VALUES (?,'outbound','human',?,'sent','2026-11-23T10:00:00Z')",[oldest.id,`Resposta ${index}`]);
 const update=await api(`/api/inbox/updates?list_delta=1&conversation_id=${oldest.id}&after_id=${before}&list_version=${version}`);
 assert.equal(update.conversations,null);assert.deepEqual(update.list_delta.upserts.map(row=>row.id),[oldest.id]);assert.equal(update.messages.length,100);assert.equal(update.cursor,before+100);assert.equal(update.list_delta.upserts[0].inbound_sort_ms,initial.conversations.at(-1).inbound_sort_ms);version=update.list_version;
 const rest=await api(`/api/inbox/updates?list_delta=1&conversation_id=${oldest.id}&after_id=${update.cursor}&list_version=${version}`);assert.equal(rest.messages.length,5);assert.equal(rest.conversations,null);assert.equal(rest.list_delta,undefined);
 run('UPDATE contacts SET name=? WHERE id=?',['Nome corrigido sem timestamps',oldest.contact]);
 run('INSERT INTO settings(key,value) VALUES (?,?)',[`inbox:${company}:1:${oldest.id}`,JSON.stringify({favorite:true})]);
 const edit=await api(`/api/inbox/updates?list_delta=1&list_version=${version}`);assert.equal(edit.list_delta.upserts[0].name,'Nome corrigido sem timestamps');assert.equal(edit.list_delta.upserts[0].inbox_preferences.favorite,true);version=edit.list_version;
 run('DELETE FROM conversations WHERE id=?',[own[1].id]);const removed=await api(`/api/inbox/updates?list_delta=1&list_version=${version}`);assert.deepEqual(removed.list_delta.removed,[own[1].id]);assert.deepEqual(removed.list_delta.upserts,[]);
});

test('legacy and unrecognized scope/version retain full fallback, and foreign selected conversations remain forbidden',async()=>{
 const initial=await api('/api/inbox/bootstrap?list_delta=1&open_first=0'),path=`/api/inbox/updates?list_delta=1&list_version=${initial.list_version}`;
 assert.ok(Array.isArray((await api(path,{...context,sessionId:2})).conversations));
 assert.ok(Array.isArray((await api('/api/inbox/updates?list_delta=1&list_version=missing')).conversations));
 run('UPDATE contacts SET name=? WHERE id=?',['Alteração legacy',own[0].contact]);const legacy=await api(`/api/inbox/updates?list_version=${initial.list_version}`);assert.ok(Array.isArray(legacy.conversations));assert.equal(legacy.list_delta,undefined);
 await assert.rejects(()=>api(`/api/inbox/updates?list_delta=1&conversation_id=${other.id}`),error=>error.statusCode===404);
 await assert.rejects(()=>api('/api/inbox/updates?list_delta=1&after_id=-1'),error=>error.statusCode===400);
});
