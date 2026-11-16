import test,{after} from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const folder=mkdtempSync(join(tmpdir(),'conversation-preview-'));process.env.DATABASE_PATH=join(folder,'db.sqlite');for(const k of ['ORACLE_SNAPSHOT_URL','ORACLE_SNAPSHOT_KEY','SUPABASE_SNAPSHOT_URL'])delete process.env[k];
const {run,get,all,db}=await import('../src/db.js');const {routeApi}=await import('../src/api.js');after(()=>{db.close();rmSync(folder,{recursive:true,force:true});});
const tenant=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Preview','preview')").lastInsertRowid),other=Number(run("INSERT INTO company_profiles(name,slug) VALUES('Other','preview-other')").lastInsertRowid),contact=Number(run('INSERT INTO contacts(company_id,name,phone) VALUES(?,?,?)',[tenant,'Preview contact','551199997755']).lastInsertRowid),id=Number(run("INSERT INTO conversations(contact_id,unread_count,mode,status) VALUES(?,70,'human','waiting')",[contact]).lastInsertRowid);
for(let i=0;i<70;i++)run("INSERT INTO messages(conversation_id,direction,sender_type,content,status,created_at) VALUES(?,'inbound','contact',?,'received',?)",[id,`Message ${i}`,new Date(Date.UTC(2026,10,1,10,i)).toISOString()]);
const api=(path,companyId=tenant)=>routeApi({method:'GET'},null,new URL('http://fixture'+path),{},{user:{id:1,companyId,role:'admin'}});
test('paged preview reads preserve unread state, message receipts, mode and assignment and reject other tenants',async()=>{
 const before=get('SELECT * FROM conversations WHERE id=?',[id]),messages=all('SELECT * FROM messages WHERE conversation_id=?',[id]),changes=get('SELECT total_changes() AS count').count;
 const first=await api(`/api/conversations/${id}?message_limit=50`);assert.equal(first.messages.length,50);assert.equal(first.message_page.has_older,true);assert.equal(first.unread_count,70);
 const older=await api(`/api/conversations/${id}?message_limit=50&before_id=${first.message_page.oldest_id}`);assert.equal(older.messages.length,20);assert.equal(older.message_page.has_older,false);assert.equal(new Set([...first.messages,...older.messages].map(m=>m.id)).size,70);
 assert.deepEqual(get('SELECT * FROM conversations WHERE id=?',[id]),before);assert.deepEqual(all('SELECT * FROM messages WHERE conversation_id=?',[id]),messages);assert.equal(get('SELECT total_changes() AS count').count,changes);
 await assert.rejects(()=>api(`/api/conversations/${id}?message_limit=50`,other),e=>e.statusCode===404);
});
